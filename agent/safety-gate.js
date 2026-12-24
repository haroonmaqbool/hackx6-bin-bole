// The gate between the AI and the operator. The AI names the facts to say and code speaks their
// sentences. Its own words ("talk") are spoken only if every piece of every sentence is one of the
// phrases below, word for word. Pieces are split at commas and at "کہ".
// A list of allowed words was not enough: allowed words combine into claims ("وہ سکتے میں ہیں",
// "ان کا نام ممنون ہے", "جی، یہی بات ہے"), so whole phrases are listed, and anything else blocks the talk.
// Left out on purpose: agreeing (ہاں، بالکل، یہی بات ہے)، help is coming، how the person is or feels,
// any count, name or advice. Nobody tapped those.
import { FACT, LINES, QUESTIONS, REPLIED, UPDATE, URGENT } from './facts.js';
import { known, messageLine, openingFacts, sentence } from './call.js';

const clean = (s) =>
  s
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u0610-\u061a\u0640\u064c-\u0652\u0670]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ه/g, 'ہ')
    .replace(/اے[ .-]?آئی/g, 'AI')
    .replace(/\s+/g, ' ');

// Also given to the AI (ai/prompts.js), so its talk is built from them.
export const PHRASES = `
السلام علیکم
وعلیکم السلام
خدا حافظ
جی
معذرت
شکریہ
شکریہ جناب
بہت شکریہ
آپ کا شکریہ
آپ کا بہت شکریہ
آپ کا بہت بہت شکریہ
ایک لمحہ
ایک منٹ
ایک لمحہ ساتھ رہیے
براہ کرم ایک منٹ انتظار کیجیے
براہ کرم ایک لمحہ انتظار کیجیے
ہم انتظار کر رہے ہیں
میں انتظار کر رہا ہوں
براہ کرم ہمارے ساتھ رہیے
براہ کرم لائن پر رہیے
میں لائن پر ہوں
ہم آپ کے ساتھ لائن پر ہیں
میں ان کے ساتھ ہوں
لیکن میں ان کے ساتھ ہوں
میں سن رہا ہوں
بتائیے
آپ پوچھیے
دوبارہ بتائیے
براہ کرم دوبارہ بتائیے
آواز صاف نہیں ہے
میں ان کی طرف سے بات کر رہا ہوں
میں ایک اے آئی ہوں
میں ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا
میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا
مجھے معلوم نہیں
مجھے معلوم نہیں ہے
مجھے یہ معلوم نہیں ہے
مجھے ان کا نام معلوم نہیں ہے
میں نہیں جانتا
میں یہ نہیں بتا سکتا
میں ان کی کیفیت کے بارے میں نہیں بتا سکتا
میں سمجھ نہیں سکا
میں سن نہیں سکا
میں آپ کی بات سمجھ نہیں سکا
مجھے ان کی بہت فکر ہے
جیسے ہی جواب ملے گا
میں آپ کو بتاؤں گا
میں ان سے پوچھ رہا ہوں
میں ابھی ان سے پوچھ رہا ہوں
میں ان سے پوچھتا ہوں
میں ابھی ان سے پوچھتا ہوں
میں ان سے تصویر کے ذریعے پوچھ رہا ہوں
میں ابھی ان سے تصویر کے ذریعے پوچھ رہا ہوں`
  .trim()
  .split('\n');
const ALLOWED = new Set(PHRASES.map(clean));
const ASKING_NOW = /پوچھ رہا|پوچھتا/; // "I'm asking them": a question may follow it
const NOT_KNOWN = 'معذرت، مجھے یہ معلوم نہیں ہے۔'; // built from the phrases above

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
};
const askingLine = (slot) => `ایک لمحہ ساتھ رہیے، میں ان سے پوچھ رہا ہوں کہ ${ASKING[slot]}۔`;
// Other ways the AI may word a question after "I'm asking them".
const ASKED_ALSO = { conscious: ['کیا وہ بے ہوش ہیں', 'کیا وہ ہوش میں ہیں'] };
// The question a piece of talk says is being asked, as a slot name, or undefined.
const askedIn = (piece) =>
  Object.keys(ASKING).find((slot) =>
    [ASKING[slot], ...(ASKED_ALSO[slot] ?? [])].some((q) => piece === q || piece === `${q} یا نہیں`),
  );

// Everything said word for word. The voice records these before a call, so they play without a wait.
export const setLines = () => [
  ...Object.values(LINES),
  ...Object.values(FACT).flatMap(Object.values),
  ...Object.keys(ASKING).map(askingLine),
  REPLIED.yes,
  REPLIED.no,
  ...REPLIED.number,
  UPDATE,
  URGENT,
];

const sentencesOf = (talk) =>
  clean(talk)
    .split(/[۔؟!?.\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
const piecesOf = (sentence) =>
  sentence
    .split(/[،,؛:]|(?<= )کہ(?= )/)
    .map((c) => c.trim().replace(/^جی /, ''))
    .filter(Boolean);

// Why the AI's own words can't be spoken, or null if they are only listed phrases.
export function checkTalk(talk) {
  const sentences = sentencesOf(talk);
  if (!sentences.length) return talk.trim() ? 'no words' : null; // e.g. only "؟"
  let substance = false;
  for (const s of sentences) {
    let asking = false;
    for (const piece of piecesOf(s)) {
      const question = asking && askedIn(piece);
      if (!question && !ALLOWED.has(piece)) return `not a listed phrase: ${piece}`;
      asking = !question && ASKING_NOW.test(piece);
      if (piece !== 'جی') substance = true;
    }
  }
  return substance ? null : 'only a yes'; // a bare "جی" agrees with whatever was asked
}

// The slots the talk says are being asked ("I'm asking them whether…").
const asksAbout = (talk) => sentencesOf(talk).flatMap(piecesOf).map(askedIn).filter(Boolean);

// Which tapped facts a spoken line says, so the operator sees which tap each sentence came from.
export const factsIn = (state, text) =>
  [...Object.keys(state.facts), 'location'].filter((slot) => {
    const line = sentence(state, slot);
    return line && text.includes(line);
  });

// Build what is actually spoken from the AI's plan { talk, facts, ask, slot }.
// event: { intro } when the operator picks up, { slot } when the user just tapped that slot.
export function composeReply(state, plan, event = {}) {
  let talk = plan.talk?.trim() ?? '';
  const blocked = checkTalk(talk);
  if (blocked) talk = '';

  // An instruction for the user needs no words from the AI: they are on the user's screen.
  const instruction = !event.intro && !event.slot && ['instruction', 'custom'].includes(plan.slot);
  if (instruction) talk = '';

  // What the operator asked about (or the user tapped) is said even if the AI left it out, and said again
  // if asked again. Other facts the AI adds are said only once in the call, unless asked what happened:
  // reciting the whole story after every question is what made it sound stuck.
  const asked = event.slot ?? plan.slot;
  const said = new Set(state.log.flatMap((line) => (line.who === 'ai' && line.from) || []));
  const extra = (plan.facts ?? []).filter((slot) => asked === 'emergency_type' || !said.has(slot));
  const wanted = new Set([asked, ...extra]);
  const facts = event.intro
    ? openingFacts(state)
    : [...wanted].filter((slot) => known(state, slot)).map((slot) => sentence(state, slot));

  const ask = event.intro
    ? null
    : ([plan.ask, event.slot ? null : plan.slot].find(
        (slot) => Object.hasOwn(QUESTIONS, slot ?? '') && !known(state, slot),
      ) ?? null);

  const isAi = clean(talk).includes('AI');
  if (event.intro && !isAi) talk = LINES.intro;
  // These two answers are always the same, so they are the recorded lines, not the AI's wording of them.
  if (!event.intro && plan.slot === 'are_you_ai') talk = LINES.ai;
  if (!event.intro && plan.slot === 'statement') talk = LINES.thanks;
  // A fact is the whole answer, and asking has its set line: both are recorded, so the operator does not
  // wait for the voice to learn the AI's own words around them.
  if (facts.length && !event.intro && talk !== LINES.ai) talk = '';
  if (ask) talk = askingLine(ask);
  // Don't claim to be asking when nothing is, or when this very reply is the answer.
  // Checked on the cleaned text, so a vowel mark or hidden character inside پوچھ does not hide it.
  const claimsAsking = ASKING_NOW.test(clean(talk));
  if (!ask && claimsAsking && (facts.length || !state.pending)) talk = '';
  // ...and the question it names must be the one on their screen.
  if (!ask && asksAbout(talk).some((slot) => slot !== state.pending)) talk = '';
  if (instruction) facts.unshift(messageLine(state));
  // The long refusal lists what can be asked: once is enough. After that, a short "I don't know".
  const refused = state.log.some((line) => line.who === 'ai' && line.text.includes(LINES.other));
  if (!talk && !facts.length) talk = plan.slot === 'statement' ? LINES.thanks : refused ? NOT_KNOWN : LINES.other;
  if (talk && !/[۔؟!?.]$/.test(talk)) talk += '۔';
  // The answer comes before "I'm asking them", except in a greeting.
  return { say: (ask ? [...facts, talk] : [talk, ...facts]).filter(Boolean).join(' '), ask, blocked };
}
