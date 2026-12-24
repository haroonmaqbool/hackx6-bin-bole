// The gate between the AI and the operator. The AI names the facts to say and code speaks their
// sentences; its own words ("talk") are small talk, built only from the word lists below.
// Any word not listed blocks the talk, so something nobody thought of is blocked too.
import { FACT, LINES, REPLIED, SAY, UPDATE, URGENT, fits } from './facts.js';
import { known, messageLine, openingFacts, recalled, sentence } from './call.js';

const wordList = (s) => new Set(s.trim().split(/\s+/));
// Left out on purpose: ہاں، بالکل، درست (agreeing with a leading question), ضرور، ٹھیک، صرف، numbers, آ/آئی (help is coming),
// مدد (help is being sent), سلامت (they are safe), یہی، تصدیق، صاف ("that is the case", "confirmed", "clearly"),
// and any word for fear, pain or how the person is doing: nobody tapped that.
const SMALL_TALK = wordList(`
  السلام اسلام علیکم وعلیکم سلام جی معذرت معاف معافی شکریہ براہ کرم مہربانی پلیز جناب صاحب سر میڈم افسوس AI
  میں مجھے میرے ہم ان انہیں انھیں وہ اس اسے یہ آپ آپ کو کے کا کی سے پر نے تک اور کہ لیے ساتھ ذریعے طرف جو جس جیسے ہی بھی تو پھر
  ایک ایسے شخص فرد لمحہ لمحے منٹ سیکنڈ ابھی اب ذرا تھوڑا انتظار فوراً فورا جلد دوبارہ بار
  پوچھ پوچھتا پوچھتی پوچھنے پوچھ کر رہا رہی رہے ہوں ہے ہیں ہو گا گی گے کر کرتا کرتی کریں کیجیے کیجئے کرنے لیتا لیتی دیتا دیتی لیں دیں رکیں رہیں
  بتا بتاتا بتاتی بتائیں بتاؤں بتانے جواب سوال بات بول بولنے سن سنائی سمجھ سمجھا سکا سکی سکتا سکتی سکتے معلوم پتا پتہ علم نہیں جیسے
  تصویر تصویروں تصویری فون لائن رابطے کال بارے اطلاع معلومات ملتے ملتا ملے ملی ہی آواز
  بہت فکر رہیے سنیے پوچھیے بتائیے ہمارے ہمارا شکرگزار ممنون خود
  ہماری نام عمر کیفیت حاضر لیکن مگر`);
// Allowed only in a clause that asks: "I'm asking them whether…".
const ASKABLE = wordList(`
  کیا کتنے کتنی کون کونسی کس سی سا یا کوئی وہاں منزل فلور لوگ افراد زخمی پھنسے پھنسا ہوئے ہوا باہر نکل ہوش بے خون بہہ زیادہ بہت مدد چاہیے مریض متاثرہ سانس لے رہے ٹھیک لینے مشکل موجود`);
const QUESTION = /(^| )(کیا|کتنے|کتنی|کون|کونسی|کس)( |$)/;
// "Not" is only for what the agent can't know, hear or say.
const CANNOT = /(^| )(معلوم|علم|پتا|پتہ|سمجھ|سمجھا|سن|سنائی|بول|بتا|جواب)( |$)/;
// "One" may only count moments and the caller being spoken for, never the people there.
const COUNTS_PEOPLE = /(^| )ایک (?!(لمحہ|لمحے|منٹ|سیکنڈ|بار|سوال|AI|ایسے)( |$)|شخص کی طرف)/;

// Safe words can still make an unsafe sentence ("yes, they are saying so"). So a clause that states something
// must be about the agent itself: "I am on the line", "we are waiting".
const STATES =
  /(^| )(وہ|انہیں|انھیں|ہے|ہیں|ہوں|ہو|گا|گی|گے|رہا|رہی|رہے|دیتا|دیتی|لیتا|لیتی|کرتا|کرتی|سکا|سکی|سکتا|سکتی|سکتے)( |$)/;
const ABOUT_THE_AGENT = /^((جی|لیکن|مگر|اور|تو|معذرت|ابھی|اب) )*میں |(^| )(مجھے|ہم|ہمارے|ہمارا|ہماری)( |$)/;
const ABOUT_THEM = /(^| )وہ( |$)/; // even beside "me": "they are telling me"
const UNKNOWN = /(^| )(معلوم|علم|پتا|پتہ) نہیں( |$)/;
const CANNOT_SPEAK = /بول نہیں سکت/; // the one thing about them that is always true
const WHEN_THEY_ANSWER = /^جیسے ہی /;
// "I know", "I understand": said after a leading question, it agrees with it.
const KNOWS = /(^| )(معلوم|علم|پتا|پتہ|سمجھ|سمجھا)( |$)/;
function claims(clause) {
  if (UNKNOWN.test(clause) || CANNOT_SPEAK.test(clause) || WHEN_THEY_ANSWER.test(clause)) return false;
  if (KNOWS.test(clause) && !clause.includes('نہیں')) return true;
  return STATES.test(clause) && (!ABOUT_THE_AGENT.test(clause) || ABOUT_THEM.test(clause));
}

const clean = (s) =>
  s
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u0610-\u061a\u0640\u064c-\u0652\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ه/g, 'ہ')
    .replace(/اے[ .-]?آئی/g, 'AI');

// What the operator is told when a picture question goes out, so they know exactly what is being asked.
const ASKING = {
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
// Two questions asked in one breath are told in one sentence.
const askingLine = (...slots) =>
  `ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ ${slots.map((slot) => ASKING[slot]).join(' اور ')}۔`;

// Everything said word for word. The voice records these before a call, so they play without a wait.
export const setLines = () => [
  ...Object.values(LINES),
  ...Object.values(SAY),
  ...Object.values(FACT).flatMap(Object.values),
  ...Object.keys(ASKING).map((slot) => askingLine(slot)),
  REPLIED.yes,
  REPLIED.no,
  ...REPLIED.number,
  UPDATE,
  URGENT,
];

// Why the AI's own words can't be spoken, or null if they are only small talk.
export function checkTalk(talk) {
  const sentences = clean(talk)
    .split(/[۔؟!?.\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  let substance = false;
  for (const s of sentences) {
    const asks = s.includes('پوچھ');
    for (const clause of s
      .split(/[،,؛:]|(?<= )کہ(?= )/)
      .map((c) => c.trim().replace(/\s+/g, ' '))
      .filter(Boolean)) {
      const words = clause.split(' ');
      const question = asks && QUESTION.test(clause);
      const odd = words.find((w) => !SMALL_TALK.has(w) && !(question && ASKABLE.has(w)));
      if (odd) return `"${odd}" in: ${clause}`;
      if (words.includes('نہیں') && !(question ? / یا نہیں( |$)/ : CANNOT).test(clause)) return `denial: ${clause}`;
      if (COUNTS_PEOPLE.test(clause)) return `count: ${clause}`;
      if (!question && claims(clause)) return `claim: ${clause}`;
      if (words.some((w) => w !== 'جی')) substance = true;
    }
  }
  return sentences.length && !substance ? 'only a yes' : null; // a bare "جی" agrees with whatever was asked
}

const MOST_ASKS = 3; // picture questions from one turn of the operator
const SEEKS_A_YES = /[?؟]$|(^|\s)(na|naa|نا)[۔.]?$/i;

// Build what is actually spoken from the AI's plan { talk, facts, ask, slot, recall }.
// ask: one name or several. recall: numbers of answers the person already gave on a screen of words.
// event: { intro } when the operator picks up, { slot } when the user just tapped that slot.
export function composeReply(state, plan, event = {}) {
  // "They had a heart attack, right?" is a question, whatever the AI sorted it into: thanks would sound like a yes.
  if (plan.slot === 'statement' && SEEKS_A_YES.test(plan.heard?.trim() ?? '')) plan = { ...plan, slot: 'other' };
  let talk = plan.talk?.trim() ?? '';
  const blocked = checkTalk(talk);
  if (blocked) talk = '';

  // An instruction for the user needs no words from the AI: they are on the user's screen.
  const instruction = !event.intro && !event.slot && ['instruction', 'custom'].includes(plan.slot);
  if (instruction) talk = '';
  // A fixed line about the agent or the call, picked by name. With an instruction only thanks fits:
  // "we are coming, tell them" is thanked and passed on.
  const summary = !event.intro && plan.say === 'summary';
  // "Who are you?" has its own answer (LINES.ai), whatever line the AI picked beside it.
  const quiet = event.intro || plan.slot === 'are_you_ai' || (instruction && plan.say !== 'grateful');
  const fixed = quiet ? null : (SAY[plan.say] ?? null);

  const again = recalled(state, plan.recall); // already answered on the phone: told again, never asked again
  // What the operator asked about (or the user tapped) is said even if the AI left it out.
  const wanted = new Set([event.slot ?? plan.slot, ...(plan.facts ?? [])]);
  const facts = event.intro
    ? openingFacts(state)
    : summary
      ? openingFacts(state).slice(0, -1) // everything confirmed, without asking for help again
      : [...[...wanted].filter((slot) => known(state, slot)).map((slot) => sentence(state, slot)), ...again];

  // Everything asked in one breath goes to the phone, so no part of the operator's question is dropped.
  // "Tell me everything again" asks nothing. And when a remembered answer is the reply, the kind the AI sorted
  // the question into is not asked as well ("how many robbers?" is not "how many people?").
  const asks =
    event.intro || summary
      ? []
      : [...new Set([plan.ask, event.slot || again.length ? null : plan.slot].flat())]
          .filter((slot) => fits(slot ?? '', state.facts.emergency_type) && !known(state, slot))
          .slice(0, MOST_ASKS);
  const ask = asks[0] ?? null;

  const isAi = clean(talk).includes('AI');
  if (event.intro && !isAi) talk = LINES.intro;
  // These two answers are always the same, so they are the recorded lines, not the AI's wording of them.
  if (!event.intro && plan.slot === 'are_you_ai') talk = LINES.ai;
  if (!event.intro && plan.slot === 'statement') talk = LINES.thanks;
  // A fact is the whole answer, and asking has its set line: both are recorded, so the operator does not
  // wait for the voice to learn the AI's own words around them.
  if (fixed) talk = fixed;
  if (facts.length && !event.intro && talk !== LINES.ai && talk !== fixed) talk = '';
  // "Their name and age?": the part that cannot be asked is said, and the part that can is asked.
  if (ask) talk = [fixed, askingLine(...asks)].filter(Boolean).join(' ');
  // Don't claim to be asking when nothing is, or when this very reply is the answer.
  if (!ask && (facts.length || !state.pending) && talk !== fixed && talk.includes('پوچھ')) talk = '';
  if (instruction) facts.unshift(messageLine(state));
  if (!talk && !facts.length) talk = plan.slot === 'statement' ? LINES.thanks : LINES.other;
  if (talk && !/[۔؟!?.]$/.test(talk)) talk += '۔';
  // The answer comes before "I'm asking them", except in a greeting.
  return { say: (ask ? [...facts, talk] : [talk, ...facts]).filter(Boolean).join(' '), ask, asks, blocked };
}
