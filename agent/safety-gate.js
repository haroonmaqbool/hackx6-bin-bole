// The gate between the AI and the operator. The AI names the facts to say and code speaks their
// sentences. Its own words ("talk") are spoken only if every piece of every sentence is one of the
// phrases below, word for word. Pieces are split at commas and at "کہ".
// A list of allowed words was not enough: allowed words combine into claims ("وہ سکتے میں ہیں",
// "ان کا نام ممنون ہے", "جی، یہی بات ہے"), so whole phrases are listed, and anything else blocks the talk.
// Left out on purpose: agreeing (ہاں، بالکل، یہی بات ہے)، help is coming، how the person is or feels,
// any count, name or advice. Nobody tapped those.
import {
  AFTER_APPROVAL,
  ASKING,
  FACT,
  LINES,
  PHOTO_PLACE,
  PHOTO_SHOWS,
  REPLIED,
  SAY,
  SOURCE,
  NEWS,
  UPDATE,
  URGENT,
  answeredBy,
  fits,
} from './facts.js';
import { mannerLines } from './manner.js';
import { guessLines, kindUnknown, known, messageLine, openingFacts, recalled, sentence } from './call.js';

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
مجھے ان کی عمر معلوم نہیں ہے
میں ان کا نام نہیں بتا سکتا
میں نہیں جانتا
میں یہ نہیں بتا سکتا
میں ان کی کیفیت کے بارے میں نہیں بتا سکتا
میں سمجھ نہیں سکا
میں سن نہیں سکا
میں آپ کی بات سمجھ نہیں سکا
مجھے ان کی بہت فکر ہے
جیسے ہی جواب ملے گا
جیسے ہی وہ جواب دیں گے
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

// Two questions asked in one breath are told in one sentence.
const askingLine = (...slots) =>
  `ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ ${slots.map((slot) => ASKING[slot]).join(' اور ')}۔`;
// Other ways the AI may word a question after "I'm asking them".
const ASKED_ALSO = { conscious: ['کیا وہ بے ہوش ہیں', 'کیا وہ ہوش میں ہیں'] };
// The question a piece of talk says is being asked, as a slot name, or undefined.
const askedIn = (piece) =>
  Object.keys(ASKING).find((slot) =>
    [ASKING[slot], ...(ASKED_ALSO[slot] ?? [])].some((q) => piece === q || piece === `${q} یا نہیں`),
  );

// Everything said word for word. The voice records these before a call, so they play without a wait.
export const setLines = () => [
  ...new Set([...Object.values(LINES), ...mannerLines()]),
  ...new Set(Object.values(PHOTO_SHOWS)),
  ...Object.values(PHOTO_PLACE),
  ...Object.values(SAY),
  ...Object.values(SOURCE),
  ...Object.values(FACT).flatMap(Object.values),
  ...Object.keys(ASKING).map((slot) => askingLine(slot)),
  REPLIED.yes,
  REPLIED.no,
  ...REPLIED.number,
  ...NEWS,
  URGENT,
  AFTER_APPROVAL,
  NOT_KNOWN,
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

const MOST_ASKS = 3; // picture questions from one turn of the operator
// The listening service may put a full stop after the question mark ("؟۔").
const SEEKS_A_YES = /[?؟][\s۔.]*$|(^|\s)(na|naa|نا)[۔.]?$/i;
const ASKS_WHO =
  /کون|نام|اے ?آئی|روبوٹ|مشین|انسان|کمپیوٹر|\b(who|kaun|kon|konsa|naam|name|ai|robot|bot|machine|insaan|human|computer)\b/i;
// The set lines that may follow such words: none can be heard as "yes, they did". The others open with "yes" or thanks.
const ANSWERS_A_QUESTION = ['real', 'cannot_speak', 'source', 'summary', 'unknown'];

// The slots the talk says are being asked ("I'm asking them whether…").
const asksAbout = (talk) => sentencesOf(talk).flatMap(piecesOf).map(askedIn).filter(Boolean);

// Which tapped facts a spoken line says, so the operator sees which tap each sentence came from.
// Without the full stop: in the opening, facts are joined into one sentence (flow in call.js).
export const factsIn = (state, text) =>
  [...Object.keys(state.facts), 'location'].filter((slot) => {
    if (slot === 'emergency_type' && kindUnknown(state)) return false; // the phone's choice, not a tap
    const line = sentence(state, slot);
    return line && text.includes(line.replace(/۔$/, ''));
  });

// "How do you know?", "are you sure?": who chose it, and what in this call is a guess, if anything.
// tapped: the reply names a fact they chose, so only that one is meant. Never the same words twice in a row.
function sourceReply(state, tapped) {
  const guesses = guessLines(state);
  const last = state.log.findLast((line) => line.who === 'ai')?.text ?? '';
  const repeated = [SAY.source, SOURCE.tapped].some((line) => last.includes(line));
  if (tapped) return repeated && !guesses.length ? SOURCE.again : SOURCE.tapped;
  if (!repeated) return [SAY.source, ...guesses].join(' ');
  return guesses.length ? [...guesses, SOURCE.rest].join(' ') : SOURCE.again;
}

// Build what is actually spoken from the AI's plan { talk, facts, ask, slot, recall }.
// ask: one name or several. recall: numbers of answers the person already gave on a screen of words.
// event: { intro } when the operator picks up, { slot } when the user just tapped that slot.
export function composeReply(state, plan, event = {}) {
  // "They had a heart attack, right?" is a question, whatever the AI sorted it into: thanks would sound like a yes.
  // "Is this a prank?" is one too, and keeps its own answer.
  if (plan.slot === 'statement' && SEEKS_A_YES.test(plan.heard?.trim() ?? ''))
    plan = { ...plan, slot: 'other', say: ANSWERS_A_QUESTION.includes(plan.say) ? plan.say : 'none', talk: '' };
  // "Did you see it yourself?" is about how it knows. "Yes, I am an AI" would sound like "yes, I saw it".
  if (plan.slot === 'are_you_ai' && plan.say === 'source' && plan.heard && !ASKS_WHO.test(plan.heard))
    plan = { ...plan, slot: 'other' };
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
  let fixed = quiet ? null : (SAY[plan.say] ?? null);

  const again = recalled(state, plan.recall); // already answered on the phone: told again, never asked again
  // Everything asked in one breath goes to the phone, so no part of the operator's question is dropped.
  // "Tell me everything again" asks nothing. And when a remembered answer is the reply, the kind the AI sorted
  // the question into is not asked as well ("how many robbers?" is not "how many people?").
  const asks =
    event.intro || summary
      ? []
      : [...new Set([plan.ask, event.slot || again.length ? null : plan.slot].flat())]
          .filter(
            (slot) => fits(slot ?? '', state.facts.emergency_type) && !known(state, answeredBy(state.facts, slot)),
          )
          .slice(0, MOST_ASKS);
  const ask = asks[0] ?? null;

  // What the operator asked about (or the user tapped) is said even if the AI left it out. Beside it the AI often
  // lists every fact it knows ("heart attack, right?" -> the whole story): those the operator already heard are
  // said again only when their words name them (plan.mentioned, from the server).
  const saidBefore = (state.log ?? []).filter((line) => line.who === 'ai').map((line) => line.text);
  const told = new Set(saidBefore.flatMap((text) => factsIn(state, text)));
  // "Are you sure?" doubts what they just heard, so that is said again. Three facts or more are the whole story.
  const sure = fixed === SAY.source;
  const doubted = sure && plan.facts?.length < 3;
  const extra = (plan.facts ?? []).filter(
    (slot) => doubted || !told.has(answeredBy(state.facts, slot)) || plan.mentioned?.includes(slot),
  );
  const wanted = new Set([event.slot ?? plan.slot, ...extra].map((slot) => answeredBy(state.facts, slot)));
  const facts = event.intro
    ? openingFacts(state)
    : summary
      ? openingFacts(state).slice(0, -1) // everything confirmed, without asking for help again
      : [...[...wanted].filter((slot) => known(state, slot)).map((slot) => sentence(state, slot)), ...again];

  // "Are you sure it is the fifth floor?": the fact, then who chose it, so a wrong floor is never agreed with.
  // What is only being asked now was chosen by nobody. The location says itself whether they confirmed it.
  const tapped = facts.length > 0 && !wanted.has('location');
  if (sure) fixed = !tapped && (facts.length || ask) ? null : sourceReply(state, tapped);

  const isAi = clean(talk).includes('AI');
  if (event.intro && !isAi) talk = LINES.intro;
  // These two answers are always the same, so they are the recorded lines, not the AI's wording of them.
  // Asked again who it is: the short one.
  const whoWeAre = saidBefore.some((text) => text.includes(LINES.ai)) ? LINES.aiAgain : LINES.ai;
  if (!event.intro && plan.slot === 'are_you_ai') talk = whoWeAre;
  if (!event.intro && plan.slot === 'statement') talk = LINES.thanks;
  // A fact is the whole answer, and asking has its set line: both are recorded, so the operator does not
  // wait for the voice to learn the AI's own words around them.
  if (fixed) talk = fixed;
  if (facts.length && !event.intro && talk !== whoWeAre && talk !== fixed) talk = '';
  // "Their name and age?": the part that cannot be asked is said, and the part that can is asked.
  // A phone that is disconnected shows nothing, so it is not said that they are being asked.
  const asking = state.contact === 'lost' ? LINES.offline : askingLine(...asks);
  if (ask) talk = [fixed, instruction && asking === LINES.offline ? null : asking].filter(Boolean).join(' ');
  // Don't claim to be asking when nothing is, or when this very reply is the answer.
  // Checked on the cleaned text, so a vowel mark or hidden character inside پوچھ does not hide it.
  const claimsAsking = talk !== fixed && ASKING_NOW.test(clean(talk));
  if (!ask && claimsAsking && (facts.length || !state.pending)) talk = '';
  // ...and the question it names must be the one on their screen.
  if (!ask && talk !== fixed && asksAbout(talk).some((slot) => slot !== state.pending)) talk = '';
  if (instruction) facts.unshift(messageLine(state));
  // The long refusal lists what can be asked: once is enough. After that, a short "I don't know".
  const refused = state.log.some((line) => line.who === 'ai' && line.text.includes(LINES.other));
  if (!talk && !facts.length) talk = plan.slot === 'statement' ? LINES.thanks : refused ? NOT_KNOWN : LINES.other;
  if (talk && !/[۔؟!?.]$/.test(talk)) talk += '۔';
  // The answer comes before "I'm asking them", except in a greeting.
  return {
    say: (ask || (sure && tapped) ? [...facts, talk] : [talk, ...facts]).filter(Boolean).join(' '),
    ask,
    asks,
    blocked,
  };
}
