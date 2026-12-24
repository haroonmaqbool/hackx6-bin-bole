// A second look at the AI's plan, before anything is said. The AI is right nearly always; these are the slips
// seen in real test calls, each caught by the operator's own words (ai/offline.js):
// - "the police have left, goodbye" answered politely, and never shown to the person;
// - "has the bleeding stopped?" taken for a new question, when it asks if a known answer still holds;
// - giving up ("I couldn't hear you", "I don't know") on a question that has its pictures ready;
// - "what is the car's number?" answered with something else they had answered;
// - "how many men broke in?" taken for "how many people are there?".
// It can only change what is asked, never what is known.
import { BOOK, canChange, fits, known } from '../agent/index.js';
import { isYesOrNo, meantForThem, offlinePlan } from './offline.js';

const GAVE_UP = ['unclear', 'unknown', 'cannot_ask', 'none'];
const NARROWER = {
  people_count: ['attacker_count', 'hurt_count', 'vehicles_count'],
  floor: ['storeys'],
  bleeding: ['wound_where'],
  trapped: ['under_vehicle', 'choking'],
};
const STILL_SO = /\b(ab|abhi|ruk|ruka|band|still|now|stopped|better)\b|(^| )(اب|ابھی|رک|رکا|بند)( |$)/i;

export function secondLook(plan, state) {
  const { heard: text, slot, say } = plan;
  const lists = offlinePlan(text);
  // A name or a number plate can only be typed: no earlier answer is the answer to that.
  if (lists.say === 'cannot_ask' && say !== 'cannot_ask')
    return { ...plan, slot: 'other', say: 'cannot_ask', facts: [], ask: [], recall: [], repeat: false };
  // "I couldn't hear you", and then the answer: only the answer.
  if (['unclear', 'unknown'].includes(say) && (plan.recall?.length || plan.ask.length || plan.facts.length))
    return secondLook({ ...plan, say: 'none' }, state);
  // Impatience is for the agent to take. A frightened person must not find it on their phone.
  if (lists.say === 'patience' && ['instruction', 'custom', 'statement'].includes(slot))
    return { ...plan, slot: 'other', say: 'patience', facts: [], ask: [] };
  if (slot === 'statement') return meantForThem(text) ? { ...plan, slot: 'instruction' } : plan;
  if (plan.recall?.length || plan.repeat) return plan;

  const again = slot === 'custom' && plan.facts.find((fact) => canChange(fact) && known(state, fact));
  if (again && STILL_SO.test(text)) return { ...plan, slot: again, ask: [again], recheck: true };

  const ready = lists.ask.filter((name) => fits(name, state.facts.emergency_type));
  // "I'll ask them" is the whole answer: only a fact they asked for in the same breath goes with it.
  if (['custom', 'instruction'].includes(slot))
    plan = { ...plan, facts: plan.facts.filter((fact) => lists.ask.includes(fact)) };
  // Asked in the book's words before: the answer is told again.
  const told = lists.book
    .map((name) => state.answers.findIndex((a) => a.question === BOOK[name].question) + 1)
    .filter(Boolean);

  if (slot === 'other' && GAVE_UP.includes(say) && !plan.ask.length) {
    if (told.length) return { ...plan, say: 'none', recall: told };
    // "Their name and age?": the name still gets its "I can't ask that".
    if (say === 'cannot_ask') return ready.length ? { ...plan, ask: ready } : plan;
    if (lists.book.length || ready.length)
      return { ...plan, say: 'none', slot: ready[0] ?? 'custom', ask: ready, book: lists.book };
    if (say !== 'unknown' && isYesOrNo(text))
      return { ...plan, say: 'none', slot: 'custom', show: { answers: 'yes_no' } };
    return plan;
  }

  const wide = [slot, ...plan.ask].find((name) => NARROWER[name]?.some((narrow) => lists.book.includes(narrow)));
  if (!wide || lists.ask.includes(wide)) return plan;
  const ask = plan.ask.filter((name) => name !== wide);
  const facts = plan.facts.filter((name) => name !== wide);
  if (told.length) return { ...plan, slot: 'other', ask, facts, recall: told };
  return { ...plan, slot: ask[0] ?? 'custom', ask, facts, book: lists.book };
}
