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
// In live mode the AI writes its own Urdu. These are the facts it may use, word for word.
export function confirmed(state) {
  return [
    ...Object.entries(state.facts).map(([slot, value]) => factLine(slot, value)),
    state.location ? LINES.location : LINES.noLocation,
  ];
}

// The gate for AI-written replies: every sentence that touches a topic must match what the
// user tapped, or the reply is thrown away and a fixed sentence is spoken instead.
// ponytail: keyword check, not full Urdu parsing. It errs on blocking, never on letting through.
const TOPIC = { floor: ['منزل', 'فلور'], people_count: ['لوگ', 'افراد'], injured: ['زخمی'], trapped: ['پھنس'], breathing: ['سانس'] };
const NUMBER = {
  floor: ['گراؤنڈ', 'پہلی', 'دوسری', 'تیسری', 'چوتھی', 'پانچویں', 'چھٹی', 'ساتویں', 'آٹھویں', 'نویں', 'دسویں'],
  people_count: ['', 'ایک', 'دو', 'تین', 'چار', 'پانچ', 'چھ', 'سات', 'آٹھ', 'نو', 'دس'],
};
const KIND = { fire: ['آگ'], medical: ['طبی'], accident: ['حادث'], violence: ['تشدد', 'حملہ'] };
const ASKING = ['پوچھ', 'معلوم نہیں'];
const NEGATIVE = ['نہیں', 'مشکل'];

export function checkReply(state, say, ask) {
  if (!say?.trim()) return 'empty';
  if (/[0-9۰-۹٠-٩]/.test(say)) return 'digits'; // numbers must be words, so the check below sees them
  for (const s of say.split(/[۔؟!?.\n]+/)) {
    const words = s.split(/[\s،,]+/);
    for (const [kind, keys] of Object.entries(KIND)) {
      if (kind !== state.facts.emergency_type && keys.some((k) => s.includes(k))) return `wrong emergency: ${s}`;
    }
    for (const [slot, keys] of Object.entries(TOPIC)) {
      if (!keys.some((k) => s.includes(k))) continue;
      const value = state.facts[slot];
      if (value === undefined) {
        if (slot === ask || ASKING.some((a) => s.includes(a))) continue; // asking about it is fine
        return `unconfirmed ${slot}: ${s}`;
      }
      if (NUMBER[slot]) {
        if (words.some((w) => NUMBER[slot].includes(w) && w !== NUMBER[slot][value])) return `wrong ${slot}: ${s}`;
      } else if (slot !== 'trapped' && NEGATIVE.some((n) => s.includes(n)) !== (value === 'no')) {
        return `wrong ${slot}: ${s}`; // ponytail: trapped skipped, its true sentence itself says "نہیں نکل سکتے"
      }
    }
  }
  return null; // safe
}
