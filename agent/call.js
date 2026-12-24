// One emergency call: what is known, what is being asked, and what to tell the operator next.
// Plain functions over one state object, with no AI and no network.
import { EMERGENCIES, LINES, QUESTIONS, REPLIED, UPDATE, URGENT, factLine, isUrgent } from './facts.js';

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
  message: null, // what the operator wants the user to read: { lines, read }
  photo: null, // { id, x, y, marks }: the flag's place in the photo from 0 to 1, and the AI's boxes
  photoAsks: [], // slots worth asking about after seeing the photo
  log: [], // the call as text: { who, text }
});

// The operator is on the line, so news is spoken. Before that, facts wait for intro().
const onTheLine = (state) => ['active', 'approved'].includes(state.status);

// Put the next question on the user's screen: the operator's first, then what the photo raised, then
// the dispatcher's list.
// The one showing stays until it is answered or skipped, so it never changes under a finger.
export function nextQuestion(state) {
  const open = (slot) => !Object.hasOwn(state.facts, slot);
  state.asks = state.asks.filter(open);
  if (state.pending && open(state.pending)) return;
  const rest = [...state.photoAsks, ...(FIRST_QUESTIONS[state.facts.emergency_type] ?? [])];
  state.pending = state.asks[0] ?? rest.find((slot) => open(slot) && !state.skipped.includes(slot)) ?? null;
}

// The operator wants to know: ask the user, after whatever is on their screen now.
export function askUser(state, slot) {
  state.skipped = state.skipped.filter((s) => s !== slot);
  if (!state.asks.includes(slot)) state.asks.push(slot);
  nextQuestion(state);
}

// The user doesn't know, or didn't answer in time. Returns what to tell the operator.
export function skip(state) {
  const slot = state.pending;
  if (!slot) return [];
  const asked = state.asks.includes(slot);
  state.asks = state.asks.filter((s) => s !== slot);
  state.skipped.push(slot);
  state.pending = null;
  nextQuestion(state);
  return asked ? [LINES.noAnswer] : [];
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
    LINES.plea,
  ];
}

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
const MOST_LINES = 3;
export function passOn(state, text, { icons = [], answers = null, options = [] } = {}) {
  const line = text.trim();
  if (!line) return;
  // A question stands alone on the screen, with its answer buttons.
  if (answers) return void (state.message = { lines: [line], read: false, icons, answers, options });
  const unread = state.message && !state.message.read && !state.message.answers ? state.message.lines : [];
  state.message = { lines: [...unread, line].slice(-MOST_LINES), read: false, ...(icons.length && { icons }) };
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
export const messageLine = ({ message }) =>
  message && !message.read ? (message.answers ? LINES.asked : LINES.onScreen) : LINES.repeat;

// The operator asked about `slot`: answer from confirmed facts, or ask the user.
export function answer(state, slot) {
  if (slot === 'are_you_ai') return { say: [LINES.ai] };
  if (slot === 'statement') return { say: [LINES.thanks] };
  if (slot === 'instruction' || slot === 'custom') return { say: [messageLine(state)] };
  if (slot === 'location') return { say: [locationLine(state)] };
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
  state.facts[slot] = value;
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
  if (state.status === 'rejected') return line(['cross'], 'ہمیں افسوس ہے، درخواست منظور نہیں ہوئی');
  if (state.pending) return line(['tap'], 'تصویر چنیں');
  if (state.facts.emergency_type === 'fire' && state.facts.trapped !== 'yes')
    return line(['down', 'run', 'door'], 'جھک کر باہر نکلیں');
  if (state.status === 'ringing') return line(['call'], 'ہم آپ کے لیے کال کر رہے ہیں');
  return line(['call'], 'ہم آپ کے ساتھ ہیں، بات ہو رہی ہے');
}
