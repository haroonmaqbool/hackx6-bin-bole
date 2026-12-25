// Everything the agent may state about an emergency: the questions, the allowed answers, and one
// fixed Urdu sentence for each. The AI never writes a fact, so it cannot invent one.

// What was sent cannot be used. The server answers 400: the sender's mistake, not a failure of ours.
export class Refused extends Error {
  status = 400;
}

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
  // Short: an operator decides in the first seconds whether to stay on the line.
  intro: 'السلام علیکم، ایمرجنسی کال ہے۔ میں اے آئی ہوں، ایک ایسے شخص کی طرف سے بول رہا ہوں جو بول نہیں سکتا۔',
  plea: 'براہ کرم مدد بھیجیے۔ آپ پوچھیے، میں ان سے پوچھ کر بتاتا ہوں۔',
  location: 'ان کا مقام نقشے پر بھیج دیا گیا ہے۔',
  locationGps: 'ان کے فون کا مقام نقشے پر بھیج دیا گیا ہے۔ انہوں نے ابھی اس کی تصدیق نہیں کی۔',
  locationMoved: 'انہوں نے نقشے پر اپنا مقام درست کیا ہے۔ براہ کرم نیا مقام دیکھیں۔',
  doNotCall: 'براہ کرم ان کے فون پر کال نہ کریں۔ گھنٹی کی آواز سے خطرہ بڑھ سکتا ہے۔',
  // They changed the emergency from danger to something else. A slip, or someone else has the phone: the operator judges.
  wasDanger: 'پہلے انہوں نے بتایا تھا کہ انہیں کسی سے خطرہ ہے، پھر یہ جواب بدل دیا۔',
  noLocation: 'ان کا مقام ابھی معلوم نہیں ہے۔',
  // Who is speaking, which AI, its name: one answer for all of them.
  ai: 'میں ایک اے آئی ہوں، میرا نام بِن بولے ہے۔ جو شخص بول نہیں سکتا، میں اس کی طرف سے بات کرتا ہوں، اور صرف وہی بتاتا ہوں جو وہ اپنے فون پر خود چنتا ہے۔',
  // Asked again ("who is this?" then "human or machine?"): the long answer once is enough.
  aiAgain: 'میں اے آئی ہوں، اور انہی کی طرف سے بات کر رہا ہوں۔',
  wait: 'ایک لمحہ، میں ابھی ان سے پوچھتا ہوں۔',
  noAnswer: 'وہ ابھی اس سوال کا جواب نہیں دے سکے۔ براہ کرم ان کے ساتھ رہیے۔',
  other: 'معذرت، یہ میں تصویروں سے نہیں پوچھ سکتا۔ کوئی ایسا سوال پوچھیے جس کا جواب وہ تصویر چن کر دے سکیں۔',
  thanks: 'آپ کا بہت شکریہ۔ میں لائن پر ہوں۔', // the operator told us something
  onScreen: 'جی، آپ کی بات ان کے فون پر آ گئی ہے۔ وہ دیکھ لیں تو بتاتا ہوں۔', // an instruction for the user
  messageRead: 'انہوں نے آپ کا پیغام دیکھ لیا ہے۔',
  asked: 'ابھی ان سے پوچھتا ہوں۔ جواب آتے ہی بتاتا ہوں۔',
  photo: 'انہوں نے ایک تصویر بھیجی ہے، وہ آپ کی اسکرین پر ہے۔ جھنڈا مدد کی جگہ دکھا رہا ہے۔',
  photoHere: 'انہوں نے ایک تصویر بھی بھیجی ہے، وہ آپ کی اسکرین پر ہے۔', // then where to look, and what it looks like
  photoAuto: 'انہوں نے ایک تصویر بھیجی ہے، وہ آپ کی اسکرین پر ہے۔ کیمرے نے اس میں ایک جگہ پر نشان لگایا ہے۔',
  photoGuess: 'یہ کیمرے کا اندازہ ہے، تصدیق نہیں ہوئی۔',
  // The phone is disconnected, so nothing can be on its screen yet. The question waits (server.js).
  offline: 'ان کے فون سے رابطہ ابھی ٹوٹا ہوا ہے۔ رابطہ بحال ہوتے ہی آپ کی بات ان کے فون پر آ جائے گی۔',
  photoPlain: 'انہوں نے ایک تصویر بھیجی ہے، وہ آپ کی اسکرین پر ہے۔ انہوں نے اس میں کوئی خاص جگہ نہیں دکھائی۔',
  repeat: 'معذرت، آواز صاف نہیں آئی۔ دوبارہ کہیے۔',
  replaced: 'آپ کے پچھلے سوال کا جواب نہیں آیا۔', // a new question took the place of one still waiting
  // What the phone itself measured. Never what the AI thinks it means.
  quiet: 'وہ کچھ دیر سے جواب نہیں دے رہے۔',
  // Help is on the way and the phone's own "are you with us?" went unanswered too (stayOn in call.js).
  stillQuiet: 'وہ اب میرے پوچھنے پر بھی جواب نہیں دے رہے، اور فون کو چھو بھی نہیں رہے۔ براہ کرم جلدی کیجیے۔',
  touching: 'وہ فون پر واپس آ گئے ہیں۔',
  phoneLost: 'ان کے فون سے رابطہ ٹوٹ گیا ہے۔',
  phoneBack: 'ان کے فون سے رابطہ بحال ہو گیا ہے۔',
  alarm: 'ان کے فون کو الارم جیسی آواز سنائی دے رہی ہے۔ اس کی تصدیق نہیں ہوئی۔',
  // The phone felt a hard knock and then lay still (public/user/fall.js). Like the alarm: what it felt, not a fall.
  fall: 'ان کے فون نے زور سے گرنے جیسا جھٹکا محسوس کیا ہے۔ اس کی تصدیق نہیں ہوئی۔',
  // Nobody touched the phone after that, so it placed the call itself. "Thirty" is FALL_WAIT_MS in fall.js.
  fallAuto:
    'یہ کال ان کے فون نے خود کی ہے۔ فون نے زور سے گرنے جیسا جھٹکا محسوس کیا، اور تیس سیکنڈ تک کسی نے فون کو نہیں چھوا۔ اس کی تصدیق نہیں ہوئی۔',
  kindUnknown: 'انہوں نے ابھی نہیں بتایا کہ کیا ہوا ہے۔', // in a call the phone placed, until they tap what happened
  scanning: 'وہ اب آنکھ جھپک کر یا اسکرین کو ایک بار چھو کر جواب دے رہے ہیں۔ جواب میں زیادہ وقت لگ سکتا ہے۔',
};
// What the marked place in the photo looks like, when two models both see it. A guess, never a fact, so each
// sentence says "looks like", and LINES.photoGuess always follows. The models often take smoke for fire.
const FIRE_OR_SMOKE = 'وہاں آگ یا دھویں جیسی چیز نظر آ رہی ہے۔';
export const PHOTO_SHOWS = {
  person: 'وہاں کوئی شخص زمین پر پڑا ہوا لگتا ہے۔',
  blood: 'وہاں خون جیسی چیز نظر آ رہی ہے۔',
  fire: FIRE_OR_SMOKE,
  smoke: FIRE_OR_SMOKE,
  vehicle: 'وہاں کوئی گاڑی حادثے کا شکار لگتی ہے۔',
};
// Said first, so the operator is already looking there. Short: someone is waiting for help.
export const PHOTO_PLACE = {
  left: 'ان کی تصویر میں بائیں طرف دیکھیے۔',
  middle: 'ان کی تصویر کے درمیان میں دیکھیے۔',
  right: 'ان کی تصویر میں دائیں طرف دیکھیے۔',
};
// The answer to a question the AI drew pictures for. The operator hears which button was pressed,
// never the AI's reading of it.
const COUNTED = ['ایک', 'دو', 'تین', 'چار یا اس سے زیادہ'];
export const REPLIED = {
  yes: 'انہوں نے بتایا، جی ہاں۔',
  no: 'انہوں نے بتایا، جی نہیں۔',
  number: COUNTED.map((n) => `انہوں نے بتایا، ${n}۔`),
  choice: (label) => `انہوں نے بتایا، ${label}۔`,
};
// The button itself, in a word: for the call's log and the AI's memory.
export const PRESSED = { yes: 'ہاں', no: 'نہیں', number: COUNTED };
// A question that was on the phone in words, told with its answer when the operator has not just asked it:
// the AI's own question, or an answer the operator is asking about again. The question is quoted as it was
// shown, so the operator hears exactly what the person answered. The way a person tells it, and not in the same
// words twice in a row. replied: a line of REPLIED. before: how many answers were told already.
const I_ASKED = ['میں نے ان سے پوچھا،', 'میں نے یہ بھی پوچھا،'];
export const ANSWERED = (question, replied, before = 0) => `${I_ASKED[before % I_ASKED.length]} ${question} ${replied}`;

// What the agent says about itself and about the call, when the operator talks to it rather than asks about
// the emergency. The AI picks one by name and never writes them, so each is true of every call and is ready
// to play at once. None opens with "ji": after "they are lying to you" it would sound like a yes. 'summary' is the same choice for "tell me everything": code then says every confirmed fact.
export const SAY = {
  real: 'جی نہیں، یہ مذاق نہیں ہے۔ ایک شخص نے ابھی اپنے فون سے مدد مانگی ہے۔ براہ کرم ان کی مدد کیجیے۔',
  cannot_speak:
    'وہ بول نہیں سکتے، اسی لیے میں ان کی طرف سے بات کر رہا ہوں۔ آپ جو پوچھیں گے، میں ان کے فون پر دکھا کر ان کا جواب آپ کو بتاؤں گا۔',
  source: 'میں نے خود کچھ نہیں دیکھا۔ میں وہ جواب بتا رہا ہوں جو انہوں نے خود اپنے فون پر چنے ہیں۔',
  listening: 'میں سن رہا ہوں۔ آپ پوچھیے۔',
  holding: 'میں لائن پر ہی ہوں۔',
  grateful: 'آپ کا بہت شکریہ۔ براہ کرم جلدی کیجیے۔',
  unknown: 'معذرت، یہ مجھے معلوم نہیں۔',
  cannot_ask: LINES.other,
  unclear: LINES.repeat,
};
// The other answers to "are you sure?", picked by code (sourceReply in safety-gate.js). None opens with a yes or a no.
export const SOURCE = {
  tapped: 'یہ انہوں نے خود اپنے فون پر چنا ہے۔', // after the fact they ask about
  again: 'میں کوئی اندازہ نہیں لگا رہا۔ میں ان کے اپنے چنے ہوئے جواب بتا رہا ہوں۔', // asked a second time
  rest: 'باقی جواب انہوں نے خود اپنے فون پر چنے ہیں۔', // a second time, after what is a guess
};

// Spoken as their own clip before a new fact, so each fact needs only one recording.
export const UPDATE = 'ایک اور بات۔';
// Openers for a fact the person tapped on their own, taken in turn so the same one is not heard twice in a row.
export const NEWS = ['ابھی پتہ چلا ہے۔', 'انہوں نے ابھی بتایا ہے۔', UPDATE];
export const URGENT = 'براہ کرم فوراً سنیے۔';
// An answer the person changed after the operator heard it, in one line that is never split: two opposite facts,
// and they believe neither. What is true comes first, then what it replaces. now, was: sentences.
export const CORRECTION = 'پچھلی بات درست کر رہا ہوں۔';
const before = (was) => `پہلے بتایا تھا کہ ${was.map((line) => line.replace(/۔$/, '')).join('، ')}`;
export const CHANGED = {
  fixed: (now, was) => `${CORRECTION} ${now} ${before(was)}، وہ درست نہیں۔`,
  // They pressed a news button later in the call. Things may have got worse: nobody said that the old answer was wrong.
  news: (now, was) => `${now} ${before(was)}۔`,
  // From danger to something else: perhaps a slip, perhaps the person they are afraid of has the phone. So it is told as
  // changed, never as "that was not right": the operator judges.
  leftDanger: (now, was) => `انہوں نے اپنا جواب بدلا ہے۔ ${now} ${before(was)}۔`,
  unsure: (was) => `${CORRECTION} ${before(was)}۔ اب انہوں نے بتایا ہے کہ انہیں یہ معلوم نہیں۔`,
  // On a screen of words: now is the question with its new answer, was only the word on the old button.
  words: (now, was) => `${CORRECTION} ${now} پہلے انہوں نے ${was} بتایا تھا، وہ درست نہیں۔`,
};
export const AFTER_APPROVAL = 'مدد منظور ہونے کے بعد ایک بات بدل گئی ہے۔';
export const DONT_KNOW = 'معلوم نہیں'; // the button under every question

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
  age_group: 'متاثرہ شخص بچہ ہے، بالغ یا بزرگ',
  fire_kind: 'آگ کس چیز میں لگی ہے',
  medical_kind: 'طبی مسئلہ کیا ہے',
  accident_kind: 'حادثہ کس قسم کا ہے',
  danger_kind: 'خطرہ کس قسم کا ہے',
  attacker_near: 'کیا خطرے والا شخص ابھی قریب ہے',
  weapon: 'کیا اس شخص کے پاس ہتھیار ہے',
  safe_place: 'کیا وہ محفوظ جگہ پر ہیں',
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

// Someone who taps pictures is awake. So the person who needs help is not asked whether they are conscious: an
// operator who asks hears who is tapping, which is what was confirmed. Returns the slot that answers this one.
export const answeredBy = (facts, slot) =>
  slot === 'conscious' && !Object.hasOwn(facts, slot) && facts.patient === 'me' ? 'patient' : slot;
// ...and these two cannot both be true.
export const cannotBoth = ({ patient, conscious }) => patient === 'me' && conscious === 'no';
