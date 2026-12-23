// The agent's brain, with no AI in it. Everything the agent can ever say is a
// fixed Urdu sentence in this file, filled only from facts the user tapped.
// The LLM only picks a slot name (see speech.js), so it cannot invent a fact.

export const EMERGENCIES = ['fire', 'medical', 'accident', 'violence'];

// What the user can be asked with pictures, and the answers they can tap.
export const QUESTIONS = {
  patient: ['me', 'other'], // who needs help
  conscious: ['yes', 'no'],
  bleeding: ['yes', 'no'], // heavily
  floor: ['0', '1', '2', '3', '4', '5', '6'],
  people_count: ['1', '2', '3', '4'],
  injured: ['yes', 'no'],
  trapped: ['yes', 'no'],
  breathing: ['yes', 'no'],
};

// Every kind of operator question the classifier may return.
export const SLOTS = ['emergency_type', ...Object.keys(QUESTIONS), 'location', 'are_you_ai', 'other'];

export const LINES = {
  intro: 'السلام علیکم۔ میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا۔',
  location: 'ان کا مقام نقشے پر بھیج دیا گیا ہے۔',
  locationGps: 'ان کے فون کا مقام نقشے پر بھیج دیا گیا ہے۔ انہوں نے ابھی اس کی تصدیق نہیں کی۔',
  locationMoved: 'انہوں نے نقشے پر اپنا مقام درست کیا ہے۔ براہ کرم نیا مقام دیکھیں۔',
  noLocation: 'ان کا مقام ابھی معلوم نہیں ہے۔',
  ai: 'جی، میں ایک اے آئی ہوں۔ میں صرف وہی بتاتا ہوں جس کی اس شخص نے تصویروں سے تصدیق کی ہے۔',
  wait: 'ایک لمحہ، میں ان سے تصویر کے ذریعے پوچھ رہا ہوں۔',
  noAnswer: 'وہ اس سوال کا جواب نہیں دے سکے۔',
  other: 'معذرت، یہ سوال میں ان سے نہیں پوچھ سکتا۔ میں منزل، لوگوں کی تعداد، ہوش، سانس، خون بہنے، زخمی اور پھنسے ہونے کے بارے میں پوچھ سکتا ہوں۔',
  repeat: 'معذرت، سمجھ نہیں آیا۔ براہ کرم دوبارہ بتائیں۔',
};
// Spoken as their own clip before a new fact, so each fact needs only one recording.
const UPDATE = 'نئی اطلاع۔';
const URGENT = 'ضروری اطلاع۔';

const FACT = {
  emergency_type: {
    fire: 'یہاں آگ لگی ہے۔',
    medical: 'یہاں طبی ایمرجنسی ہے۔',
    accident: 'یہاں حادثہ ہوا ہے۔',
    violence: 'انہیں کسی سے خطرہ ہے۔',
  },
  floor: {
    0: 'وہ گراؤنڈ فلور پر ہیں۔',
    1: 'وہ پہلی منزل پر ہیں۔',
    2: 'وہ دوسری منزل پر ہیں۔',
    3: 'وہ تیسری منزل پر ہیں۔',
    4: 'وہ چوتھی منزل پر ہیں۔',
    5: 'وہ پانچویں منزل پر ہیں۔',
    6: 'وہ چھٹی یا اس سے اوپر کی منزل پر ہیں۔',
  },
  people_count: {
    1: 'وہاں صرف ایک شخص ہے۔',
    2: 'وہاں دو لوگ ہیں۔',
    3: 'وہاں تین لوگ ہیں۔',
    4: 'وہاں چار یا اس سے زیادہ لوگ ہیں۔',
  },
  injured: { yes: 'کوئی زخمی ہے۔', no: 'کوئی زخمی نہیں ہے۔' },
  trapped: { yes: 'وہ پھنسے ہوئے ہیں اور باہر نہیں نکل سکتے۔', no: 'وہ پھنسے ہوئے نہیں ہیں۔' },
  breathing: { yes: 'وہ ٹھیک سے سانس لے رہے ہیں۔', no: 'انہیں ٹھیک سے سانس نہیں آ رہی۔' }, // covers both hard breathing and none, as dispatchers ask it
  patient: { me: 'مدد اسی شخص کو چاہیے جو یہ تصویریں دبا رہا ہے۔', other: 'مدد کسی اور شخص کو چاہیے۔' },
  conscious: { yes: 'متاثرہ شخص ہوش میں ہے۔', no: 'متاثرہ شخص بے ہوش ہے۔' },
  bleeding: { yes: 'خون بہت زیادہ بہہ رہا ہے۔', no: 'خون زیادہ نہیں بہہ رہا۔' },
};

// The gate: a fact sentence exists only for a slot and value from the lists above.
function factLine(slot, value) {
  const line = FACT[slot]?.[value];
  if (!line) throw new Error(`no sentence for ${slot}=${value}`);
  return line;
}

// Signs that can kill in minutes: they interrupt, and come first in the opening.
const LIFE_THREAT = { breathing: 'no', conscious: 'no', bleeding: 'yes' };
const isUrgent = (slot, value) => LIFE_THREAT[slot] === value;

// What a dispatcher asks first, so the app asks it while the phone is still ringing.
// Nothing for fire or violence: getting out or staying hidden comes before answering pictures.
const FIRST_QUESTIONS = {
  medical: ['patient', 'conscious', 'breathing', 'bleeding'],
  accident: ['people_count', 'conscious', 'bleeding', 'trapped'],
};

export const newState = () => ({ status: 'idle', facts: {}, location: null, help: null, pending: null, asks: [], skipped: [], log: [] });

// pending: the picture question on the user's screen. asks: what the operator is waiting to hear.
// The one on screen stays until it is answered or skipped, so it never changes under a finger.
export function nextQuestion(state) {
  const open = (slot) => !Object.hasOwn(state.facts, slot);
  state.asks = state.asks.filter(open);
  if (state.pending && open(state.pending)) return;
  state.pending = state.asks[0]
    ?? (FIRST_QUESTIONS[state.facts.emergency_type] ?? []).find((slot) => open(slot) && !state.skipped.includes(slot)) ?? null;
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
const byUrgency = (state) => Object.keys(state.facts).sort((a, b) => isUrgent(b, state.facts[b]) - isUrgent(a, state.facts[a]));

const locationLine = ({ location }) => (!location ? LINES.noLocation : location.confirmed ? LINES.location : LINES.locationGps);

// What the agent says when the operator picks up.
export function intro(state) {
  return [
    LINES.intro,
    factLine('emergency_type', state.facts.emergency_type),
    locationLine(state),
    ...byUrgency(state).filter((slot) => slot !== 'emergency_type').map((slot) => factLine(slot, state.facts[slot])),
  ];
}

// The operator asked about `slot`: answer from confirmed facts, or ask the user.
export function answer(state, slot) {
  if (slot === 'are_you_ai') return { say: [LINES.ai] };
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
  // Before the operator picks up, facts wait for intro().
  if (!['active', 'approved'].includes(state.status) || (!changed && !wasAsked)) return { say: [], urgent: false };
  const line = factLine(slot, value);
  return { say: wasAsked ? [line] : [urgent ? URGENT : UPDATE, line], urgent };
}

const metres = (a, b) => {
  const rad = Math.PI / 180;
  return 6371000 * Math.hypot((a.lat - b.lat) * rad, (a.lng - b.lng) * rad * Math.cos(a.lat * rad));
};

// Where the user is: from GPS (unconfirmed) or a pin they confirmed. Returns what to tell the operator.
// GPS never moves a pin the user confirmed.
export function setLocation(state, { lat, lng, accuracy, confirmed }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('bad location');
  const old = state.location;
  if (old?.confirmed && !confirmed) return [];
  state.location = { lat, lng, accuracy: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : null, confirmed: confirmed === true };
  if (!['active', 'approved'].includes(state.status)) return [];
  if (!old) return [UPDATE, locationLine(state)];
  if (!confirmed) return []; // a sharper GPS fix: the map shows it, no need to interrupt
  if (metres(old, state.location) > 25) return [UPDATE, LINES.locationMoved];
  return old.confirmed ? [] : [UPDATE, LINES.location];
}

// Demo only: a pretend ambulance sets off from about 2 km away once a human approved.
export function sendHelp(state, now) {
  if (state.status !== 'approved' || !state.location || state.help) return;
  const { lat, lng } = state.location;
  state.help = { from: { lat: lat + 0.014, lng: lng - 0.014 }, startedAt: now, duration: 60000 };
}

// Every sentence the agent can ever say, so the voices can be made in advance.
export function allLines() {
  return [...Object.values(LINES), UPDATE, URGENT, ...Object.values(FACT).flatMap(Object.values)];
}

// --- Live mode -------------------------------------------------------------
// The AI never writes a fact. It names the facts to say and code speaks the sentences above;
// the AI's own words ("talk") are small talk, built only from the word lists below.
// Any word not listed blocks the talk, so something nobody thought of is blocked too.

// The facts the AI may choose from, by slot name.
export const confirmed = (state) =>
  Object.entries({ ...state.facts, location: null }).map(([slot, value]) => `${slot}: ${sentence(state, slot, value)}`);

const sentence = (state, slot, value = state.facts[slot]) =>
  slot === 'location' ? locationLine(state) : factLine(slot, value);
const known = (state, slot) => slot === 'location' || Object.hasOwn(state.facts, slot);

const list = (s) => new Set(s.trim().split(/\s+/));
// Left out on purpose: ہاں، بالکل، درست (agreeing with a leading question), ٹھیک، صرف، numbers, آ/آئی (help is coming).
const SMALL_TALK = list(`
  السلام اسلام علیکم وعلیکم سلام جی معذرت معاف معافی شکریہ براہ کرم مہربانی پلیز جناب صاحب سر میڈم افسوس AI
  میں مجھے میرے ہم ان انہیں انھیں وہ اس اسے یہ یہی وہی آپ آپ کو کے کا کی سے پر نے تک اور کہ لیے ساتھ ذریعے طرف جو جس جیسے ہی بھی تو پھر
  ایک ایسے شخص فرد لمحہ لمحے منٹ سیکنڈ ابھی اب ذرا تھوڑا انتظار فوراً فورا جلد دوبارہ بار
  پوچھ پوچھتا پوچھتی پوچھنے پوچھ کر رہا رہی رہے ہوں ہے ہیں ہو گا گی گے کر کرتا کرتی کریں کیجیے کیجئے کرنے لیتا لیتی دیتا دیتی لیں دیں رکیں رہیں
  بتا بتاتا بتاتی بتائیں بتاؤں بتانے جواب سوال بات بول بولنے سن سنائی سمجھ سمجھا سکا سکی سکتا سکتی سکتے معلوم پتا پتہ علم نہیں جیسے
  تصویر تصویروں تصویری فون لائن رابطے کال بارے تصدیق اطلاع معلومات ملتے ملتا ملے ملی ہی آواز صاف`);
// Allowed only in a clause that asks: "I'm asking them whether…".
const ASKABLE = list(`
  کیا کتنے کتنی کون کونسی کس سی سا یا کوئی وہاں منزل فلور لوگ افراد زخمی پھنسے پھنسا ہوئے ہوا باہر نکل ہوش بے خون بہہ زیادہ بہت مدد چاہیے مریض متاثرہ سانس لے رہے ٹھیک لینے مشکل موجود`);
const QUESTION = /(^| )(کیا|کتنے|کتنی|کون|کونسی|کس)( |$)/;
// "Not" is only for what the agent can't know, hear or say.
const CANNOT = /(^| )(معلوم|علم|پتا|پتہ|سمجھ|سمجھا|سن|سنائی|بول|بتا|جواب)( |$)/;
// "One" may only count moments and the caller being spoken for, never the people there.
const COUNTS_PEOPLE = /(^| )ایک (?!(لمحہ|لمحے|منٹ|سیکنڈ|بار|سوال|AI|ایسے)( |$)|شخص کی طرف)/;

const clean = (s) => s.normalize('NFC')
  .replace(/[\u200b-\u200f\u0610-\u061a\u0640\u064c-\u0652\u0670]/g, '')
  .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/ه/g, 'ہ')
  .replace(/اے[ .-]?آئی/g, 'AI');

// What the operator is told when a picture question goes out, so they know exactly what is being
// asked. The key is the word the AI's own version must contain to be used instead.
const ASKING = {
  patient: ['مدد', 'مدد کس کو چاہیے'],
  conscious: ['ہوش', 'کیا متاثرہ شخص ہوش میں ہے'],
  bleeding: ['خون', 'کیا خون زیادہ بہہ رہا ہے'],
  floor: ['منزل', 'وہ کس منزل پر ہیں'],
  people_count: ['لوگ', 'وہاں کتنے لوگ ہیں'],
  injured: ['زخمی', 'کیا کوئی زخمی ہے'],
  trapped: ['پھنس', 'کیا وہ پھنسے ہوئے ہیں'],
  breathing: ['سانس', 'کیا وہ ٹھیک سے سانس لے رہے ہیں'],
};

// Why the AI's own words can't be spoken, or null if they are only small talk.
export function checkTalk(talk) {
  const sentences = clean(talk).split(/[۔؟!?.\n]+/).map((s) => s.trim()).filter(Boolean);
  let substance = false;
  for (const s of sentences) {
    const asks = s.includes('پوچھ');
    for (const clause of s.split(/[،,؛:]|(?<= )کہ(?= )/).map((c) => c.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
      const words = clause.split(' ');
      const question = asks && QUESTION.test(clause);
      const odd = words.find((w) => !SMALL_TALK.has(w) && !(question && ASKABLE.has(w)));
      if (odd) return `"${odd}" in: ${clause}`;
      if (words.includes('نہیں') && !(question ? / یا نہیں( |$)/ : CANNOT).test(clause)) return `denial: ${clause}`;
      if (COUNTS_PEOPLE.test(clause)) return `count: ${clause}`;
      if (words.some((w) => w !== 'جی')) substance = true;
    }
  }
  return sentences.length && !substance ? 'only a yes' : null; // a bare "جی" agrees with whatever was asked
}

// Build what is actually spoken from the AI's plan { talk, facts, ask, slot }.
// event: { intro } when the operator picks up, { slot } when the user just tapped that slot.
export function composeReply(state, plan, event = {}) {
  let talk = plan.talk?.trim() ?? '';
  const blocked = checkTalk(talk);
  if (blocked) talk = '';

  // What the operator asked about (or the user tapped) is said even if the AI left it out.
  const wanted = event.intro ? ['emergency_type', 'location', ...byUrgency(state)]
    : [event.slot ?? plan.slot, ...(plan.facts ?? [])];
  const facts = [...new Set(wanted)].filter((slot) => known(state, slot)).map((slot) => sentence(state, slot));

  const ask = event.intro ? null
    : [plan.ask, event.slot ? null : plan.slot].find((slot) => Object.hasOwn(QUESTIONS, slot ?? '') && !known(state, slot)) ?? null;

  const isAi = clean(talk).includes('AI');
  if (event.intro && !isAi) talk = LINES.intro;
  if (!event.intro && plan.slot === 'are_you_ai' && !isAi) talk = LINES.ai;
  if (ask && !(talk.includes('پوچھ') && talk.includes(ASKING[ask][0]))) talk = `ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ ${ASKING[ask][1]}۔`;
  if (!ask && !state.pending && talk.includes('پوچھ')) talk = ''; // nothing is being asked, so don't claim it
  if (!talk && !facts.length) talk = LINES.other;
  if (talk && !/[۔؟!?.]$/.test(talk)) talk += '۔';
  // The answer comes before "I'm asking them", except in a greeting.
  return { say: (ask ? [...facts, talk] : [talk, ...facts]).filter(Boolean).join(' '), ask, blocked };
}

// What the user's phone tells them to do: pictograms (names from public/icons.js) and a short line.
// Written by code, so it can't promise help or give new advice.
export function screenLine(state) {
  const line = (icons, text) => ({ icons, text });
  if (state.status === 'approved') return line(['ambulance'], 'مدد منظور ہو گئی ہے');
  if (state.status === 'rejected') return line(['cross'], 'درخواست منظور نہیں ہوئی');
  if (state.pending) return line(['tap'], 'تصویر چنیں');
  if (state.facts.emergency_type === 'fire' && state.facts.trapped !== 'yes') return line(['down', 'run', 'door'], 'جھک کر باہر نکلیں');
  return line(['call'], 'بات ہو رہی ہے');
}
