// How it is said. The same words in the same tone every time sound like a machine, and nobody hurries for one.
// - After news that can kill, one plea that fits it, once, and not when help is already approved.
// - Said again, a line comes in other words.
// - The voice is told how each sentence feels, so it rises and falls like a person's (moodOf, used by ai/voice.js).
// It never adds a fact, and never says how the person feels: nobody tapped that. Every sentence is fixed here.
import { FACT, LINES, SAY, SOURCE, URGENT, isUrgent } from './facts.js';

const PLEAS = {
  breathing: { no: 'خدارا جلدی کیجیے، ایک ایک لمحہ قیمتی ہے!' },
  conscious: { no: 'براہ کرم دیر نہ کیجیے، ابھی مدد بھیجیے!' },
  bleeding: { yes: 'براہ کرم جتنی جلدی ہو سکے مدد بھیجیے!' },
  attacker_near: { yes: 'براہ کرم فوراً کسی کو بھیجیے!' },
};
// The first is the line the rest of the code uses. Each is true whenever that one is.
const WAYS = [
  [LINES.asked, 'میں ان سے پوچھ رہا ہوں۔ بس ایک لمحہ۔', 'یہ سوال ان کے فون پر ہے۔ جواب ملتے ہی بتاتا ہوں۔'],
  [LINES.noAnswer, 'اس کا جواب ابھی نہیں آیا۔ براہ کرم لائن پر رہیے۔'],
  [LINES.onScreen, 'جی، میں نے آپ کی بات ان کے فون پر دکھا دی ہے۔'],
  [LINES.thanks, 'بہت مہربانی آپ کی۔ میں یہیں ہوں۔'],
];
export const mannerLines = () => [...Object.values(PLEAS).flatMap(Object.values), ...WAYS.flat()];

const said = ({ log }) => log.filter(({ who }) => who === 'ai').map(({ text }) => text);

export function natural(state, say) {
  if (say.includes(LINES.intro)) return say; // the opening ends with its own plea, and is recorded while it rings
  const before = said(state);
  let text = say;
  for (const ways of WAYS) {
    if (!text.includes(ways[0])) continue;
    const used = before.filter((line) => ways.some((way) => line.includes(way))).length;
    text = text.replace(ways[0], ways[used % ways.length]);
  }
  // Only news just tapped (it starts with URGENT), not a fact the operator asked to hear again.
  if (!text.startsWith(URGENT) || state.status === 'approved') return text;
  for (const [slot, pleas] of Object.entries(PLEAS)) {
    const value = state.facts[slot];
    const plea = pleas[value];
    if (plea && text.includes(FACT[slot][value]) && !before.some((line) => line.includes(plea)))
      return `${text} ${plea}`;
  }
  return text;
}

const URGENT_FACTS = Object.entries(FACT).flatMap(([slot, values]) =>
  Object.keys(values)
    .filter((value) => isUrgent(slot, value))
    .map((value) => values[value]),
);
// Good news is told with relief.
const GOOD = [FACT.breathing.yes, FACT.conscious.yes, FACT.safe_place.yes, FACT.attacker_near.no];
// Bad news is told low and serious, as someone who cares would tell it.
const GRAVE = [
  ...[FACT.emergency_type, FACT.medical_kind, FACT.accident_kind, FACT.danger_kind].flatMap(Object.values),
  ...[FACT.trapped.yes, FACT.injured.yes, FACT.safe_place.no],
  ...[FACT.weapon.knife, FACT.weapon.gun, FACT.weapon.other],
];
// "One moment, I am asking them whether…": one sentence, whatever is asked.
const ASKING_THEM = /^ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ [^۔؟!]+۔$/;
const MOODS = new Map([
  ...GRAVE.map((line) => [line, 'grave']),
  ...[...GOOD, LINES.touching, LINES.phoneBack].map((line) => [line, 'relieved']),
  ...[URGENT, ...URGENT_FACTS].map((line) => [line, 'urgent']),
  ...Object.values(PLEAS)
    .flatMap(Object.values)
    .map((line) => [line, 'pleading']),
  ...[
    LINES.intro,
    LINES.plea,
    LINES.quiet,
    LINES.stillQuiet,
    LINES.phoneLost,
    LINES.offline,
    LINES.doNotCall,
    SAY.real,
  ].map((line) => [line, 'worried']),
  // All that the agent says about itself and the call, and what the person did with a message.
  ...[
    ...Object.values(SAY),
    ...Object.values(SOURCE),
    LINES.ai,
    LINES.aiAgain,
    LINES.wait,
    LINES.messageRead,
    ...WAYS.flat(),
  ]
    .filter((line) => line !== SAY.real)
    .map((line) => [line, 'warm']),
  [LINES.other, 'gentle'], // the acting voice said چن کر (choosing) like سن کر (hearing)
]);
// Urgent news is never on one height: "listen now" is high, the fact after it low and firm, the plea highest.
// A fact said without "listen now" before it keeps the urgent tone, or it would sound like small news.
export const urgentNews = () => URGENT_FACTS.map((fact) => `${URGENT} ${fact}`);
// The feeling of one of the lines above, or null for a plain one: a floor or a count
// must only be clear, and a guess must not sound like news.
// reply: everything that is said with it.
export function moodOf(line, reply = line) {
  if (reply !== line && reply.startsWith(URGENT) && URGENT_FACTS.includes(line)) return 'firm';
  return MOODS.get(line) ?? (ASKING_THEM.test(line) ? 'gentle' : null);
}
