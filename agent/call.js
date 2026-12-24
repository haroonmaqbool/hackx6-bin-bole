// One emergency call: what is known, what is being asked, and what to tell the operator next.
// Plain functions over one state object, with no AI and no network.
import { ASKING, EMERGENCIES, LINES, QUESTIONS, REPLIED, UPDATE, URGENT, factLine, isUrgent } from './facts.js';
import { CONTRADICTS, FOLLOW_UPS, NEXT_QUESTIONS, PROTOCOL } from './scenarios.js';

const MOVED_METRES = 25; // a pin moved further than this is worth telling the operator

// What a dispatcher asks first, so the app asks it while the phone is still ringing.
// Nothing for fire or violence: getting out or staying hidden comes before answering pictures.
const FIRST_QUESTIONS = {
  medical: ['patient', 'conscious', 'breathing', 'bleeding'],
  accident: ['people_count', 'conscious', 'bleeding', 'trapped'],
};

export const newState = () => ({
  status: 'idle', // idle, preparing (the user answers the first pictures), ringing, active, approved or rejected
  facts: {}, // what the user has tapped, by slot
  location: null, // { lat, lng, accuracy, confirmed }
  help: null, // the simulated ambulance: { from, route, startedAt, duration }
  pending: null, // the picture question on the user's screen
  asks: [], // slots the operator is waiting to hear about
  skipped: [], // slots the user didn't know
  rechecks: [], // slots being asked again: the old answer stands until a new one is tapped
  followUp: null, // the question on the screen that the app added by itself: the operator's go before it
  followUps: 0, // how many it has added
  message: null, // what the operator wants the user to read: { lines, read }
  photo: null, // { id, x, y, marks }: the flag's place in the photo from 0 to 1, and the AI's boxes
  photoAsks: [], // slots worth asking about after seeing the photo
  log: [], // the call as text: { who, text }
  contact: 'here', // here, quiet (questions go unanswered and the phone is not touched) or lost (the phone is gone)
  missed: 0, // questions in a row that ran out of time, with no touch in between
  goneAt: null, // when the phone's page went away
  alarm: null, // when the phone heard an alarm's beeps: a measurement, not a fact from the user
  scanning: false, // the answers light up one by one, and a blink or one touch picks: slower to answer
});

// The operator is on the line, so news is spoken. Before that, facts wait for intro().
// After a rejection too: something new from the user may change the operator's mind.
const onTheLine = (state) => ['active', 'approved', 'rejected'].includes(state.status);
// Help is approved or rejected only by someone who has picked up and heard what happened.
export const canDecide = onTheLine;
// Only help that was approved can have arrived.
export const canResolve = (state) => state.status === 'approved';

// Put the next question on the user's screen: the operator's first, then what the photo raised, then
// the dispatcher's list.
// The one showing stays until it is answered or skipped, so it never changes under a finger.
export function nextQuestion(state) {
  const open = (slot) => !Object.hasOwn(state.facts, slot) || state.rechecks.includes(slot);
  state.asks = state.asks.filter(open);
  // A follow-up the app added gives way to the operator, and comes back later.
  const waits = state.pending === state.followUp && state.asks.length && !state.asks.includes(state.pending);
  if (state.pending && open(state.pending) && !waits) return;
  state.followUp = null;
  const rest = [...state.photoAsks, ...(FIRST_QUESTIONS[state.facts.emergency_type] ?? [])];
  state.pending = state.asks[0] ?? rest.find((slot) => open(slot) && !state.skipped.includes(slot)) ?? null;
}

// Questions the answers so far have raised, newest answer first, then the usual next ones.
const raised = (state) => [
  ...Object.entries(state.facts)
    .reverse()
    .flatMap(([slot, value]) => FOLLOW_UPS[slot]?.[value] ?? []),
  ...(NEXT_QUESTIONS[state.facts.emergency_type] ?? []),
];
// Not worth asking: someone tapping pictures is awake, and only roads have traffic.
const pointless = ({ facts }, slot) =>
  (slot === 'conscious' && facts.patient === 'me') ||
  (['moving', 'cpr'].includes(slot) && (facts.patient === 'me' || facts.conscious === 'yes')) ||
  (slot === 'cpr' && facts.alone === 'alone') ||
  (slot === 'pregnant' && (facts.gender === 'man' || ['baby', 'child'].includes(facts.age_group))) ||
  (slot === 'under_vehicle' && facts.emergency_type !== 'accident') ||
  (slot === 'smoke' && ['accident', 'violence'].includes(facts.emergency_type)) ||
  (slot === 'hurt_count' && facts.injured === 'no');
const worthAsking = (state, slot) =>
  !Object.hasOwn(state.facts, slot) && !state.skipped.includes(slot) && !pointless(state, slot);

// Answering pictures must never keep someone from getting out or staying hidden.
const hasTime = ({ facts }) => {
  if (facts.emergency_type === 'fire') return facts.trapped === 'yes' || facts.got_out === 'yes';
  if (facts.emergency_type === 'violence') return facts.attacker_where === 'gone' || facts.safe_now === 'yes';
  return true;
};

// Nobody is waiting for an answer, so the app asks the next thing the answers have raised.
// It stops after a few, and at once when the user stops answering. Returns true if a question was added.
const MOST_FOLLOW_UPS = 6;
export function followUp(state) {
  const free =
    ['ringing', 'active'].includes(state.status) && !state.pending && !(state.message && !state.message.read);
  if (!free || state.missed || state.contact !== 'here' || state.followUps >= MOST_FOLLOW_UPS || !hasTime(state))
    return false;
  const slot = raised(state).find((s) => worthAsking(state, s));
  if (!slot) return false;
  state.pending = state.followUp = slot;
  state.followUps += 1;
  return true;
}

// What the operator may want to ask next, best first, as buttons on the desk: { slot, text }.
const MOST_SUGGESTIONS = 6;
export function suggestions(state) {
  if (!onTheLine(state)) return [];
  const slots = new Set([...raised(state), ...(PROTOCOL[state.facts.emergency_type] ?? [])]);
  return [...slots]
    .filter((slot) => worthAsking(state, slot) && !state.asks.includes(slot) && state.pending !== slot)
    .slice(0, MOST_SUGGESTIONS)
    .map((slot) => ({ slot, text: `${ASKING[slot]}؟` }));
}

// The operator wants to know: ask the user, after whatever is on their screen now.
export function askUser(state, slot) {
  if (Object.hasOwn(state.facts, slot) && !state.rechecks.includes(slot)) state.rechecks.push(slot);
  state.skipped = state.skipped.filter((s) => s !== slot);
  if (!state.asks.includes(slot)) state.asks.push(slot);
  nextQuestion(state);
}

// The user doesn't know, or didn't answer in time. Returns what to tell the operator.
export function skip(state) {
  const slot = state.pending;
  if (!slot) return [];
  const asked = state.asks.includes(slot);
  const several = state.asks.length > 1;
  state.asks = state.asks.filter((s) => s !== slot);
  state.rechecks = state.rechecks.filter((s) => s !== slot);
  state.skipped.push(slot);
  state.pending = null;
  nextQuestion(state);
  if (!asked) return [];
  // With several questions waiting, the operator must know which one this was.
  return [several ? `وہ ابھی یہ نہیں بتا سکے کہ ${ASKING[slot]}۔` : LINES.noAnswer];
}

// Life-threatening facts first, then in the order they were tapped.
const byUrgency = (state) =>
  Object.keys(state.facts).sort((a, b) => isUrgent(b, state.facts[b]) - isUrgent(a, state.facts[a]));

function locationLine({ location }) {
  if (!location) return LINES.noLocation;
  return location.confirmed ? LINES.location : LINES.locationGps;
}

// What the operator must know at once: the emergency, where, and everything tapped so far. Then a
// request for help, last so that it never delays a fact.
// Someone in danger may be hiding, so the operator is also told not to ring their phone.
export function openingFacts(state) {
  const kind = state.facts.emergency_type;
  const details = byUrgency(state).filter((slot) => slot !== 'emergency_type');
  return [
    factLine('emergency_type', kind),
    ...(kind === 'violence' ? [LINES.doNotCall] : []),
    locationLine(state),
    ...details.map((slot) => factLine(slot, state.facts[slot])),
    ...(state.photo ? [LINES.photo] : []),
    ...phoneNotes(state),
    LINES.plea,
  ];
}

// What the phone measured before the operator picked up: an alarm, slow answers, no answers at all.
const phoneNotes = (state) => [
  ...(state.alarm ? [LINES.alarm] : []),
  ...(state.scanning ? [LINES.scanning] : []),
  ...(state.contact === 'here' ? [] : [state.contact === 'lost' ? LINES.phoneLost : LINES.quiet]),
];

// What the agent says when the operator picks up.
export const intro = (state) => [LINES.intro, ...openingFacts(state)];

// Fixed sentences joined into one, the way a person tells it: "a۔ b۔ c۔" -> "a، b اور c۔"
const flow = (sentences) => {
  const parts = sentences.map((s) => s.replace(/۔$/, ''));
  const last = parts.pop();
  return `${parts.length ? `${parts.join('، ')} اور ` : ''}${last}۔`;
};

// The opening as it is spoken: the greeting, the situation in flowing sentences of up to three facts,
// then where, and the request for help. Every word still comes from the fixed sentences.
export function situation(state) {
  const kind = state.facts.emergency_type;
  const told = [
    factLine('emergency_type', kind),
    ...byUrgency(state)
      .filter((slot) => slot !== 'emergency_type')
      .map((slot) => factLine(slot, state.facts[slot])),
  ];
  const sentences = [];
  for (let i = 0; i < told.length; i += 3) sentences.push(flow(told.slice(i, i + 3)));
  return [
    LINES.intro,
    ...sentences,
    ...(kind === 'violence' ? [LINES.doNotCall] : []),
    locationLine(state),
    ...(state.photo ? [LINES.photo] : []),
    ...phoneNotes(state),
    LINES.plea,
  ].join(' ');
}

// The call is placed once the operator can be told enough: the first pictures are answered or skipped,
// a life-threatening answer came in, or time is up. Fire and danger have no first pictures: they ring at once.
export const PREPARE_MS = 30000;
export const readyToCall = (state, waited) =>
  state.status === 'preparing' &&
  (!state.pending ||
    waited >= PREPARE_MS ||
    Object.entries(state.facts).some(([slot, value]) => isUrgent(slot, value)));

// The operator wants the user to know or do something: "tell them to come outside". The user reads the
// operator's own words, never the AI's version of them. Lines not read yet stay on the screen.
// A question is always the last line, with its answer buttons under it.
const MOST_LINES = 3;
export function passOn(state, text, { icons = [], answers = null, options = [] } = {}) {
  const line = text.trim();
  if (!line) return;
  const open = state.message && !state.message.read ? state.message : null;
  const waiting = open?.answers ? open.lines.at(-1) : null; // a question the user has not answered yet
  const unread = open ? open.lines.slice(0, waiting ? -1 : undefined) : []; // instructions not read yet
  if (answers) {
    // A new question takes the place of one still waiting, and the operator is told so (messageLine).
    const lines = [...unread, line].slice(-MOST_LINES);
    state.message = { lines, read: false, icons, answers, options, ...(waiting && { replaced: true }) };
  } else if (waiting) {
    // An instruction goes above the waiting question, which keeps its answer buttons.
    const { icons: pictures, answers: buttons, options: choices } = open;
    const lines = [...unread, line, waiting].slice(-MOST_LINES);
    state.message = { lines, read: false, icons: pictures, answers: buttons, options: choices, above: true };
  } else {
    state.message = { lines: [...unread, line].slice(-MOST_LINES), read: false, ...(icons.length && { icons }) };
  }
}

// What the AI wants beside the operator's words: pictures (emoji, which every phone can draw) and, for a
// question, the answer buttons. Anything that isn't a picture or a short label is dropped.
const isPicture = (s) => typeof s === 'string' && s.length <= 12 && /^\p{Extended_Pictographic}/u.test(s);
const isLabel = (s) => typeof s === 'string' && s.trim().length > 0 && s.trim().length <= 24 && !/[۔؟!?.\n]/.test(s);
export function cleanShow(show, isQuestion) {
  const icons = (Array.isArray(show?.icons) ? show.icons : []).filter(isPicture).slice(0, 3);
  if (!isQuestion) return { icons };
  const options = (Array.isArray(show?.options) ? show.options : [])
    .filter((o) => isPicture(o?.icon) && isLabel(o?.label))
    .slice(0, 4)
    .map(({ icon, label }) => ({ icon, label: label.trim() }));
  if (show?.answers === 'choice' && options.length > 1) return { icons, answers: 'choice', options };
  return { icons, answers: show?.answers === 'number' ? 'number' : 'yes_no', options: [] };
}

// The user tapped an answer under the operator's question (null: they don't know).
// Returns what to tell the operator: which button was pressed.
export function reply(state, value) {
  const message = state.message;
  if (!message?.answers || message.read) return [];
  let line = LINES.noAnswer;
  if (value != null) {
    if (message.answers === 'yes_no') line = { yes: REPLIED.yes, no: REPLIED.no }[value];
    else if (message.answers === 'number') line = REPLIED.number[value];
    else line = message.options[value] && REPLIED.choice(message.options[value].label);
    if (!line) throw new Error('bad reply');
  }
  Object.assign(message, { read: true, answer: value });
  return onTheLine(state) ? [line] : [];
}

// The user tapped the tick under the message. Returns what to tell the operator.
export function readMessage(state) {
  if (!state.message || state.message.read || state.message.answers) return [];
  state.message.read = true;
  return onTheLine(state) ? [LINES.messageRead] : [];
}

// Said only when the words really are on the user's screen.
export function messageLine({ message }) {
  if (!message || message.read) return LINES.repeat;
  if (!message.answers || message.above) return LINES.onScreen; // the newest words are an instruction
  return message.replaced ? `${LINES.replaced} ${LINES.asked}` : LINES.asked;
}

// Talk about the call itself: a set line, or what is known said again. Null for any other slot.
export function talkLine(state, slot) {
  const waiting = state.asks.length || (state.message?.answers && !state.message.read);
  const everything = () => {
    const told = byUrgency(state).map((s) => factLine(s, state.facts[s]));
    return [...told, locationLine(state), ...phoneNotes(state)].join(' ');
  };
  if (slot === 'still_there') return waiting ? `${LINES.here} ${LINES.stillWaiting}` : LINES.here;
  if (slot === 'any_answer') return waiting ? LINES.stillWaiting : everything();
  if (slot === 'summary') return everything();
  if (slot === 'repeat_that') return state.log.findLast(({ who }) => who === 'ai')?.text ?? everything();
  return (
    { speak_to_them: LINES.speakToThem, sure: LINES.sure, personal: LINES.personal, language: LINES.language }[slot] ??
    null
  );
}

// The operator asked about `slot`: answer from confirmed facts, or ask the user.
export function answer(state, slot) {
  if (slot === 'are_you_ai') return { say: [LINES.ai] };
  if (slot === 'statement') return { say: [LINES.thanks] };
  if (slot === 'instruction' || slot === 'custom') return { say: [messageLine(state)] };
  if (slot === 'location') return { say: [locationLine(state)] };
  const about = talkLine(state, slot);
  if (about) return { say: [about] };
  if (Object.hasOwn(state.facts, slot)) return { say: [factLine(slot, state.facts[slot])] };
  if (Object.hasOwn(QUESTIONS, slot)) {
    askUser(state, slot);
    return { say: [LINES.wait], ask: slot };
  }
  return { say: [LINES.other] };
}

// The user tapped a picture. Returns what to say and whether it interrupts.
export function tap(state, slot, value) {
  const allowed = slot === 'emergency_type' ? EMERGENCIES : QUESTIONS[slot];
  if (!allowed?.includes(value)) throw new Error(`bad tap ${slot}=${value}`);
  const changed = state.facts[slot] !== value;
  const wasAsked = state.asks.includes(slot); // by the operator, so it is an answer and not news
  delete state.facts[slot]; // so the newest answer is last
  state.facts[slot] = value;
  state.rechecks = state.rechecks.filter((s) => s !== slot);
  for (const pair of CONTRADICTS) {
    const [other] = pair.filter(([s]) => s !== slot);
    if (pair.some(([s, v]) => s === slot && v === value) && state.facts[other[0]] === other[1])
      delete state.facts[other[0]];
  }
  nextQuestion(state);
  const urgent = isUrgent(slot, value);
  if (!onTheLine(state) || (!changed && !wasAsked)) return { say: [], urgent: false };
  const line = factLine(slot, value);
  return { say: wasAsked ? [line] : [urgent ? URGENT : UPDATE, line], urgent };
}

// Close enough over a city, where the ground is nearly flat.
const metres = (a, b) => {
  const rad = Math.PI / 180;
  return 6371000 * Math.hypot((a.lat - b.lat) * rad, (a.lng - b.lng) * rad * Math.cos(a.lat * rad));
};

// Where the user is: from GPS (unconfirmed) or a pin they confirmed. Returns what to tell the operator.
// GPS never moves a pin the user confirmed.
export function setLocation(state, { lat, lng, accuracy, confirmed }) {
  const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!valid) throw new Error('bad location');
  const old = state.location;
  if (old?.confirmed && !confirmed) return [];
  state.location = {
    lat,
    lng,
    accuracy: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : null,
    confirmed: confirmed === true,
  };
  if (!onTheLine(state)) return [];
  if (!old) return [UPDATE, locationLine(state)];
  if (!confirmed) return []; // a sharper GPS fix: the map shows it, no need to interrupt
  if (metres(old, state.location) > MOVED_METRES) return [UPDATE, LINES.locationMoved];
  return old.confirmed ? [] : [UPDATE, LINES.location];
}

// --- Is the caller still there? ---------------------------------------------
// Only what the phone measures is said: questions that ran out of time, no touch, a page that went away.
// Whether the person has collapsed is for the operator to judge, never the AI.

export const ANSWER_WAIT_MS = 20000; // how long the user gets to answer a question
export const SCAN_WAIT_MS = 60000; // longer when the answers light up one by one
export const answerWait = (state) => (state.scanning ? SCAN_WAIT_MS : ANSWER_WAIT_MS);
const AWAY_MS = 12000; // a page that reconnects sooner was only a weak signal
const MISSES_FOR_QUIET = 2;

// The user did something on the phone.
export function touched(state) {
  state.missed = 0;
}
// A question ran out of time. "Don't know" is a tap, not a miss.
export function missed(state) {
  state.missed += 1;
}

// Returns what to tell the operator when contact changes. Call it after a touch, a miss, and now and then.
export function checkContact(state, now) {
  const lost = state.goneAt != null && now - state.goneAt > AWAY_MS;
  const next = lost ? 'lost' : state.missed >= MISSES_FOR_QUIET ? 'quiet' : 'here';
  const was = state.contact;
  if (next === was) return { say: [], urgent: false };
  state.contact = next;
  if (!onTheLine(state)) return { say: [], urgent: false }; // the opening tells it (phoneNotes)
  if (next === 'here') return { say: [UPDATE, was === 'lost' ? LINES.phoneBack : LINES.touching], urgent: false };
  return { say: [URGENT, next === 'lost' ? LINES.phoneLost : LINES.quiet], urgent: true };
}

// The phone heard the beeps of an alarm. Said once, as unconfirmed: the user did not tap it.
export function heardAlarm(state, now) {
  if (state.alarm || state.status === 'idle') return [];
  state.alarm = { at: now };
  return onTheLine(state) ? [UPDATE, LINES.alarm] : [];
}

// The user answers by blinking or with one touch, so every answer takes longer. Returns what to tell the operator.
export function setScanning(state, on) {
  if (state.scanning === !!on) return [];
  state.scanning = !!on;
  return on && onTheLine(state) ? [UPDATE, LINES.scanning] : [];
}

// No camera for someone who should be getting out of a fire or staying hidden from a person.
export function mayPhotograph({ status, facts }) {
  if (!['preparing', 'ringing', 'active', 'approved'].includes(status)) return false;
  if (facts.emergency_type === 'fire') return facts.trapped === 'yes';
  return facts.emergency_type !== 'violence';
}

// What the AI may point out in the camera picture.
export const MARK_KINDS = ['person', 'blood', 'fire', 'smoke', 'vehicle'];
const MOST_MARKS = 3;

// The AI's boxes around what looks wrong: { kind, x, y, w, h }, from 0 to 1. A hint for the eye, never a fact.
export function cleanMarks(marks) {
  if (!Array.isArray(marks)) return [];
  return marks
    .filter((mark) => MARK_KINDS.includes(mark?.kind))
    .map(({ kind, x, y, w, h }) => ({ kind, x, y, w: Math.min(w, 1 - x), h: Math.min(h, 1 - y) }))
    .filter(({ x, y, w, h }) => [x, y, w, h].every(Number.isFinite) && x >= 0 && y >= 0 && w > 0.01 && h > 0.01)
    .slice(0, MOST_MARKS);
}

// The user sent a photo, with a flag where help is needed. Returns what to tell the operator.
export function addPhoto(state, { id, x, y, marks }) {
  if (!mayPhotograph(state)) throw new Error('no photo now');
  if (![x, y].every((n) => n >= 0 && n <= 1)) throw new Error('bad flag');
  state.photo = { id, x, y, marks: cleanMarks(marks) };
  return onTheLine(state) ? [UPDATE, LINES.photo] : [];
}

// The AI looked at the photo. What it saw is only a reason to ask the user, never a fact.
export function askAboutPhoto(state, slots) {
  state.photoAsks = slots.filter((slot) => Object.hasOwn(QUESTIONS, slot));
  nextQuestion(state);
}

// Demo only: a pretend ambulance sets off from about 2 km away once a human approved.
export const canSendHelp = (state) => state.status === 'approved' && !!state.location && !state.help;
export const ambulanceStart = ({ location: { lat, lng } }) => ({ lat: lat + 0.014, lng: lng - 0.014 });

// route: points along real roads. Without one, no ambulance is drawn, rather than one flying over houses.
export function sendHelp(state, now, route) {
  if (!canSendHelp(state) || !(route?.length > 1)) return;
  state.help = { from: route[0], route, startedAt: now, duration: 90000 };
}

// The facts the AI may choose from, by slot name.
export const confirmed = (state) =>
  Object.entries({ ...state.facts, location: null }).map(([slot, value]) => `${slot}: ${sentence(state, slot, value)}`);

// The sentence for a fact, or for the location, which is always answerable.
export const sentence = (state, slot, value = state.facts[slot]) =>
  slot === 'location' ? locationLine(state) : factLine(slot, value);
export const known = (state, slot) => slot === 'location' || Object.hasOwn(state.facts, slot);

// What the user's phone tells them to do: pictograms (names from public/shared/icons.js) and a short line.
// Written by code, so it can't promise help or give new advice.
export function screenLine(state) {
  const line = (icons, text) => ({ icons, text });
  if (state.status === 'approved') return line(['ambulance'], 'مدد منظور ہو گئی ہے، حوصلہ رکھیں');
  // Not the end: the call is still open, and anything new they tap is told to the operator.
  if (state.status === 'rejected')
    return line(['cross', 'tap'], 'ابھی مدد منظور نہیں ہوئی۔ کوئی نئی بات ہو تو نیچے دبائیں');
  if (state.pending) return line(['tap'], 'تصویر چنیں');
  if (state.facts.emergency_type === 'fire' && state.facts.trapped !== 'yes' && state.facts.got_out !== 'yes')
    return line(['down', 'run', 'door'], 'جھک کر باہر نکلیں');
  if (state.status === 'ringing') return line(['call'], 'ہم آپ کے لیے کال کر رہے ہیں');
  return line(['call'], 'ہم آپ کے ساتھ ہیں، بات ہو رہی ہے');
}
