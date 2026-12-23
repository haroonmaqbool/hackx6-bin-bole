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
};

// Every kind of operator question the AI may sort a question into. Anything unexpected counts as 'other'.
export const SLOTS = ['emergency_type', ...Object.keys(QUESTIONS), 'location', 'are_you_ai', 'other'];
export const toSlot = (name) => (SLOTS.includes(name) ? name : 'other');

export const LINES = {
  intro: 'السلام علیکم۔ میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا۔',
  location: 'ان کا مقام نقشے پر بھیج دیا گیا ہے۔',
  locationGps: 'ان کے فون کا مقام نقشے پر بھیج دیا گیا ہے۔ انہوں نے ابھی اس کی تصدیق نہیں کی۔',
  locationMoved: 'انہوں نے نقشے پر اپنا مقام درست کیا ہے۔ براہ کرم نیا مقام دیکھیں۔',
  noLocation: 'ان کا مقام ابھی معلوم نہیں ہے۔',
  ai: 'جی، میں ایک اے آئی ہوں۔ میں صرف وہی بتاتا ہوں جس کی اس شخص نے تصویروں سے تصدیق کی ہے۔',
  wait: 'ایک لمحہ، میں ان سے تصویر کے ذریعے پوچھ رہا ہوں۔',
  noAnswer: 'وہ اس سوال کا جواب نہیں دے سکے۔',
  other:
    'معذرت، یہ سوال میں ان سے نہیں پوچھ سکتا۔ میں منزل، لوگوں کی تعداد، ہوش، سانس، خون بہنے، زخمی اور پھنسے ہونے کے بارے میں پوچھ سکتا ہوں۔',
  repeat: 'معذرت، سمجھ نہیں آیا۔ براہ کرم دوبارہ بتائیں۔',
};
// Spoken as their own clip before a new fact, so each fact needs only one recording.
export const UPDATE = 'نئی اطلاع۔';
export const URGENT = 'ضروری اطلاع۔';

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
};

// A fact sentence exists only for a slot and value from the lists above.
export function factLine(slot, value) {
  const line = FACT[slot]?.[value];
  if (!line) throw new Error(`no sentence for ${slot}=${value}`);
  return line;
}

// Signs that can kill in minutes: they interrupt, and come first in the opening.
const LIFE_THREAT = { breathing: 'no', conscious: 'no', bleeding: 'yes' };
export const isUrgent = (slot, value) => LIFE_THREAT[slot] === value;
