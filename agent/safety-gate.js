// The gate between the AI and the operator. The AI names the facts to say and code speaks their
// sentences; its own words ("talk") are small talk, built only from the word lists below.
// Any word not listed blocks the talk, so something nobody thought of is blocked too.
import { ASKING, BASIC, FACT, LINES, QUESTIONS, REPLIED, UPDATE, URGENT, canChange } from './facts.js';
import { DETAIL } from './scenarios.js';
import { known, messageLine, openingFacts, sentence, talkLine } from './call.js';

const wordList = (s) => new Set(s.trim().split(/\s+/));
// Left out on purpose: ہاں، بالکل، درست (agreeing with a leading question), ضرور، ٹھیک، صرف، numbers, آ/آئی (help is coming),
// مدد (help is being sent), سلامت (they are safe),
// and any word for fear, pain or how the person is doing: nobody tapped that.
const SMALL_TALK = wordList(`
  السلام اسلام علیکم وعلیکم سلام جی معذرت معاف معافی شکریہ براہ کرم مہربانی پلیز جناب صاحب سر میڈم افسوس AI
  میں مجھے میرے ہم ان انہیں انھیں وہ اس اسے یہ یہی وہی آپ آپ کو کے کا کی سے پر نے تک اور کہ لیے ساتھ ذریعے طرف جو جس جیسے ہی بھی تو پھر
  ایک ایسے شخص فرد لمحہ لمحے منٹ سیکنڈ ابھی اب ذرا تھوڑا انتظار فوراً فورا جلد دوبارہ بار
  پوچھ پوچھتا پوچھتی پوچھنے پوچھ کر رہا رہی رہے ہوں ہے ہیں ہو گا گی گے کر کرتا کرتی کریں کیجیے کیجئے کرنے لیتا لیتی دیتا دیتی لیں دیں رکیں رہیں
  بتا بتاتا بتاتی بتائیں بتاؤں بتانے جواب سوال بات بول بولنے سن سنائی سمجھ سمجھا سکا سکی سکتا سکتی سکتے معلوم پتا پتہ علم نہیں جیسے
  تصویر تصویروں تصویری فون لائن رابطے کال بارے تصدیق اطلاع معلومات ملتے ملتا ملے ملی ہی آواز صاف
  بہت فکر رہیے سنیے پوچھیے بتائیے ہمارے ہمارا شکرگزار ممنون خود
  ہماری نام کیفیت حاضر لیکن مگر`);
// Allowed only in a clause that asks: "I'm asking them whether…".
const ASKABLE = wordList(`
  کیا کتنے کتنی کون کونسی کس سی سا یا کوئی وہاں منزل فلور لوگ افراد زخمی پھنسے پھنسا ہوئے ہوا باہر نکل ہوش بے خون بہہ زیادہ بہت مدد چاہیے مریض متاثرہ سانس لے رہے ٹھیک لینے مشکل موجود`);
const QUESTION = /(^| )(کیا|کتنے|کتنی|کون|کونسی|کس)( |$)/;
// "Not" is only for what the agent can't know, hear or say.
const CANNOT = /(^| )(معلوم|علم|پتا|پتہ|سمجھ|سمجھا|سن|سنائی|بول|بتا|جواب)( |$)/;
// "One" may only count moments and the caller being spoken for, never the people there.
const COUNTS_PEOPLE = /(^| )ایک (?!(لمحہ|لمحے|منٹ|سیکنڈ|بار|سوال|AI|ایسے)( |$)|شخص کی طرف)/;

const clean = (s) =>
  s
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u0610-\u061a\u0640\u064c-\u0652\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ه/g, 'ہ')
    .replace(/اے[ .-]?آئی/g, 'AI');

const askingLine = (slot) => `ایک لمحہ ساتھ رہیے، میں ان سے پوچھ رہا ہوں کہ ${ASKING[slot]}۔`;
const thenAskingLine = (slot) => `پھر میں یہ بھی پوچھوں گا کہ ${ASKING[slot]}۔`;

// The lines of every call. The voice records these before a call, so they play without a wait.
// The question book (scenarios.js) is left out: hundreds of lines would use up the voice's credits. Each of
// those is recorded the first time it is said, and kept.
export const setLines = () => [
  ...Object.values(LINES),
  ...Object.values(FACT.emergency_type),
  ...BASIC.flatMap((slot) => Object.values(FACT[slot])),
  ...BASIC.map(askingLine),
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
      if (words.some((w) => w !== 'جی')) substance = true;
    }
  }
  return sentences.length && !substance ? 'only a yes' : null; // a bare "جی" agrees with whatever was asked
}

// Build what is actually spoken from the plan { talk, facts, ask, slot, also, recheck }.
// also: more slots asked about in the same breath. recheck: they ask if an answer still holds.
// event: { intro } when the operator picks up, { slot } when the user just tapped that slot.
export function composeReply(state, plan, event = {}) {
  let talk = plan.talk?.trim() ?? '';
  const blocked = checkTalk(talk);
  if (blocked) talk = '';

  // An instruction for the user needs no words from the AI: they are on the user's screen.
  const instruction = !event.intro && !event.slot && ['instruction', 'custom'].includes(plan.slot);
  if (instruction) talk = '';

  // What the operator asked about (or the user tapped) is said even if the AI left it out.
  const asked = event.slot ? [event.slot] : [plan.slot, ...(plan.also ?? [])];
  // "What happened?" is more than the kind of emergency: tell or ask the detail too.
  const detail = DETAIL[state.facts.emergency_type];
  if (!event.slot && asked.includes('emergency_type') && detail) asked.push(detail);
  const wanted = new Set([...asked, ...(plan.facts ?? [])]);
  const again = (slot) => !event.slot && Boolean(plan.recheck) && asked.includes(slot) && canChange(slot);
  const facts = event.intro
    ? openingFacts(state)
    : [...wanted].filter((slot) => known(state, slot)).map((slot) => sentence(state, slot));

  const asks = event.intro
    ? []
    : [...new Set([plan.ask, ...(event.slot ? [] : asked)])].filter(
        (slot) => Object.hasOwn(QUESTIONS, slot ?? '') && (!known(state, slot) || again(slot)),
      );
  const ask = asks[0] ?? null;
  if (asks.some((slot) => known(state, slot))) facts.unshift(LINES.earlier);

  const isAi = clean(talk).includes('AI');
  if (event.intro && !isAi) talk = LINES.intro;
  // These two answers are always the same, so they are the recorded lines, not the AI's wording of them.
  if (!event.intro && plan.slot === 'are_you_ai') talk = LINES.ai;
  if (!event.intro && plan.slot === 'statement') talk = LINES.thanks;
  const about = event.intro || event.slot ? null : talkLine(state, plan.slot);
  if (about) return { say: about, ask: null, asks: [], blocked };
  // A fact is the whole answer, and asking has its set line: both are recorded, so the operator does not
  // wait for the voice to learn the AI's own words around them.
  if (facts.length && !event.intro && talk !== LINES.ai) talk = '';
  if (ask) talk = [askingLine(ask), ...asks.slice(1).map(thenAskingLine)].join(' ');
  // Don't claim to be asking when nothing is, or when this very reply is the answer.
  if (!ask && (facts.length || !state.pending) && talk.includes('پوچھ')) talk = '';
  if (instruction) facts.unshift(messageLine(state));
  if (!talk && !facts.length) talk = plan.slot === 'statement' ? LINES.thanks : LINES.other;
  if (talk && !/[۔؟!?.]$/.test(talk)) talk += '۔';
  // The answer comes before "I'm asking them", except in a greeting.
  return { say: (ask ? [...facts, talk] : [talk, ...facts]).filter(Boolean).join(' '), ask, asks, blocked };
}
