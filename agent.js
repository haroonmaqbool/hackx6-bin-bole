// The agent's brain, with no AI in it. Everything the agent can ever say is a
// fixed Urdu sentence in this file, filled only from facts the user tapped.
// The LLM only picks a slot name (see speech.js), so it cannot invent a fact.

export const EMERGENCIES = ['fire', 'medical', 'accident', 'violence'];

// What the user can be asked with pictures, and the answers they can tap.
export const QUESTIONS = {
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
  noLocation: 'ان کا مقام ابھی معلوم نہیں ہے۔',
  ai: 'جی، میں ایک اے آئی ہوں۔ میں صرف وہی بتاتا ہوں جس کی اس شخص نے تصویروں سے تصدیق کی ہے۔',
  wait: 'ایک لمحہ، میں ان سے تصویر کے ذریعے پوچھ رہا ہوں۔',
  noAnswer: 'وہ اس سوال کا جواب نہیں دے سکے۔',
  other: 'معذرت، یہ سوال میں ان سے نہیں پوچھ سکتا۔ میں منزل، لوگوں کی تعداد، زخمی، پھنسے ہونے اور سانس کے بارے میں پوچھ سکتا ہوں۔',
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
  breathing: { yes: 'وہ ٹھیک سے سانس لے رہے ہیں۔', no: 'انہیں سانس لینے میں مشکل ہو رہی ہے۔' },
};

// The gate: a fact sentence exists only for a slot and value from the lists above.
function factLine(slot, value) {
  const line = FACT[slot]?.[value];
  if (!line) throw new Error(`no sentence for ${slot}=${value}`);
  return line;
}

const isUrgent = (slot, value) => slot === 'breathing' && value === 'no';

export const newState = () => ({ status: 'idle', facts: {}, location: null, pending: null, log: [] });

// What the agent says when the operator picks up.
export function intro(state) {
  const { emergency_type, ...rest } = state.facts;
  return [
    LINES.intro,
    factLine('emergency_type', emergency_type),
    state.location ? LINES.location : LINES.noLocation,
    ...Object.entries(rest).map(([slot, value]) => factLine(slot, value)),
  ];
}

// The operator asked about `slot`: answer from confirmed facts, or ask the user.
export function answer(state, slot) {
  if (slot === 'are_you_ai') return { say: [LINES.ai] };
  if (slot === 'location') return { say: [state.location ? LINES.location : LINES.noLocation] };
  if (Object.hasOwn(state.facts, slot)) return { say: [factLine(slot, state.facts[slot])] };
  if (Object.hasOwn(QUESTIONS, slot)) {
    state.pending = slot; // ponytail: one open question at a time; a new one replaces it
    return { say: [LINES.wait], ask: slot };
  }
  return { say: [LINES.other] };
}

// The user tapped a picture. Returns what to say and whether it interrupts.
export function tap(state, slot, value) {
  const allowed = slot === 'emergency_type' ? EMERGENCIES : QUESTIONS[slot];
  if (!allowed?.includes(value)) throw new Error(`bad tap ${slot}=${value}`);
  const changed = state.facts[slot] !== value;
  const wasAsked = state.pending === slot;
  state.facts[slot] = value;
  if (wasAsked) state.pending = null;
  const urgent = isUrgent(slot, value);
  // Before the operator picks up, facts wait for intro().
  if (!['active', 'approved'].includes(state.status) || (!changed && !wasAsked)) return { say: [], urgent: false };
  const line = factLine(slot, value);
  return { say: wasAsked ? [line] : [urgent ? URGENT : UPDATE, line], urgent };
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
  slot === 'location' ? (state.location ? LINES.location : LINES.noLocation) : factLine(slot, value);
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
  کیا کتنے کتنی کون کونسی کس سی سا یا کوئی وہاں منزل فلور لوگ افراد زخمی پھنسے پھنسا ہوئے ہوا باہر نکل سانس لے رہے ٹھیک لینے مشکل موجود`);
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
  const wanted = event.intro ? ['emergency_type', 'location', ...Object.keys(state.facts)]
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

// The big line on the user's phone. Written by code, so it can't promise help or give new advice.
export function screenLine(state) {
  if (state.status === 'approved') return '🚑 ➡️ 🚩 مدد منظور ہو گئی ہے';
  if (state.status === 'rejected') return '❌ درخواست منظور نہیں ہوئی';
  if (state.pending) return '❓ 👆 تصویر چنیں';
  if (state.facts.emergency_type === 'fire' && state.facts.trapped !== 'yes') return '🔥 ⬇️ 🏃 🚪 جھک کر باہر نکلیں';
  return '📞 ⏳ بات ہو رہی ہے';
}
