// The reflex before the AI: the questions operators ask are recognised by their words, with no request to
// anyone, so the picture reaches the phone at once. Anything else goes to the AI.
// A wrong match can only ask the user a standard picture question: it can never state a fact.
// ponytail: keyword lists, Roman Urdu, Urdu script and English. Add spellings as operators use them:
// the eight basic questions here, the rest beside each question in agent/scenarios.js.
import { SCENARIOS } from '../agent/index.js';

const WORDS = {
  floor: /manzil|floor|منزل|فلور/,
  people_count: /kitn[eay]+ (log|loug|afrad|banday|bande)|کتنے (لوگ|افراد|بندے)|how many (people|persons)/,
  injured: /zakhmi|زخمی|injured|\bhurt\b/,
  bleeding: /kho+n|khun|خون|bleed|blood/,
  conscious: /hosh|ہوش|conscious|awake/,
  trapped: /phans|phas[ae]|پھنس|trapped|stuck|(nikal|نکل) (nahi |نہیں )?(sak|سک)|get out/,
  breathing: /saa?ns|سانس|breath/,
  location: /kaha+n|kidhar|address|کہاں|کدھر|ایڈریس|پتہ کیا|where (are|is)|location/,
  emergency_type: /kya hu[aei]|kya masla|emergency|کیا ہو|کیا مسئلہ|ایمرجنسی|what happened/,
  patient:
    /(aap|ap) ko ya|kis ko (chot|madad|masla)|(mare+z|marij) (kaun|kon)|(kaun|kon) (hai )?mare+z|آپ کو یا|کس کو (چوٹ|مدد|مسئلہ)|مریض کون|who (needs|is hurt)/,
};
// Telling the person to do something ("unko bolo saans lete rahein") is for the AI to sort out.
const TELLING =
  /\b(bol[oe]|bolein|kah[oe]|kahein|keh d|bata ?d|batao|rakh|daba|kar[oe]|karein|band\b|niklein|nikl[oe])|^(please )?(tell|ask them to|press|keep|stay|get out|go|leave|put|lock|open|close)\b|بول|کہو|کہیں|بتا ?د|بتاؤ|رکھ|دبا|کریں|کرو|نکل/;
const ASKING =
  /\?|؟|\b(kya|kaun|kon|kitn|kahan|kidhar|kis|kaisa|hai|hain|he|ho|kitn\w*|is|are|was|do|does|did|can|has|have|any|koi|bata\w*|how|what|where|when|who|which)\b|کیا|کون|کتن|کہاں|کدھر|کس|کوئی|بتائ|ہے|ہیں/;

// The same words about something else: blood group, how tall the building is, where the wound or the attacker is.
// A fixed answer would mislead, so these go to the AI.
const HOW_MANY_FLOORS =
  /(kitn[eiay]+|کتنی|کتنے) (manzil|floor|منزل|فلور)[^\s?؟]*(?=[\s?؟]|$)(?!\s+(par|pe|pr|per|پر|پہ)([\s?؟]|$))/;
const SOMETHING_ELSE =
  /group|گروپ|zaroorat|ضرورت|bimari|بیماری|zakhm (kaha|kidhar)|زخم (کہاں|کدھر)|dard|درد|cho[ot]+ |چوٹ|hamla|حملہ|hospital|haspatal|ہسپتال|اسپتال/;

// One spelling for every way of writing it: Urdu letters that look alike, and Roman Urdu as people type it.
const urdu = (s) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u200b-\u200f\u0610-\u061a\u0640\u064c-\u0652\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[هۃة]/g, 'ہ')
    .replace(/(koi|kisi) aur\b/g, (_, w) => (w === 'koi' ? 'koi dusra' : 'kisi dusre')) // not the "aur" that joins two questions
    .replace(/کوئی اور(?= |$)/g, 'کوئی دوسرا')
    .replace(/کسی اور(?= |$)/g, 'کسی دوسرے')
    .replace(/hit and run/g, 'hit-and-run')
    .replace(/\s+/g, ' ')
    .trim();
// ee -> i, oo -> u, other doubled letters -> one, w -> v: "darwaaza" and "darwaza" become "darvaza".
const plain = (s) =>
  s
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/w/g, 'v')
    .replace(/\bmein\b/g, 'me')
    .replace(/\b(kaha|yaha|vaha)n\b/g, '$1');

// "Tell me", "ask them": talk to the agent around the real question.
const ASIDE =
  /\b(mujhe |ye |yeh |zara |acha )*(batao|btao|bata(in|ein|ye|yen|iye|iyen|yein)|bata dein|bata do)\b( (ke|k|ki)\b)?|\b(un|in|us|is)( ?se|hein|he) (po+ch|puch)\w*( kar| ke)?( bata\w*)?( (ke|k|ki)\b)?|\b(ask|tell me)( (them|him|her))?( if| whether)?\b|(مجھے |یہ |ذرا |اچھا )*(بتائیں|بتائیے|بتاؤ|بتا دیں)( کہ(?= ))?|(ان|اس) سے (پوچھیں|پوچھیے|پوچھو|پوچھ کر)( بتا\S*)?( کہ(?= ))?/g;
const FOR_THEM =
  /\b(un|in|us|is) ?(ko|se) (bol|bata|kah|keh|sama?jha|dikha)|\b(un|in|us|is) ?ko (?!ya\b)[a-z ]*(dein|do|den)$|\b(un|in)he(i)?n? bata|(ان|اس) (کو|سے) (بتا|کہ|بول)|انہیں (بتا|کہ|بول)|\bask (them|him|her) to\b|\btell (them|him|her)\b/;

// Words that ask nothing: "hello", "ok", "thank you".
const FILLER =
  /^((hello |rescue |emergency )*(1122|15)|hello|helo|ha?lo|hi|ji|jee|ok|okay|acha|achha|theek hai|thik hai|theek|please|plz|shukriya|which is it|(jaldi )?(batao|batayein|bataiye)|jaldi|sir|madam|(جلدی )?(بتائیں|بتائیے|بتاؤ)|جلدی|thanks?|thank you|assalam\S*( \S+)?|salam|ہیلو|جی|جی ہاں|اچھا|ٹھیک ہے|ٹھیک|اوکے|شکریہ|السلام علیکم|وعلیکم السلام|پلیز)$/;
const HELLO = /^(hello|helo|ha?lo|hi|ہیلو)$/;

// Talk about the call itself. Checked before the questions: "un se baat karwao" is not an instruction.
// prettier-ignore
const TALK = {
  repeat_that: /\b(dobara|dubara|phir ?se)\b|\brepeat\b|say (that|it) again|دوبارہ|پھر سے/,
  speak_to_them: /(un|us|in|is) ?(se|ki) (meri )?(ba+t|bat) kar[wv]?a|phone (un|us) ?ko|khud (ba+t|bat)|(ان|اس) (سے|کی) (میری )?بات کر(و)?ا|فون (ان|اس) کو|خود بات|(let me|can i) (talk|speak) to/,
  still_there: /line (par|pe) (ho|hain|hai)|(sun|sunai) (rah|de|a )|a+[wv]a+z a+ rah|(are you|still) there|can you hear|لائن پر (ہو|ہیں|ہے)|سن رہ|سنائی دے|آواز آ رہ/,
  any_answer: /ja[wv]a+b (a|di|mil|de)|kya (kaha|bola|jawab)|(any|did they|have they) (answer|reply|respond)|جواب (آ|دی|مل|دے)|کیا (کہا|بولا|جواب)/,
  summary: /khulasa|sab kuch|summar|ab tak (kya|kia)|po+ri (baat|tafsil)|tafseel|خلاصہ|سب کچھ|اب تک کیا|پوری (بات|تفصیل)|تفصیل/,
  sure: /maza+[qk]|prank|fake|jho+t|pak+[ai] (ba+t|hai)|yaqe+n|are you sure|مذاق|جھوٹ|پک[یا] (بات|ہے)|یقین/,
  are_you_ai: /\brobot|\bai\b|machine|insa+n|(aap|ap|tum) (kaun|kon)|(kaun|kon) (bol|ba+t)|who (are you|is this|is speaking)|روبوٹ|اے آئی|مشین|انسان|آپ کون|کون (بول|بات)/,
  language: /english|angre?zi|punjabi|pashto|sindhi|انگریزی|انگلش|پنجابی|پشتو|سندھی/,
  personal: /\bna+m\b|\bname\b|cnic|shana+khti|(phone|mobile|contact) number|(ga+ri|car|bike) ka number|number plate|گاڑی کا نمبر|نمبر پلیٹ|(^| )نام( |$)|شناختی|(فون|موبائل) نمبر/,
};
const STATEMENT =
  /^(?!.*\b(kya|kaun|kitn|kab)\b).*(bhej (rah|di)|rasta me|raste me|rawana|intezar kar|hold (kar|on)|line (par|pe) rah|sending|on (the|its) way)|^(?!.*(کیا|کون|کتن|کب)).*(بھیج رہ|بھیج دی|راستے میں|روانہ|انتظار کر|لائن پر رہ)/;

// "Is he still breathing?", "how is it now?": the first answer may no longer be true.
const STILL = /\b(ab|abhi|abhi bhi|still|now|dobara|again)\b|(^| )(اب|ابھی)( |$)|دوبارہ/;

const MOST_WORDS = 14; // a longer speech needs the AI
// Their words turn up inside narrower questions ("is the car on fire?"), which win. So do the basic ones.
const BROAD = new Set(['fire_here', 'children', 'threat', 'alone', 'place', 'landmark']);
const matching = (clause) => {
  const [as, simple] = [clause, plain(clause)];
  const own = Object.keys(SCENARIOS).filter(
    (slot) => SCENARIOS[slot].match.test(as) || SCENARIOS[slot].match.test(simple),
  );
  const exact = own.filter((slot) => !BROAD.has(slot));
  if (exact.length) return exact;
  if (HOW_MANY_FLOORS.test(as) || SOMETHING_ELSE.test(as)) return [];
  const basic = Object.keys(WORDS).filter((slot) => WORDS[slot].test(as));
  if (basic.includes('floor') && /\baag\b|(^| )آگ /.test(as)) return []; // the fire's floor, not theirs
  return basic.length ? basic : own;
};

// "How many people, and which floor?" is two questions.
const JOINS = /[?؟,،۔.!;]| aur | اور | and |^aur |^اور |^and /;

// What the operator said, as { slot, also, recheck }, or null when only the AI can tell.
// loose: the AI has failed, so take the best guess rather than none.
export function quickPlan(text, { loose = false } = {}) {
  const said = urdu(text);
  if (!said) return null;
  const clauses = said
    .split(JOINS)
    .map((clause) => clause.trim())
    .filter(Boolean);
  const real = clauses
    .filter((clause) => !FILLER.test(clause))
    // "I'm sending an ambulance, which floor?": only the question needs an answer.
    .filter((clause, _, all) => all.length === 1 || !STATEMENT.test(clause));
  if (!real.length)
    return clauses.length
      ? {
          slot:
            clauses.every((c) => FILLER.test(c)) && clauses.some((c) => HELLO.test(c)) ? 'still_there' : 'statement',
        }
      : null;
  if (!loose && said.split(' ').length > MOST_WORDS) return null;

  const forThem = FOR_THEM.test(said);
  if (real.length === 1) {
    const talk = Object.keys(TALK).filter((slot) => TALK[slot].test(real[0]));
    // "Ask again if..." is a question asked again, not a request to repeat.
    const asksAgain = talk[0] === 'repeat_that' && /po+ch|puch|\bask\b|پوچھ/.test(real[0]);
    if (talk.length && !asksAgain && (talk[0] === 'speak_to_them' || !forThem)) return { slot: talk[0] };
    if (!forThem && STATEMENT.test(real[0])) return { slot: 'statement' };
  }

  const bare = (s) =>
    s
      .replace(ASIDE, ' ')
      .replace(/(dobara|دوبارہ) ?/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  // These sound like orders and are questions: "is the door closed", "can they get out", "can they speak".
  const order = bare(said).replace(/\bband (hai|he|hain|ho)\b|نکل سک\S*|بول سک\S*|(open|lock|close)(ed)?\?/g, ' ');
  if (forThem || TELLING.test(order) || !ASKING.test(said)) return null;

  const found = real.map(bare).filter(Boolean).map(matching);
  if (!loose && found.some((slots) => slots.length !== 1)) return null;
  const slots = [...new Set(found.flatMap((all) => all.slice(0, 1)))];
  if (!slots.length) return null;
  const [slot, ...also] = slots;
  return { slot, ...(also.length && { also }), ...(STILL.test(said) && { recheck: true }) };
}

// The AI could not be reached. Never leave the operator with nothing: guess the question, show an order or a
// yes-or-no question on the phone in the operator's own words, and only then ask them to say it again.
const YES_OR_NO = /^(kya|kia|کیا) |^(is|are|do|does|did|can|has|have|was) | (hai|hain) (kya|na)$/;
// Asked of the person, not of the agent ("can you send me...").
export const isYesOrNo = (text) => {
  const said = urdu(text).replace(/[?؟.!۔]+$/, '');
  return YES_OR_NO.test(said) && !/\b(aap|ap|you) (mujhe|me|bata)|آپ (مجھے|بتا)/.test(said) && !FOR_THEM.test(said);
};
export function fallbackPlan(text) {
  const guess = quickPlan(text, { loose: true });
  if (guess) return guess;
  const said = urdu(text).replace(/[?؟.!۔]+$/, '');
  if (!said) return null;
  if (FOR_THEM.test(said) || TELLING.test(said)) return { slot: 'instruction' };
  if (isYesOrNo(said)) return { slot: 'custom' };
  return null;
}
