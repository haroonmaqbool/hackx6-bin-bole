// Everything the agent may state about an emergency: the questions, the allowed answers, and one
// fixed Urdu sentence for each. The AI never writes a fact, so it cannot invent one.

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
  age_group: ['child', 'adult', 'elderly'], // of the person who needs help: never an exact age
  // What kind it is, so the right help is sent. One for each emergency.
  fire_kind: ['building', 'gas', 'electric', 'vehicle', 'smoke'],
  medical_kind: ['chest', 'collapse', 'seizure', 'birth', 'poison', 'burn'],
  accident_kind: ['road', 'fall', 'drowning', 'shock', 'collapse', 'machine'],
  danger_kind: ['harassment', 'robbery', 'home', 'attack', 'kidnap', 'breakin'],
  // Danger from a person: what the police ask before they go in.
  attacker_near: ['yes', 'no'],
  weapon: ['none', 'knife', 'gun', 'other'],
  safe_place: ['yes', 'no'],
};

// Questions that only make sense in one emergency. The rest fit any call.
const ONLY_IN = {
  fire_kind: 'fire',
  medical_kind: 'medical',
  accident_kind: 'accident',
  danger_kind: 'violence',
  attacker_near: 'violence',
  weapon: 'violence',
  safe_place: 'violence',
};
export const fits = (slot, kind) => Object.hasOwn(QUESTIONS, slot) && (!ONLY_IN[slot] || ONLY_IN[slot] === kind);

// Every kind of operator question the AI may sort a question into. Anything unexpected counts as 'other'.
export const SLOTS = [
  'emergency_type',
  ...Object.keys(QUESTIONS),
  'location',
  'are_you_ai',
  'statement',
  'instruction',
  'custom', // a question for the user that has no fixed pictures: the AI chooses pictures and answers
  'other',
];
export const toSlot = (name) => (SLOTS.includes(name) ? name : 'other');

// Warm in how it speaks, plain in what it states: kind words never describe the emergency or how the
// person feels, because nobody tapped that.
export const LINES = {
  intro: 'السلام علیکم۔ میں ایک اے آئی ہوں۔ میں ایک ایسے شخص کی آواز ہوں جو خود بول نہیں سکتا۔',
  plea: 'انہیں آپ کی مدد کی ضرورت ہے۔ آپ پوچھیے، میں ان کے ساتھ ہوں۔',
  location: 'ان کا مقام نقشے پر بھیج دیا گیا ہے۔',
  locationGps: 'ان کے فون کا مقام نقشے پر بھیج دیا گیا ہے۔ انہوں نے ابھی اس کی تصدیق نہیں کی۔',
  locationMoved: 'انہوں نے نقشے پر اپنا مقام درست کیا ہے۔ براہ کرم نیا مقام دیکھیں۔',
  doNotCall: 'براہ کرم ان کے فون پر کال نہ کریں۔ گھنٹی کی آواز سے خطرہ بڑھ سکتا ہے۔',
  noLocation: 'ان کا مقام ابھی معلوم نہیں ہے۔',
  ai: 'جی، میں ایک اے آئی ہوں۔ میں صرف وہی بتاتا ہوں جس کی اس شخص نے تصویروں سے تصدیق کی ہے۔',
  wait: 'ایک لمحہ ساتھ رہیے، میں ان سے تصویر کے ذریعے پوچھ رہا ہوں۔',
  noAnswer: 'وہ ابھی اس سوال کا جواب نہیں دے سکے۔ براہ کرم ان کے ساتھ رہیے۔',
  other:
    'معذرت، یہ سوال تصویروں کے ذریعے نہیں پوچھا جا سکتا۔ براہ کرم ایسا سوال پوچھیے جس کا جواب وہ تصویر چن کر دے سکیں۔',
  thanks: 'آپ کا بہت بہت شکریہ۔ ہم لائن پر آپ کے ساتھ ہیں۔', // the operator told us something
  onScreen: 'آپ کی بات ان کے فون پر لکھ دی گئی ہے۔ جیسے ہی وہ دیکھیں گے، میں آپ کو بتاؤں گا۔', // an instruction for the user
  messageRead: 'انہوں نے آپ کا پیغام دیکھ لیا ہے۔',
  asked: 'آپ کا سوال تصویروں کے ساتھ ان کے فون پر بھیج دیا گیا ہے۔ جیسے ہی وہ جواب دیں گے، میں آپ کو بتاؤں گا۔',
  photo: 'انہوں نے ایک تصویر بھیجی ہے، وہ آپ کی اسکرین پر ہے۔ جھنڈا مدد کی جگہ دکھا رہا ہے۔',
  repeat: 'معذرت، میں ٹھیک سے سن نہیں سکا۔ براہ کرم دوبارہ بتائیے۔',
  replaced: 'آپ کے پچھلے سوال کا جواب نہیں آیا۔', // a new question took the place of one still waiting
  // What the phone itself measured. Never what the AI thinks it means.
  quiet: 'انہوں نے پچھلے دو سوالوں کا جواب نہیں دیا اور فون کو نہیں چھوا۔',
  touching: 'انہوں نے ابھی فون کو چھوا ہے۔',
  phoneLost: 'ان کے فون سے رابطہ ٹوٹ گیا ہے۔',
  phoneBack: 'ان کے فون سے رابطہ بحال ہو گیا ہے۔',
  alarm: 'ان کے فون کو الارم جیسی آواز سنائی دے رہی ہے۔ اس کی تصدیق نہیں ہوئی۔',
  scanning: 'وہ اب آنکھ جھپک کر یا اسکرین کو ایک بار چھو کر جواب دے رہے ہیں۔ جواب میں زیادہ وقت لگ سکتا ہے۔',
};
// The answer to a question the AI drew pictures for. The operator hears which button was pressed,
// never the AI's reading of it.
const COUNTED = ['ایک', 'دو', 'تین', 'چار یا اس سے زیادہ'];
export const REPLIED = {
  yes: 'آپ کے اس سوال پر انہوں نے ہاں کا نشان دبایا ہے۔',
  no: 'آپ کے اس سوال پر انہوں نے نہیں کا نشان دبایا ہے۔',
  number: COUNTED.map((n) => `آپ کے اس سوال پر انہوں نے ${n} کا نشان دبایا ہے۔`),
  choice: (label) => `آپ کے اس سوال پر انہوں نے یہ تصویر چنی ہے: ${label}۔`,
};
// The button itself, in a word: for telling an answer together with its question (ANSWERED).
export const PRESSED = { yes: 'ہاں', no: 'نہیں', number: COUNTED };
// A question that was on the phone in words, told with its answer when the operator has not just asked it:
// the AI's own question, or an answer the operator is asking about again. The question is quoted as it was
// shown, so the operator hears exactly what the person answered.
export const ANSWERED = (question, answer) => `ان سے پوچھا گیا: ${question} ان کا جواب: ${answer}۔`;

// Spoken as their own clip before a new fact, so each fact needs only one recording.
export const UPDATE = 'ابھی پتا چلا ہے۔';
export const URGENT = 'براہ کرم فوراً سنیے۔';

export const FACT = {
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
  age_group: { child: 'متاثرہ شخص بچہ ہے۔', adult: 'متاثرہ شخص بالغ ہے۔', elderly: 'متاثرہ شخص بزرگ ہے۔' },
  fire_kind: {
    building: 'آگ گھر یا عمارت میں لگی ہے۔',
    gas: 'آگ گیس یا سلنڈر کی ہے۔',
    electric: 'آگ بجلی سے لگی ہے۔',
    vehicle: 'آگ گاڑی میں لگی ہے۔',
    smoke: 'انہیں صرف دھواں نظر آ رہا ہے۔',
  },
  medical_kind: {
    chest: 'سینے میں درد ہے۔',
    collapse: 'متاثرہ شخص اچانک گر گیا ہے۔',
    seizure: 'متاثرہ شخص کو دورہ پڑا ہے۔',
    birth: 'بچے کی پیدائش کا وقت ہے۔',
    poison: 'متاثرہ شخص نے کوئی زہریلی چیز کھا یا پی لی ہے۔',
    burn: 'متاثرہ شخص جل گیا ہے۔',
  },
  accident_kind: {
    road: 'سڑک پر گاڑی کا حادثہ ہوا ہے۔',
    fall: 'کوئی اونچائی سے گرا ہے۔',
    drowning: 'کوئی پانی میں ڈوبا ہے۔',
    shock: 'کسی کو بجلی کا کرنٹ لگا ہے۔',
    collapse: 'چھت یا عمارت گر گئی ہے۔',
    machine: 'مشین سے حادثہ ہوا ہے۔',
  },
  danger_kind: {
    harassment: 'کوئی انہیں ہراساں کر رہا ہے یا ان کا پیچھا کر رہا ہے۔',
    robbery: 'ڈکیتی یا چوری ہو رہی ہے۔',
    home: 'گھر کے اندر مار پیٹ ہو رہی ہے۔',
    attack: 'کسی نے ان پر حملہ کیا ہے۔',
    kidnap: 'اغوا کی کوشش ہو رہی ہے۔',
    breakin: 'کوئی زبردستی گھر میں گھس آیا ہے۔',
  },
  attacker_near: { yes: 'خطرے والا شخص ابھی ان کے قریب ہے۔', no: 'خطرے والا شخص ابھی ان کے قریب نہیں ہے۔' },
  weapon: {
    none: 'انہیں اس شخص کے پاس کوئی ہتھیار نظر نہیں آیا۔',
    knife: 'اس شخص کے پاس چاقو ہے۔',
    gun: 'اس شخص کے پاس بندوق ہے۔',
    other: 'اس شخص کے پاس کوئی اور ہتھیار ہے۔',
  },
  safe_place: { yes: 'وہ اس وقت محفوظ جگہ پر ہیں۔', no: 'وہ اس وقت محفوظ جگہ پر نہیں ہیں۔' },
};

// A fact sentence exists only for a slot and value from the lists above.
export function factLine(slot, value) {
  const line = FACT[slot]?.[value];
  if (!line) throw new Error(`no sentence for ${slot}=${value}`);
  return line;
}

// Signs that can kill in minutes: they interrupt, and come first in the opening.
const LIFE_THREAT = { breathing: 'no', conscious: 'no', bleeding: 'yes', attacker_near: 'yes' };
export const isUrgent = (slot, value) => LIFE_THREAT[slot] === value;
