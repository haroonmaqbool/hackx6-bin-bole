// The call on one screen for the crew that is sent: what the user confirmed, what they could not answer,
// and what nobody asked. Built by code from the taps, so it holds nothing the AI said;
// what the phone only guesses is a warning, marked as not confirmed.
import { fits, isUrgent } from './facts.js';
import { factsThatMatter, kindUnknown, staysSilent, valueOf } from './call.js';

const KINDS = {
  fire: 'Fire',
  medical: 'Medical emergency',
  accident: 'Accident',
  violence: 'Danger from a person',
};
const YES_NO = { yes: 'Yes', no: 'No' };
// ponytail: the same names as FACTS in public/operator/operator.js; share one list if they drift apart.
const FACTS = {
  patient: { label: 'Needs help', words: { me: 'The caller', other: 'Someone else' } },
  conscious: { label: 'Conscious', words: YES_NO },
  breathing: { label: 'Breathing', words: { yes: 'Normal', no: 'Not normal' } },
  bleeding: { label: 'Bleeding', words: { yes: 'Heavy', no: 'Not heavy' } },
  people_count: { label: 'People', words: { 4: '4 or more' } },
  injured: { label: 'Injured', words: YES_NO },
  trapped: { label: 'Trapped', words: YES_NO },
  floor: { label: 'Floor', words: { 0: 'Ground', 6: '6 or above' } },
  age_group: { label: 'Age', words: { child: 'Child', adult: 'Adult', elderly: 'Elderly' } },
  fire_kind: {
    label: 'Burning',
    words: {
      building: 'House or building',
      gas: 'Gas or cylinder',
      electric: 'Electrical',
      vehicle: 'Vehicle',
      smoke: 'Smoke only',
    },
  },
  medical_kind: {
    label: 'Problem',
    words: {
      chest: 'Chest pain',
      collapse: 'Collapsed',
      seizure: 'Seizure',
      birth: 'Childbirth',
      poison: 'Poisoning',
      burn: 'Burn',
    },
  },
  accident_kind: {
    label: 'Accident',
    words: {
      road: 'Road crash',
      fall: 'Fall from height',
      drowning: 'Drowning',
      shock: 'Electric shock',
      collapse: 'Building collapse',
      machine: 'Machine',
    },
  },
  danger_kind: {
    label: 'Danger',
    words: {
      harassment: 'Harassment or being followed',
      robbery: 'Robbery or theft',
      home: 'Violence at home',
      attack: 'Attack',
      kidnap: 'Kidnapping attempt',
      breakin: 'Break-in',
    },
  },
  attacker_near: { label: 'Attacker near', words: YES_NO },
  weapon: { label: 'Weapon', words: { none: 'None seen', knife: 'Knife', gun: 'Gun', other: 'Other' } },
  safe_place: { label: 'In a safe place', words: YES_NO },
};
const CONTACT = {
  quiet: 'The caller has stopped answering and is not touching the phone.',
  lost: "The caller's phone is disconnected.",
};

// What the phone's camera seems to see (photo.sees in call.js).
const SEEMS = {
  person: 'a person on the ground',
  blood: 'blood',
  fire: 'fire or smoke',
  smoke: 'fire or smoke',
  vehicle: 'a crashed vehicle',
};

// A slot or the number of an answer on a screen of words, and a value of it, as the crew reads them.
const nameOf = (state, key) =>
  key === 'emergency_type' ? 'Emergency' : (FACTS[key]?.label ?? state.answers[key]?.question);
const inWords = (key, value) =>
  value == null ? "they don't know" : ((key === 'emergency_type' ? KINDS : FACTS[key]?.words)?.[value] ?? value);

export function handover(state, now) {
  const kind = state.facts.emergency_type;
  const wasSaid = (key) => state.changed[key] && { was: inWords(key, state.changed[key].was) }; // the crew may have read it
  const slots = Object.keys(FACTS).filter((slot) => fits(slot, kind)); // a fire has no attacker to ask about
  const known = (slot) => Object.hasOwn(state.facts, slot);
  const confirmed = slots
    .filter(known)
    .map((slot) => {
      const value = state.facts[slot];
      return { label: FACTS[slot].label, value: inWords(slot, value), urgent: isUrgent(slot, value), ...wasSaid(slot) };
    })
    .sort((a, b) => b.urgent - a.urgent) // what can kill first
    // Then what they answered on a screen of words: the question as they saw it, and the button they pressed.
    .concat(
      state.answers.map(({ question, answer }, i) => ({
        label: question,
        value: answer,
        urgent: false,
        ...wasSaid(i),
      })),
    );
  const skipped = slots.filter((slot) => !known(slot) && state.skipped.includes(slot));
  return {
    id: state.id?.slice(0, 8) ?? null,
    status: state.status,
    kind: kind ?? null,
    title: kindUnknown(state) ? 'Hard fall felt by the phone' : (KINDS[kind] ?? 'No call'),
    minutes: state.startedAt ? Math.floor((now - state.startedAt) / 60000) : 0,
    confirmed,
    couldNotAnswer: skipped.map((slot) => FACTS[slot].label),
    notAsked: factsThatMatter(state)
      .filter((slot) => !known(slot) && !skipped.includes(slot))
      .map((slot) => FACTS[slot].label),
    place: state.location,
    photo: state.photo?.id ?? null,
    // Where help is needed in it, if a place is marked: by the caller, or by the camera as a guess (region.manual).
    photoMark:
      state.photo?.x === undefined ? null : { x: state.photo.x, y: state.photo.y, region: state.photo.region ?? null },
    warnings: [
      ...Object.entries(state.changed)
        .filter(([, { late }]) => late)
        .map(
          ([key, { was }]) =>
            `Changed after help was approved. ${nameOf(state, key)}: ${inWords(key, valueOf(state, key))}. Before: ${inWords(key, was)}.`,
        ),
      ...(staysSilent(state) ? ['Do not call this phone. A ring could give the caller away.'] : []),
      ...(state.wasDanger && kind !== 'violence'
        ? ['The caller first chose danger from a person, then changed it.']
        : []),
      ...(CONTACT[state.contact] ? [CONTACT[state.contact]] : []),
      ...(state.status === 'approved' && !state.location ? ['Help is approved, but there is no location yet.'] : []),
      ...(kindUnknown(state) ? ['The phone placed this call itself: nobody has said what happened yet.'] : []),
      ...(state.fall
        ? [
            state.fall.auto
              ? 'The phone felt a hard fall and nobody touched it for 30 seconds. Not confirmed.'
              : "The caller's phone felt a hard fall. Not confirmed.",
          ]
        : []),
      ...(state.alarm ? ["The caller's phone hears an alarm. Not confirmed."] : []),
      ...(state.photo?.sees ? [`The photo seems to show: ${SEEMS[state.photo.sees]}. Not confirmed.`] : []),
      ...(state.scanning ? ['The caller answers by blinking or with one touch: slow, but they are answering.'] : []),
    ],
  };
}
