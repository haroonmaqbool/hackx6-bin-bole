// One emergency call: what is known, what is being asked, and what to tell the operator next.
// Plain functions over one state object, with no AI and no network.
import {
  ANSWERED,
  ASKING,
  CHANGED,
  DONT_KNOW,
  EMERGENCIES,
  LINES,
  PHOTO_PLACE,
  PHOTO_SHOWS,
  PRESSED,
  QUESTIONS,
  REPLIED,
  Refused,
  NEWS,
  UPDATE,
  URGENT,
  factLine,
  answeredBy,
  cannotBoth,
  fits,
  isUrgent,
} from './facts.js';
import { isPicture, toPicture } from './pictures.js';

const MOVED_METRES = 25; // a pin moved further than this is worth telling the operator

// What a dispatcher asks first: what kind it is, then the signs of life. The call is placed once these
// are answered (readyToCall). Nothing for fire: getting out comes before answering pictures.
const FIRST_QUESTIONS = {
  medical: ['medical_kind', 'patient', 'conscious', 'breathing', 'bleeding'],
  accident: ['accident_kind', 'people_count', 'conscious', 'bleeding', 'trapped'],
};
// Asked too, but the call never waits for them: someone in danger is put through at once.
const NEXT_QUESTIONS = {
  violence: ['danger_kind', 'attacker_near'],
};
const MOST_SUGGESTED = 4; // on the operator's screen at once: more is a list to read, not a help

// What matters for each kind of emergency: the questions it asks first and the news the phone offers
// to tap. The operator's "not known yet" and the crew card list only these.
const MATTERS = {
  fire: ['floor', 'people_count', 'trapped', 'injured', 'breathing'],
  medical: ['patient', 'conscious', 'breathing', 'bleeding'],
  accident: ['people_count', 'injured', 'conscious', 'bleeding', 'trapped'],
  violence: ['injured', 'bleeding', 'trapped'],
};
// ...and the questions that belong to this kind alone (what is burning, is the attacker near).
export function factsThatMatter(state) {
  const kind = state.facts.emergency_type;
  // After a fall the signs of life matter, but not what kind of medical problem: nobody said it is one.
  const own = kindUnknown(state) ? [] : Object.keys(QUESTIONS).filter((slot) => fits(slot, kind) && !fits(slot));
  return [...(MATTERS[kind] ?? []), ...own];
}

export const newState = () => ({
  status: 'idle', // idle, preparing (the user answers the first pictures), ringing, active, approved or rejected
  facts: {}, // what the user has tapped, by slot
  location: null, // { lat, lng, accuracy, confirmed }
  help: null, // the simulated ambulance: { from, route, startedAt, duration }
  pending: null, // the picture question on the user's screen
  asks: [], // slots the operator is waiting to hear about
  aiming: false, // the camera is open on the phone
  skipped: [], // slots the user didn't know, or did not answer in time
  ranOut: [], // the ones that ran out of time: asked once more when the user is back (checkContact)
  message: null, // what the operator wants the user to read: { lines, read }
  photo: null, // { id, x, y, marks, region?, sees?, match? }: photo coordinates from 0 to 1
  photoAsks: [], // slots worth asking about after seeing the photo
  plan: [], // ready questions the AI suggests to the operator, by slot (planQuestions)
  own: [], // questions the AI wrote itself, suggested too: { question, icons, answers, options }
  plannedFrom: {}, // the facts it knew when it suggested them: once one is corrected, they no longer fit
  plannedWith: '', // what was known when the AI last planned (learned)
  asked: [], // suggested questions that were put on the phone, so none is suggested twice
  answers: [], // what was answered on a screen of words: { question, answer, line, value, buttons }. Never asked again.
  last: null, // what the person pressed last, for "change it": a slot, the number of an answer, or 'message'
  changing: false, // they are changing an earlier answer now
  changed: {}, // what they changed after the operator heard it, by slot or answer number: { was, late }
  setAside: {}, // facts that only fit an emergency they no longer mean (changeKind)
  wasDanger: false, // it was a danger call once
  approvedOn: null, // what was known when help was approved
  log: [], // the call as text: { who, text }
  seenAt: null, // when the phone last checked in (seen)
  contact: 'here', // here, quiet (questions go unanswered and the phone is not touched) or lost (the phone is gone)
  missed: 0, // questions in a row that ran out of time, with no touch in between
  stillThere: null, // help is on the way and the phone asks "are you with us?": { at, turn } (stayOn)
  stayed: 0, // how often it has asked: the pictures take turns
  goneAt: null, // when the phone's page went away
  alarm: null, // when the phone heard an alarm's beeps: a measurement, not a fact from the user
  // The phone felt a hard knock and then stillness: { at, auto, tapped }. auto: nobody touched it after, so the phone
  // placed the call itself; tapped: the person has since said what happened. A measurement, not a fact from the user.
  fall: null,
  scanning: false, // the answers light up one by one, and a blink or one touch picks: slower to answer
});

// The operator is on the line, so news is spoken. Before that, facts wait for intro().
// After a rejection too: something new from the user may change the operator's mind.
export const onTheLine = (state) => ['active', 'approved', 'rejected'].includes(state.status);
// Help is approved or rejected only by someone who has picked up and heard what happened.
export const canDecide = onTheLine;
// Only help that was approved can have arrived.
export const canResolve = (state) => state.status === 'approved';

// Put the next question on the user's screen: the operator's first. Before the pickup the set pictures follow, so
// that the call can start with the facts. After it the operator leads: nothing is asked that they did not ask.
// The one showing stays until it is answered or skipped, so it never changes under a finger.
export function nextQuestion(state) {
  const kind = state.facts.emergency_type;
  const open = (slot) =>
    slot === 'emergency_type' ? kindUnknown(state) : !Object.hasOwn(state.facts, answeredBy(state.facts, slot));
  state.asks = state.asks.filter(open);
  // While what happened is unknown, a question the call chose as a medical one gives way to "what happened?".
  const stays = state.pending === 'emergency_type' || (fits(state.pending, kind) && !kindUnknown(state));
  if (state.pending && open(state.pending) && stays) return;
  // A call the phone placed after a fall asks first what happened, and nothing that takes the answer for granted.
  const rest = kindUnknown(state) ? ['emergency_type'] : onTheLine(state) ? [] : setQuestions(state);
  // What happened is asked again after it ran out of time: the phone goes on buzzing, and silence is counted.
  const again = (slot) => !state.skipped.includes(slot) || (slot === 'emergency_type' && state.ranOut.includes(slot));
  state.pending = state.asks[0] ?? rest.find((slot) => open(slot) && again(slot)) ?? null;
}

// The phone placed this call after a fall and nobody has said what happened yet. The call runs as a medical one, so
// that its news buttons fit someone who fell (breathing, conscious, bleeding), but that kind is never told as a fact.
export const kindUnknown = (state) => !!state.fall?.auto && !state.fall.tapped;
// The pictures for this kind of emergency, and what the photo raised.
// Someone who taps "it is me" is awake: "are they conscious?" is not asked of them.
const setQuestions = ({ photoAsks, facts: { emergency_type: kind, patient } }) =>
  [...photoAsks, ...(FIRST_QUESTIONS[kind] ?? []), ...(NEXT_QUESTIONS[kind] ?? [])].filter(
    (slot) => !(slot === 'conscious' && patient === 'me'),
  );

// While the user points the camera, only what the operator asked may cover it: the phone holds the set pictures
// back (renderQuestions in user.js), so their time does not run either.
// While they change an earlier answer, every question waits behind it.
export const heldBack = ({ aiming, changing, message, asks, pending }) =>
  changing || (aiming && !(message && !message.read) && !asks.includes(pending));

// What is known and has been tried. The AI thinks of new questions only when this has changed.
export const learned = ({ facts, answers, skipped, asked }) =>
  JSON.stringify([facts, answers.length, skipped.length, asked.length]);
// Is it time for the AI to think of what the operator could ask next? Not while the operator waits for an answer, and
// not while the person is not answering at all.
export const wantsPlan = (state) =>
  (onTheLine(state) || (state.status === 'ringing' && !state.pending)) &&
  !state.asks.length &&
  !(state.message && !state.message.read) &&
  state.missed === 0 &&
  learned(state) !== state.plannedWith;

// What the operator could ask next, as buttons on their screen: the set pictures that are still open, then the AI's
// ideas. Nothing here reaches the phone until the operator presses it (takeSuggestion).
export function suggestions(state) {
  if (!onTheLine(state)) return [];
  const { facts, asks, skipped, pending, plannedFrom } = state;
  const fresh = Object.entries(plannedFrom).every(([slot, value]) => facts[slot] === value);
  const open = (slot) =>
    fits(slot, kindUnknown(state) ? null : facts.emergency_type) && // after a fall: nothing for one kind only
    !Object.hasOwn(facts, answeredBy(facts, slot)) &&
    ![...asks, ...skipped, pending].includes(slot);
  const slots = [...new Set([...setQuestions(state), ...(fresh ? state.plan : [])])].filter(open);
  return [
    ...slots.map((slot) => ({ slot, question: `${ASKING[slot]}؟` })),
    ...(fresh ? state.own : []).map(({ question }) => ({ question })),
  ].slice(0, MOST_SUGGESTED);
}

// The operator pressed one: from now on it is their question. Returns its words.
export function takeSuggestion(state, { slot, question } = {}) {
  const chosen = suggestions(state).find((one) => (slot ? one.slot === slot : !one.slot && one.question === question));
  if (!chosen) throw new Refused('That was asked already');
  if (slot) askUser(state, slot);
  else {
    const { question: words, ...show } = state.own.find((own) => own.question === question);
    const others = state.own.filter((own) => own.question !== question);
    passOn(state, words, show);
    state.asked.push(words);
    state.own = others;
  }
  return chosen.question;
}

// The operator wants to know: ask the user, after whatever is on their screen now.
export function askUser(state, slot) {
  state.skipped = state.skipped.filter((s) => s !== slot);
  if (state.aiming && !state.asks.includes(state.pending)) state.pending = null; // held back, so it is on no screen
  if (!state.asks.includes(slot)) state.asks.push(slot);
  nextQuestion(state);
}

// The user doesn't know, or didn't answer in time. Returns what to tell the operator.
export function skip(state, timedOut = false) {
  const slot = state.pending;
  if (!slot) return [];
  const asked = state.asks.includes(slot);
  state.asks = state.asks.filter((s) => s !== slot);
  state.skipped.push(slot);
  if (timedOut) state.ranOut.push(slot);
  else {
    state.last = slot;
    state.ranOut = state.ranOut.filter((s) => s !== slot); // "don't know" is an answer: not asked again
  }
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

// The emergency, as the operator hears it first. A call the phone placed after a fall starts with what the phone felt.
const kindLine = (state) =>
  kindUnknown(state) ? LINES.fallAuto : factLine('emergency_type', state.facts.emergency_type);

// What the operator must know at once: the emergency, where, and everything tapped so far. Then a
// request for help, last so that it never delays a fact.
// Someone in danger may be hiding, so the operator is also told not to ring their phone.
export function openingFacts(state) {
  const details = byUrgency(state).filter((slot) => slot !== 'emergency_type');
  return [
    kindLine(state),
    ...dangerNotes(state),
    locationLine(state),
    ...details.map((slot) => factLine(slot, state.facts[slot])),
    ...state.answers.map((a) => a.line), // answered while the phone rang: nothing they tapped goes unsaid
    ...photoLines(state),
    ...phoneNotes(state),
    LINES.plea,
  ];
}

// Someone in danger may be hiding. Once a call was about danger it stays silent to its end, also when the emergency was
// changed: that may have been a slip, or the person they are afraid of. No light, no sound, and nobody rings the phone.
export const staysSilent = ({ facts, wasDanger }) => wasDanger || facts.emergency_type === 'violence';
const dangerNotes = (state) => [
  ...(state.wasDanger && state.facts.emergency_type !== 'violence' ? [LINES.wasDanger] : []),
  ...(staysSilent(state) ? [LINES.doNotCall] : []),
];

// What the phone measured before the operator picked up: an alarm, slow answers, no answers at all.
const phoneNotes = (state) => [
  ...(state.fall && !kindUnknown(state) ? [state.fall.auto ? LINES.fallAuto : LINES.fall] : []),
  ...(state.alarm ? [LINES.alarm] : []),
  ...(state.scanning ? [LINES.scanning] : []),
  ...(state.contact === 'here' ? [] : [state.contact === 'lost' ? LINES.phoneLost : LINES.quiet]),
];

// What the operator may have been told that the phone only guessed: a sound like an alarm, the camera's mark in the photo.
export const guessLines = (state) => [
  ...(state.photo?.region && (state.photo.sees || !state.photo.region.manual) ? photoLines(state) : []),
  ...(state.alarm ? [LINES.alarm] : []),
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
export function situationParts(state) {
  const told = [
    kindLine(state),
    ...byUrgency(state)
      .filter((slot) => slot !== 'emergency_type')
      .map((slot) => factLine(slot, state.facts[slot])),
  ];
  const sentences = [];
  for (let i = 0; i < told.length; i += 3) sentences.push(flow(told.slice(i, i + 3)));
  return [
    LINES.intro,
    ...sentences,
    ...state.answers.map((a) => a.line),
    ...dangerNotes(state),
    locationLine(state),
    ...photoLines(state),
    ...phoneNotes(state),
  ];
}
export const situation = (state) => situationParts(state).join(' ');

// The call is placed once the operator can be told enough: the first pictures are answered or skipped,
// a life-threatening answer came in, or time is up. Fire and danger have no first pictures: they ring at once.
export const PREPARE_MS = 30000;
export const readyToCall = (state, waited) =>
  state.status === 'preparing' &&
  (!FIRST_QUESTIONS[state.facts.emergency_type]?.includes(state.pending) ||
    waited >= PREPARE_MS ||
    Object.entries(state.facts).some(([slot, value]) => isUrgent(slot, value)));

// The AI read the call so far and thought of what the operator could ask next: ready picture questions by name, and
// questions of its own. Its newest ideas replace the last ones. Nothing already asked or answered is suggested.
// knew: the facts it was given. One may have been corrected while it was thinking.
export function planQuestions(state, slots, own = [], knew = { ...state.facts }) {
  state.plannedFrom = knew;
  state.plan = Array.isArray(slots) ? slots.filter((slot) => typeof slot === 'string') : [];
  const seen = new Set([...state.asked, ...state.answers.map((a) => a.question)]);
  state.own = [];
  for (const q of Array.isArray(own) ? own : []) {
    const question = cleanQuestion(q?.question);
    if (!question || seen.has(question)) continue;
    const show = cleanShow(q, true);
    if (q.answers === 'choice' && show.answers !== 'choice') continue; // an open question with no answers left: yes and no would mean nothing
    seen.add(question);
    state.own.push({ question, ...show });
  }
}

// The AI's own question: one short question in Urdu and nothing else. It is shown to the person and quoted
// to the operator with their answer, so it may not carry a statement, advice or a second sentence.
function cleanQuestion(text) {
  if (typeof text !== 'string') return null;
  const question = text
    .trim()
    .replace(/[?؟]+$/, '')
    .trim();
  if (question.length < 4 || question.length > 70) return null;
  if (!/[\u0600-\u06ff]/.test(question) || /[۔.!?؟\n:؛]/.test(question)) return null;
  return `${question}؟`;
}

// The operator wants the user to know or do something: "tell them to come outside". The user reads the
// operator's own words, never the AI's version of them. Lines not read yet stay on the screen.
// A question is always the last line, with its answer buttons under it.
const MOST_LINES = 3;
export function passOn(state, text, { icons = [], answers = null, options = [] } = {}) {
  const line = text.trim();
  if (!line) return;
  const open = state.message && !state.message.read ? state.message : null;
  if (answers && open?.answers && open.lines.at(-1) === line) {
    // The very question on their screen: its buttons stay as they are, under the finger.
    return;
  }
  if (answers) state.own = []; // the operator asked something new: one of the AI's ideas may be this very one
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

// What the AI wants beside the operator's words: pictures (names from agent/pictures.js) and, for a
// question, the answer buttons. Anything that isn't a picture or a short label is dropped.
// A label names the picture in up to three words ("کئی دنوں سے", "کوئی نہیں"). It is spoken as the user's
// choice, so it may not be a sentence that tells a story: no "is", "was", "went", "is doing".
const TELLS = /(^| )(ہے|ہیں|ہو|تھا|تھی|تھے|گیا|گئی|گئے|رہا|رہی|رہے)( |$)/;
const isLabel = (s) =>
  typeof s === 'string' &&
  /^\S+( \S+){0,2}$/.test(s.trim()) &&
  s.trim().length <= 24 &&
  !/[۔؟!?.\n]/.test(s) &&
  !TELLS.test(s.trim());
const MOST_OPTIONS = 6; // two columns of three still fit a small phone
// Someone who cannot read tells the answers apart by their pictures, and the operator hears only the label:
// so no two answers may share either.
const allDifferent = (options) =>
  options.filter(
    (o, i) => options.findIndex((other) => other.icon === o.icon || other.label.trim() === o.label.trim()) === i,
  );
export function cleanShow(show, isQuestion) {
  const icons = (Array.isArray(show?.icons) ? show.icons : [])
    .filter(isPicture)
    .map((i) => toPicture(i))
    .filter((icon, i, all) => all.indexOf(icon) === i)
    .slice(0, 3);
  if (!isQuestion) return { icons };
  const options = allDifferent(
    (Array.isArray(show?.options) ? show.options : [])
      .filter((o) => isPicture(o?.icon) && isLabel(o?.label))
      .map(({ icon, label }) => ({ icon: toPicture(icon, label), label: label.trim() })), // first: two may become one
  ).slice(0, MOST_OPTIONS);
  if (show?.answers === 'choice' && options.length > 1) return { icons, answers: 'choice', options };
  return { icons, answers: show?.answers === 'number' ? 'number' : 'yes_no', options: [] };
}

// May this answer be taken? question: the one the person was looking at. If another took its place while the
// finger was on its way down, the tap is not an answer to that one.
// An answer that comes after its time ran out (no signal), or after "don't know", still counts while nothing newer was asked.
// label: the words on the button they pressed. The same question may have come back with its buttons in another order.
export const canReply = ({ message }, value, question, label) =>
  !!message?.answers &&
  (!message.read || (message.answer == null && value != null)) &&
  (question === undefined || question === message.lines.at(-1)) &&
  (label === undefined || label === message.options?.[value]?.label);

// The words on the button that was pressed, and the sentence for it. buttons: { answers, options }.
function pressedOn({ answers, options }, value) {
  if (value === null) return [DONT_KNOW, REPLIED.choice(DONT_KNOW)];
  let pressed, line;
  if (answers === 'yes_no') [pressed, line] = [PRESSED[value], REPLIED[value]];
  else if (answers === 'number') [pressed, line] = [PRESSED.number[value], REPLIED.number[value]];
  else if (options[value]) {
    pressed = options[value].label;
    line = REPLIED.choice(pressed);
  }
  if (typeof pressed !== 'string' || !['yes', 'no', 0, 1, 2, 3, 4, 5].includes(value)) throw new Refused('bad reply');
  return [pressed, line];
}

// The user tapped an answer under a question in words (null: they don't know, or time ran out if not tapped).
// Returns what to tell the operator: which button was pressed. The answer is remembered with its question.
export function reply(state, value, { tapped = false, question } = {}) {
  if (!canReply(state, value, question)) return [];
  const message = state.message;
  let say = [LINES.noAnswer];
  if (tapped) state.last = 'message';
  if (value != null) {
    const { icons, answers, options } = message;
    const [pressed, line] = pressedOn(message, value);
    const asked = message.lines.at(-1);
    // Asked before: the new answer takes its place. Two answers to one question, and nobody knows which is true.
    const before = state.answers.findIndex((a) => a.question === asked);
    const at = before < 0 ? state.answers.length : before;
    const told = ANSWERED(asked, line, at);
    state.answers[at] = { question: asked, answer: pressed, line: told, value, buttons: { icons, answers, options } };
    state.last = at;
    say = message.read ? [told] : [line];
  }
  Object.assign(message, { read: true, answer: value, expired: !tapped && value == null });
  nextQuestion(state);
  return onTheLine(state) ? say : [];
}

// They change an answer they gave on a screen of words (value null: they don't know after all). Returns what it was.
// question, label: what they were looking at, as in canReply.
export function changeAnswer(state, at, value, { question, label } = {}) {
  const answer = state.answers[at];
  if (!answer || answer.question !== question) throw new Refused('no such answer');
  if (label !== undefined && label !== answer.buttons.options?.[value]?.label) throw new Refused('no such button');
  const was = answer.answer;
  const [pressed, line] = pressedOn(answer.buttons, value);
  Object.assign(answer, { answer: pressed, value, line: ANSWERED(question, line, at) });
  state.last = at;
  if (was !== pressed) planAgain(state);
  return was;
}

// What the person says now about one thing: a slot, or the number of an answer on a screen of words. null: not known.
export const valueOf = (state, key) => state.facts[key] ?? state.answers[key]?.answer ?? null;
export const valuesNow = (state) => ({ ...state.facts, ...state.answers.map(({ answer }) => answer) });

// Of these facts, the ones that only fit another kind of emergency.
export const notFitting = (facts, kind) =>
  Object.fromEntries(
    Object.entries(facts).filter(
      ([slot, value]) => value !== null && !fits(slot, kind) && Object.hasOwn(QUESTIONS, slot),
    ),
  );

// What the operator hears when something they were told has changed. was: what they heard.
// fixed: the person put it right on the screen for that; otherwise they pressed a news button.
// gone: facts they heard that only fitted the wrong emergency.
export function changeLine(state, key, was, { fixed = true, gone = {} } = {}) {
  const words = state.answers[key];
  if (words) return CHANGED.words(words.line, was);
  const old = [factLine(key, was), ...Object.entries(gone).map(([slot, value]) => factLine(slot, value))];
  const now = state.facts[key];
  if (now === undefined) return CHANGED.unsure(old);
  if (key !== 'emergency_type') return CHANGED[fixed ? 'fixed' : 'news'](factLine(key, now), old);
  const own = Object.keys(state.facts).filter((slot) => slot !== key && !fits(slot)); // what is known of this kind already
  const lines = [key, ...own].map((slot) => factLine(slot, state.facts[slot]));
  const line = CHANGED[was === 'violence' ? 'leftDanger' : 'fixed'](lines.join(' '), old);
  return staysSilent(state) ? `${line} ${LINES.doNotCall}` : line;
}

// What the person already answered on a screen of words, by its number in state.answers (from 1).
export const recalled = (state, numbers) =>
  [...new Set(Array.isArray(numbers) ? numbers : [])].map((n) => state.answers[n - 1]?.line).filter(Boolean);

// The user tapped the tick under the message. Returns what to tell the operator.
// seen: the lines that were on the screen. One that arrived in the same moment was not seen, so it stays.
export function readMessage(state, seen) {
  if (!state.message || state.message.read || state.message.answers) return [];
  const unseen = Array.isArray(seen) ? state.message.lines.filter((line) => !seen.includes(line)) : [];
  if (unseen.length) {
    state.message.lines = unseen;
    return [];
  }
  state.message.read = true;
  state.last = 'message'; // ticked away without reading: it can be seen again
  nextQuestion(state);
  return onTheLine(state) ? [LINES.messageRead] : [];
}

// Said only when the words really are on the user's screen.
export function messageLine({ message, contact }) {
  if (!message || message.read) return LINES.repeat;
  if (contact === 'lost') return LINES.offline;
  if (!message.answers || message.above) return LINES.onScreen; // the newest words are an instruction
  return message.replaced ? `${LINES.replaced} ${LINES.asked}` : LINES.asked;
}

// The operator asked about `slot`: answer from confirmed facts, or ask the user.
export function answer(state, slot) {
  if (slot === 'are_you_ai') {
    const toldBefore = state.log.some(({ who, text }) => who === 'ai' && text.includes(LINES.ai));
    return { say: [toldBefore ? LINES.aiAgain : LINES.ai] };
  }
  if (slot === 'statement') return { say: [LINES.thanks] };
  if (slot === 'instruction' || slot === 'custom') return { say: [messageLine(state)] };
  if (slot === 'location') return { say: [locationLine(state)] };
  if (slot === 'emergency_type' && kindUnknown(state)) {
    askUser(state, slot);
    return { say: [state.contact === 'lost' ? LINES.offline : LINES.wait], ask: slot };
  }
  const known = answeredBy(state.facts, slot);
  if (Object.hasOwn(state.facts, known)) return { say: [factLine(known, state.facts[known])] };
  if (fits(slot, state.facts.emergency_type)) {
    askUser(state, slot);
    return { say: [state.contact === 'lost' ? LINES.offline : LINES.wait], ask: slot };
  }
  return { say: [LINES.other] };
}

// The AI's ideas were for an answer that has changed: they are dropped, and it thinks again.
function planAgain(state) {
  state.own = [];
  state.plan = [];
  state.plannedWith = '';
}

// The emergency itself was wrong. Facts that only fit the old one are set aside, not deleted: someone who pressed the
// wrong sign here too, and goes back, need not answer them again.
function changeKind(state, was) {
  const kind = state.facts.emergency_type;
  const all = { ...state.setAside, ...state.facts };
  const own = Object.keys(all).filter((slot) => slot !== 'emergency_type' && !fits(slot));
  for (const slot of own) {
    const [to, from] = fits(slot, kind) ? [state.facts, state.setAside] : [state.setAside, state.facts];
    to[slot] = all[slot];
    delete from[slot];
    delete state.changed[slot];
  }
  state.asks = state.asks.filter((slot) => fits(slot, kind));
  state.photoAsks = state.photoAsks.filter((slot) => fits(slot, kind));
  state.wasDanger ||= was === 'violence';
}

// The user tapped a picture. Returns what to say and whether it interrupts.
// value null takes an answer back: they don't know after all.
const told = new WeakMap(); // how many facts this call has volunteered
const opener = (state) => (told.set(state, (told.get(state) ?? -1) + 1), NEWS[told.get(state) % NEWS.length]);

export function tap(state, slot, value) {
  const allowed = slot === 'emergency_type' ? EMERGENCIES : Object.hasOwn(QUESTIONS, slot) && QUESTIONS[slot];
  const known = Object.hasOwn(state.facts, slot);
  const takesBack = value === null && known && slot !== 'emergency_type';
  if (!allowed || !(takesBack || allowed.includes(value))) throw new Refused('bad tap');
  if (slot !== 'emergency_type' && !fits(slot, state.facts.emergency_type)) throw new Refused('not in this emergency');
  if (slot === 'emergency_type' && kindUnknown(state)) return firstKind(state, value);
  const was = state.facts[slot];
  const changed = was !== value;
  const corrects = changed && known ? { [slot]: was } : null; // the old answer
  const wasAsked = state.asks.includes(slot); // by the operator, so it is an answer and not news
  const late = state.skipped.includes(slot); // they pressed "don't know" first
  if (takesBack) {
    delete state.facts[slot];
    if (!late) state.skipped.push(slot);
  } else state.facts[slot] = value;
  state.last = slot;
  // "Me" and "unconscious": one of them is wrong, or someone else has the phone now. Nobody knows which, so the sign
  // that can kill stays, "me" does not, and the operator hears both.
  const clash = cannotBoth(state.facts);
  if (clash) {
    delete state.facts.patient;
    planAgain(state);
    if (slot === 'patient') {
      state.asks = state.asks.filter((asked) => asked !== slot);
      if (state.pending === slot) state.pending = null;
      if (!late) state.skipped.push(slot); // answered as well as it can be: not asked again by itself
      nextQuestion(state);
      const say = onTheLine(state) ? [CHANGED.news(factLine(slot, value), [factLine('conscious', 'no')])] : [];
      return { say, urgent: false, reply: true, corrects: null };
    }
  }
  if (corrects) {
    if (slot === 'emergency_type') changeKind(state, was);
    planAgain(state);
  }
  nextQuestion(state);
  if (takesBack) return { say: [], urgent: false, reply: true, corrects };
  const urgent = isUrgent(slot, value);
  if (!onTheLine(state) || (!changed && !wasAsked)) return { say: [], urgent: false };
  const line = clash ? CHANGED.news(factLine(slot, value), [factLine('patient', 'me')]) : factLine(slot, value);
  return {
    say: wasAsked || late || corrects ? [line] : [urgent ? URGENT : opener(state), line],
    urgent,
    reply: wasAsked || late || !!corrects,
    corrects,
  }; // a fact they tapped on their own gets an opener, a different one each time
}

// The phone placed the call after a fall, and now the person says what happened. It is news, never a correction: the
// operator never heard the kind the call ran as. fresh: so the server logs it, even when it is that same kind.
function firstKind(state, value) {
  const was = state.facts.emergency_type;
  const wasAsked = state.asks.includes('emergency_type');
  state.fall.tapped = true;
  state.facts.emergency_type = value;
  state.last = 'emergency_type';
  state.skipped = state.skipped.filter((slot) => slot !== 'emergency_type');
  if (was !== value) changeKind(state, was);
  planAgain(state);
  nextQuestion(state);
  if (!onTheLine(state)) return { say: [], urgent: false, fresh: true }; // the opening tells it
  const line = [factLine('emergency_type', value), ...(value === 'violence' ? [LINES.doNotCall] : [])].join(' ');
  return {
    say: wasAsked ? [line] : [opener(state), line],
    urgent: false,
    reply: wasAsked,
    corrects: null,
    fresh: true,
  };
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
  if (!valid) throw new Refused('bad location');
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
const HIDDEN_AWAY_MS = 75000; // behind another app, a browser may let the page check in only once a minute
const MISSES_FOR_QUIET = 2;

// The user did something on the phone.
export function touched(state) {
  state.missed = 0;
  state.stillThere = null; // any touch answers "are you with us?"
}
// A question ran out of time. "Don't know" is a tap, not a miss.
export function missed(state) {
  state.missed += 1;
}

// The phone checks in every few seconds: a connection that freezes never says that it closed.
export function seen(state, now, hidden = false) {
  Object.assign(state, { seenAt: now, hiddenPage: hidden === true });
}

// Returns what to tell the operator when contact changes. Call it after a touch, a miss, and now and then.
export function checkContact(state, now) {
  const closed = state.goneAt != null && now - state.goneAt > AWAY_MS;
  const silent = state.seenAt != null && now - state.seenAt > (state.hiddenPage ? HIDDEN_AWAY_MS : AWAY_MS);
  const lost = closed || silent;
  const next = lost ? 'lost' : state.missed >= MISSES_FOR_QUIET ? 'quiet' : 'here';
  const was = state.contact;
  if (next === was) return { say: [], urgent: false };
  state.contact = next;
  if (next === 'here' && state.ranOut.length) {
    state.skipped = state.skipped.filter((slot) => !state.ranOut.includes(slot));
    state.ranOut = [];
    nextQuestion(state);
  }
  if (!onTheLine(state)) return { say: [], urgent: false }; // the opening tells it (phoneNotes)
  if (next === 'here') return { say: [UPDATE, was === 'lost' ? LINES.phoneBack : LINES.touching], urgent: false };
  const quiet = state.stillThere ? LINES.stillQuiet : LINES.quiet;
  return { say: [URGENT, next === 'lost' ? LINES.phoneLost : quiet], urgent: true };
}

// --- Staying with them until help is there -----------------------------------
// After help is approved nobody asks anything, so someone who went still with the page open would never be noticed.
// The phone asks now and then whether they are with us: one picture, one kind line, and any touch answers it.
// Two that go unanswered are told like two unanswered questions (checkContact). Not for someone who should be
// getting out of a fire or hiding from a person: the same people who get no camera.

export const STAY_MS = 30000; // this long without a touch, and the phone asks
// Kind and true whenever they are shown: no promise of when help comes, and nothing about how the person feels.
const COMPANY = [
  { picture: 'friend', text: 'ہم آپ کے ساتھ ہیں' },
  { picture: 'help', text: 'آپ اکیلے نہیں ہیں' },
  { picture: 'phone_talk', text: 'ہم لائن پر ہیں، کال بند نہیں ہوئی' },
];
export const staysWith = (state) => state.status === 'approved' && mayPhotograph(state);
// A question with its own time is on the phone: that one counts, not this. An instruction nobody ticks has no time
// of its own, so the phone still asks over it.
const timedElsewhere = ({ pending, message }) => (message && !message.read ? !!message.answers : !!pending);
const canBeAsked = (state) =>
  state.contact !== 'lost' && !state.hiddenPage && !state.aiming && !state.changing && !timedElsewhere(state);

// Time is up: put the question on the phone, or count the one that was there as unanswered. Returns whether it was.
// Once the operator has heard that they are quiet it stays on the phone as it is, until a touch.
export function stayOn(state, now) {
  const unanswered = !!state.stillThere;
  if (!staysWith(state) || !canBeAsked(state)) {
    state.stillThere = null;
    return false;
  }
  if (unanswered && state.contact === 'quiet') return false;
  if (unanswered) missed(state);
  state.stillThere = { at: now, turn: state.stayed++ };
  return unanswered;
}
// What the phone shows for it, or null while something else is on the phone.
export function stayScreen(state) {
  if (!state.stillThere || !staysWith(state) || timedElsewhere(state)) return null;
  return { at: state.stillThere.at, ...COMPANY[state.stillThere.turn % COMPANY.length] };
}

// The phone heard the beeps of an alarm. Said once, as unconfirmed: the user did not tap it.
export function heardAlarm(state, now) {
  if (state.alarm || state.status === 'idle') return [];
  state.alarm = { at: now };
  return onTheLine(state) ? [UPDATE, LINES.alarm] : [];
}

// The phone felt a hard knock and then stillness (public/user/fall.js), during the call or just before it.
// Said once, as unconfirmed: nobody tapped it, and the phone may only have been dropped.
export function felt(state, now) {
  if (state.fall || state.status === 'idle') return [];
  state.fall = { at: now, auto: false, tapped: false };
  return onTheLine(state) ? [UPDATE, LINES.fall] : [];
}

// The user answers by blinking or with one touch, so every answer takes longer. Returns what to tell the operator.
export function setScanning(state, on) {
  if (state.scanning === !!on) return [];
  state.scanning = !!on;
  return on && onTheLine(state) ? [UPDATE, LINES.scanning] : [];
}

// No camera for someone who should be getting out of a fire or staying hidden from a person.
export function mayPhotograph(state) {
  const { status, facts } = state;
  if (!['preparing', 'ringing', 'active', 'approved'].includes(status)) return false;
  if (facts.emergency_type === 'fire') return facts.trapped === 'yes';
  return !staysSilent(state);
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
export function addPhoto(state, { id, x, y, marks, region, sees, match }) {
  if (!mayPhotograph(state)) throw new Refused('no photo now');
  const flagged = x !== undefined || y !== undefined; // nobody has to show a place
  if (flagged && ![x, y].every((n) => n >= 0 && n <= 1)) throw new Refused('bad flag');
  state.photo = { id, ...(flagged && { x, y }), marks: cleanMarks(marks) };
  // The outline is only a visual aid. Ignore malformed bounds without losing the original photo.
  if (region && flagged) {
    const { x: left, y: top, w, h, box, side, manual } = region;
    if (
      [left, top, w, h].every(Number.isFinite) &&
      left >= 0 &&
      top >= 0 &&
      w > 0 &&
      h > 0 &&
      left + w <= 1 &&
      top + h <= 1 &&
      x >= left &&
      x <= left + w &&
      y >= top &&
      y <= top + h
    ) {
      state.photo.region = {
        x: left,
        y: top,
        w,
        h,
        box: box === true,
        side: side === -1 ? -1 : 1,
        manual: manual === true,
      };
    }
  }
  // What two models both see in the marked box. Only a guess, and it is always told as one (PHOTO_SHOWS).
  if (state.photo.region?.box && MARK_KINDS.includes(sees)) {
    state.photo.sees = sees;
    // How sure the second model is, in percent, for the operator's screen. It is not how often it is right.
    if (Number.isInteger(match) && match > 0 && match < 100) state.photo.match = match;
  }
  return photoNews(state);
}

// What to tell the operator about the photo, now that they are on the line.
export const photoNews = (state) => (onTheLine(state) ? [UPDATE, ...photoLines(state)] : []);

// The photo came without a place, because it was sent before the AI had answered. Its most serious box is marked on the
// photo that is there now, as the camera's own guess: a place that somebody showed is never moved.
const ROOM = 0.02; // around the box
export function markPhoto(state, id, found) {
  const { photo } = state;
  const marks = cleanMarks(found);
  if (photo?.id !== id || photo.x !== undefined || !marks.length) return false;
  const { x, y, w, h } = marks[0];
  const [left, top] = [Math.max(0, x - ROOM), Math.max(0, y - ROOM)];
  Object.assign(photo, { x: x + w / 2, y: y + h / 2, marks });
  photo.region = {
    x: left,
    y: top,
    w: Math.min(1, x + w + ROOM) - left,
    h: Math.min(1, y + h + ROOM) - top,
    box: true,
    side: photo.x < 0.5 ? 1 : -1,
    manual: false,
  };
  return true;
}

// The photo in words: where to look and what it seems to show, or only that it is there.
function photoLines({ photo }) {
  if (!photo) return [];
  if (photo.x === undefined) return [LINES.photoPlain];
  // The camera put the flag there, not the person: never told as "help is needed here".
  if (!photo.sees) return photo.region && !photo.region.manual ? [LINES.photoAuto, LINES.photoGuess] : [LINES.photo];
  const middle = photo.region.x + photo.region.w / 2;
  const side = middle < 0.38 ? 'left' : middle > 0.62 ? 'right' : 'middle';
  return [LINES.photoHere, PHOTO_PLACE[side], PHOTO_SHOWS[photo.sees], LINES.photoGuess];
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
  const { lat, lng } = state.location;
  state.help = { from: route[0], route, to: { lat, lng }, startedAt: now, duration: 90000 };
}
// The caller is no longer where help is going. Confirming the same spot changes nothing.
export const helpIsOff = ({ help, location }) => !!help && metres(help.to, location) > MOVED_METRES;

// The facts the AI may choose from, by slot name.
export const confirmed = (state) =>
  Object.entries({ ...state.facts, location: null }).map(([slot, value]) => `${slot}: ${sentence(state, slot, value)}`);

// The sentence for a fact, or for the location, which is always answerable.
export const sentence = (state, slot, value = state.facts[slot]) =>
  slot === 'location'
    ? locationLine(state)
    : slot === 'emergency_type' && kindUnknown(state)
      ? LINES.kindUnknown
      : factLine(slot, value);
export const known = (state, slot) => slot === 'location' || Object.hasOwn(state.facts, slot);

// What the user's phone tells them to do: pictograms (names from public/shared/icons.js) and a short line.
// Written by code, so it can't promise help or give new advice.
// waiting: the operator is still on someone else's call.
export function screenLine(state, waiting = false) {
  const line = (icons, text) => ({ icons, text });
  if (stayScreen(state)) return line(['tap'], 'کیا آپ ہمارے ساتھ ہیں؟ اسکرین کو چھوئیں');
  if (state.status === 'approved') return line(['ambulance'], 'مدد منظور ہو گئی ہے، حوصلہ رکھیں');
  // Not the end: the call is still open, and anything new they tap is told to the operator.
  if (state.status === 'rejected')
    return line(['cross', 'tap'], 'ابھی مدد منظور نہیں ہوئی۔ کوئی نئی بات ہو تو نیچے دبائیں');
  if (state.pending) return line(['tap'], 'تصویر چنیں');
  if (state.facts.emergency_type === 'fire' && state.facts.trapped !== 'yes')
    return line(['escape'], 'جھک کر باہر نکلیں');
  if (state.status === 'ringing' && waiting)
    return line(['call'], 'آپریٹر ابھی دوسری کال پر ہیں۔ آپ کی کال انتظار میں ہے');
  if (state.status === 'ringing') return line(['call'], 'ہم آپ کے لیے کال کر رہے ہیں');
  return line(['call'], 'ہم آپ کے ساتھ ہیں، بات ہو رہی ہے');
}
