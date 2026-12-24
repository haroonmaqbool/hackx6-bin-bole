// How it is said: the last touch before a reply is spoken, so the agent sounds like a person who cares and
// not like a recording. It never adds a fact. It only
// - says the same thing in another way the next time (WAYS),
// - reacts once to news that is very bad or a relief (CARE, RELIEF), and
// - tells the voice which feeling a sentence carries (moodOf).
// Every sentence is fixed here, so each is true of the moment it is used in, and each is recorded once.
import { FACT, LINES, SAY, UPDATE, URGENT, isUrgent } from './facts.js';

// The same moment in different words. The first is the line the rest of the code uses.
const WAYS = {
  asking: ['ایک لمحہ۔', 'جی، ایک لمحہ دیجیے۔', 'ذرا میرے ساتھ رہیے۔'], // before "I'm asking them whether…"
  news: [UPDATE, 'انہوں نے ابھی بتایا ہے۔', 'سنیے، ایک نئی بات ہے۔'],
  asked: [LINES.asked, 'میں نے یہ سوال ان کے فون پر بھیج دیا ہے۔ بس ایک لمحہ۔', 'جی، پوچھ رہا ہوں۔ ذرا لائن پر رہیے۔'],
  noAnswer: [LINES.noAnswer, 'اس کا جواب ابھی نہیں آیا۔ آپ کچھ اور پوچھ لیجیے، میں ان کے ساتھ ہوں۔'],
  thanks: [LINES.thanks, 'بڑی مہربانی آپ کی۔ میں یہیں ہوں۔'],
  repeat: [LINES.repeat, 'معاف کیجیے، آواز صاف نہیں آئی۔ ایک بار پھر بتائیے۔'],
};
const ASKING = 'ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ ';
const ASKING_AFTER = 'میں ان سے پوچھ رہا ہوں کہ ';

// Very bad news, told while nobody has sent help yet: a plea that fits it. Never how the person feels.
const CARE = {
  breathing: { no: 'براہ کرم جلدی کیجیے، ایک ایک لمحہ قیمتی ہے۔' },
  conscious: { no: 'مجھے ان کی بہت فکر ہے۔ براہ کرم جلدی کیجیے۔' },
  bleeding: { yes: 'براہ کرم جلد از جلد مدد بھیجیے۔' },
  attacker_near: { yes: 'براہ کرم جلدی کیجیے، انہیں اکیلا نہ چھوڑیے۔' },
};
// An answer anyone would be glad to hear, when nothing else that is known is life-threatening.
const RELIEF = 'اللہ کا شکر ہے۔';
const GOOD = { breathing: 'yes', conscious: 'yes', attacker_near: 'no', safe_place: 'yes', injured: 'no' };

const spoken = ({ log }) => log.filter(({ who }) => who === 'ai').map(({ text }) => text);
// The next way of saying it: in turn, so no line comes twice in a row.
const next = (state, name) => {
  const used = spoken(state).filter((text) => WAYS[name].some((way) => text.includes(way))).length;
  return WAYS[name][used % WAYS[name].length];
};

// say: what composeReply or a tap gave. tapped: the slot just answered, when this tells it.
export function natural(state, say, { tapped = null } = {}) {
  if (say.includes(LINES.intro)) return say; // the opening is always the same, and recorded while it rings
  let text = say;
  if (text.includes(ASKING)) text = text.replace(ASKING, `${next(state, 'asking')} ${ASKING_AFTER}`);
  for (const name of ['asked', 'noAnswer', 'thanks', 'repeat'])
    if (text.includes(WAYS[name][0])) text = text.replace(WAYS[name][0], next(state, name));
  // "They have just said" only before something they tapped: an alarm or a lost phone is not their word.
  if (tapped && text.startsWith(UPDATE)) text = text.replace(UPDATE, next(state, 'news'));
  if (!tapped) return text;

  const value = state.facts[tapped];
  const before = spoken(state).join(' ');
  const care = CARE[tapped]?.[value];
  if (care && state.status !== 'approved' && !before.includes(care)) return `${text} ${care}`;
  const danger = Object.entries(state.facts).some(([slot, v]) => isUrgent(slot, v));
  if (GOOD[tapped] === value && !danger && !before.includes(RELIEF)) return `${RELIEF} ${text}`;
  return text;
}

// The feeling in the voice for a sentence, or null for a plain one. By the exact sentence, so each has one
// recording. ai/voice.js turns it into what each voice service understands.
const URGENT_FACTS = Object.entries(FACT).flatMap(([slot, values]) =>
  Object.entries(values)
    .filter(([value]) => isUrgent(slot, value))
    .map(([, line]) => line),
);
const MOODS = new Map([
  ...[URGENT, ...URGENT_FACTS, LINES.quiet, LINES.phoneLost].map((line) => [line, 'urgent']),
  ...[...Object.values(CARE).flatMap(Object.values), LINES.plea, SAY.real].map((line) => [line, 'worried']),
  ...[...WAYS.thanks, SAY.grateful, SAY.goodbye, LINES.approved, RELIEF].map((line) => [line, 'warm']),
  ...[...WAYS.asking, ...WAYS.asked, ...WAYS.noAnswer, ...WAYS.repeat, SAY.patience, SAY.cannot_speak].map((line) => [
    line,
    'gentle',
  ]),
]);
export const moodOf = (line) => MOODS.get(line) ?? null;

// Said here and nowhere else.
export const mannerLines = () => [
  ...new Set([...Object.values(WAYS).flat(), ...Object.values(CARE).flatMap(Object.values), RELIEF]),
];
// What the voice records before a call: "One moment, I'm asking them whether…" is spoken in two parts (natural).
export const toRecord = (lines) => [
  ...new Set([...lines.map((line) => line.replace(ASKING, ASKING_AFTER)), ...mannerLines()]),
];
