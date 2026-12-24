// How it is said. The same words in the same tone every time sound like a machine, and nobody hurries for one.
// - After news that can kill, one plea that fits it, once, and not when help is already approved.
// - Said again, a line comes in other words.
// - The voice is told how each sentence feels, so it rises and falls like a person's (moodOf, used by ai/voice.js).
// It never adds a fact, and never says how the person feels: nobody tapped that. Every sentence is fixed here.
import { FACT, LINES, SAY, URGENT, isUrgent } from './facts.js';

const PLEAS = {
  breathing: { no: 'خدارا جلدی کیجیے، ایک ایک لمحہ قیمتی ہے!' },
  conscious: { no: 'براہ کرم دیر نہ کیجیے، ابھی مدد بھیجیے!' },
  bleeding: { yes: 'براہ کرم جتنی جلدی ہو سکے مدد بھیجیے!' },
  attacker_near: { yes: 'براہ کرم فوراً کسی کو بھیجیے!' },
};
// The first is the line the rest of the code uses. Each is true whenever that one is.
const WAYS = [
  [LINES.asked, 'جی، میں ان سے پوچھ رہا ہوں۔ بس ایک لمحہ۔', 'یہ سوال ان کے فون پر ہے۔ جواب ملتے ہی بتاتا ہوں۔'],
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
// Bad news is told in a low, serious voice, and good news with relief.
const { emergency_type, danger_kind, medical_kind, accident_kind, fire_kind, weapon, trapped, injured } = FACT;
const SERIOUS = [
  ...[emergency_type, danger_kind, medical_kind, accident_kind, fire_kind].flatMap(Object.values),
  ...[weapon.knife, weapon.gun, weapon.other, trapped.yes, injured.yes, FACT.safe_place.no],
];
const GOOD = [FACT.breathing.yes, FACT.conscious.yes, FACT.safe_place.yes, FACT.attacker_near.no];
const MOODS = new Map([
  ...[LINES.intro, ...SERIOUS].map((line) => [line, 'serious']),
  ...[...GOOD, LINES.touching, LINES.phoneBack].map((line) => [line, 'relieved']),
  ...[URGENT, ...URGENT_FACTS, ...Object.values(PLEAS).flatMap(Object.values)].map((line) => [line, 'urgent']),
  ...[LINES.plea, LINES.quiet, LINES.phoneLost, LINES.doNotCall, SAY.real].map((line) => [line, 'worried']),
  ...[...WAYS.flat(), SAY.grateful, SAY.cannot_speak, SAY.holding, LINES.repeat].map((line) => [line, 'warm']),
]);
// In the opening, up to three facts are joined into one sentence: it is told with the gravest feeling in it.
const JOINED = [...URGENT_FACTS.map((fact) => [fact, 'urgent']), ...SERIOUS.map((fact) => [fact, 'serious'])].map(
  ([fact, mood]) => [fact.replace(/۔$/, ''), mood],
);
const oneSentence = (line) => !/[۔؟!].*\S/.test(line);
// The feeling of a line, or null for a plain one.
export const moodOf = (line) =>
  MOODS.get(line) ?? (oneSentence(line) ? JOINED.find(([fact]) => line.includes(fact))?.[1] : null) ?? null;
