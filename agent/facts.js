// Everything the agent may state about an emergency: the questions, the allowed answers, and one
// fixed Urdu sentence for each. The AI never writes a fact, so it cannot invent one.

import { SCENARIOS } from './scenarios.js';

const fromScenarios = (pick) => Object.fromEntries(Object.entries(SCENARIOS).map(([slot, q]) => [slot, pick(q)]));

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
  ...fromScenarios(({ answers }) => Object.keys(answers)),
};
// The eight above: always listed on the operator's desk, known or not.
export const BASIC = Object.keys(QUESTIONS).filter((slot) => !Object.hasOwn(SCENARIOS, slot));

// Every kind of operator question the AI may sort a question into. Anything unexpected counts as 'other'.
export const SLOTS = [
  'emergency_type',
  ...Object.keys(QUESTIONS),
  'location',
  'are_you_ai',
  'statement',
  'instruction',
  // Talk about the call itself, answered with a set line or from what is known (talkLine in call.js).
  'still_there',
  'any_answer',
  'repeat_that',
  'summary',
  'speak_to_them',
  'sure',
  'personal',
  'language',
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
    'معذرت، یہ سوال میں ان سے نہیں پوچھ سکتا۔ میں منزل، لوگوں کی تعداد، ہوش، سانس، خون بہنے، زخمی اور پھنسے ہونے کے بارے میں پوچھ سکتا ہوں۔',
  thanks: 'آپ کا بہت بہت شکریہ۔ ہم لائن پر آپ کے ساتھ ہیں۔', // the operator told us something
  onScreen: 'آپ کی بات ان کے فون پر لکھ دی گئی ہے۔ جیسے ہی وہ دیکھیں گے، میں آپ کو بتاؤں گا۔', // an instruction for the user
  messageRead: 'انہوں نے آپ کا پیغام دیکھ لیا ہے۔',
  asked: 'آپ کا سوال تصویروں کے ساتھ ان کے فون پر بھیج دیا گیا ہے۔ جیسے ہی وہ جواب دیں گے، میں آپ کو بتاؤں گا۔',
  photo: 'انہوں نے ایک تصویر بھیجی ہے، وہ آپ کی اسکرین پر ہے۔ جھنڈا مدد کی جگہ دکھا رہا ہے۔',
  repeat: 'معذرت، میں ٹھیک سے سن نہیں سکا۔ براہ کرم دوبارہ بتائیے۔',
  replaced: 'آپ کے پچھلے سوال کا جواب نہیں آیا۔', // a new question took the place of one still waiting
  here: 'جی، میں لائن پر ہوں۔',
  stillWaiting: 'ان کا جواب ابھی نہیں آیا۔ جیسے ہی وہ جواب دیں گے، میں آپ کو بتاؤں گا۔',
  speakToThem:
    'وہ خود بول یا سن نہیں سکتے، اس لیے فون پر بات نہیں کر سکتے۔ آپ مجھ سے پوچھیے، میں ان سے تصویروں میں پوچھوں گا۔',
  sure: 'میں نے جو بتایا ہے وہ انہوں نے خود تصویریں دبا کر بتایا ہے۔ اس سے زیادہ مجھے معلوم نہیں۔',
  personal: 'یہ معلومات میرے پاس نہیں ہیں، اور یہ تصویروں سے نہیں پوچھی جا سکتیں۔',
  language: 'معذرت، میں صرف اردو میں بات کر سکتا ہوں۔',
  earlier: 'انہوں نے پہلے یہ بتایا تھا۔', // before a fact that is being asked again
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
export const REPLIED = {
  yes: 'آپ کے اس سوال پر انہوں نے ہاں کا نشان دبایا ہے۔',
  no: 'آپ کے اس سوال پر انہوں نے نہیں کا نشان دبایا ہے۔',
  number: ['ایک', 'دو', 'تین', 'چار یا اس سے زیادہ'].map((n) => `آپ کے اس سوال پر انہوں نے ${n} کا نشان دبایا ہے۔`),
  choice: (label) => `آپ کے اس سوال پر انہوں نے یہ تصویر چنی ہے: ${label}۔`,
};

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
  ...fromScenarios(({ answers }) =>
    Object.fromEntries(Object.entries(answers).map(([value, [, , sentence]]) => [value, sentence])),
  ),
};

// What the operator is told when a picture question goes out, so they know exactly what is being asked.
export const ASKING = {
  patient: 'مدد کس کو چاہیے',
  conscious: 'کیا متاثرہ شخص ہوش میں ہے',
  bleeding: 'کیا خون زیادہ بہہ رہا ہے',
  floor: 'وہ کس منزل پر ہیں',
  people_count: 'وہاں کتنے لوگ ہیں',
  injured: 'کیا کوئی زخمی ہے',
  trapped: 'کیا وہ پھنسے ہوئے ہیں',
  breathing: 'کیا وہ ٹھیک سے سانس لے رہے ہیں',
  ...fromScenarios(({ ask }) => ask),
};

// A fact sentence exists only for a slot and value from the lists above.
export function factLine(slot, value) {
  const line = FACT[slot]?.[value];
  if (!line) throw new Error(`no sentence for ${slot}=${value}`);
  return line;
}

// Signs that can kill in minutes: they interrupt, and come first in the opening.
const LIFE_THREAT = {
  breathing: ['no'],
  conscious: ['no'],
  bleeding: ['yes'],
  ...fromScenarios(({ urgent }) => urgent),
};
export const isUrgent = (slot, value) => LIFE_THREAT[slot]?.includes(value) ?? false;

// Answers that can change within minutes: "is he still breathing?" asks again instead of repeating the old one.
export const canChange = (slot) =>
  ['conscious', 'breathing', 'bleeding', 'trapped'].includes(slot) || Boolean(SCENARIOS[slot]?.changes);
