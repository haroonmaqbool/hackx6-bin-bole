// What to ask next, from the answers so far and the question book. Offered to the operator as buttons, and
// asked by the app itself when the AI cannot be reached to choose.
import { QUESTIONS, fits } from './facts.js';
import { BOOK, LEADS_TO, USUAL } from './scenarios.js';
import { ASKING } from './safety-gate.js';
import { passOn } from './call.js';

export const screenOf = (slot) => {
  const { question, icons, answers, options = [] } = BOOK[slot];
  return { question, icons, answers, options };
};

// Someone tapping pictures for themselves is awake, and nobody gives CPR to someone who is.
const pointless = ({ facts }, slot) =>
  (slot === 'conscious' && facts.patient === 'me') ||
  (['moving', 'cpr'].includes(slot) && (facts.patient === 'me' || facts.conscious === 'yes')) ||
  (slot === 'hurt_count' && facts.injured === 'no');

function useful(state) {
  const { facts, asks, pending, skipped, answers, asked, message, own } = state;
  const shown = new Set([
    ...asked,
    ...answers.map((a) => a.question),
    ...own.map((q) => q.question),
    ...(message?.lines ?? []),
  ]);
  const open = (slot) =>
    Object.hasOwn(BOOK, slot)
      ? !shown.has(BOOK[slot].question)
      : fits(slot, facts.emergency_type) &&
        !Object.hasOwn(facts, slot) &&
        ![pending, ...asks, ...skipped].includes(slot);
  // The newest answer first: what it raises is what matters now.
  const raised = Object.entries(facts)
    .reverse()
    .flatMap(([slot, value]) => LEADS_TO[slot]?.[value] ?? []);
  return [...new Set([...raised, ...(USUAL[facts.emergency_type] ?? [])])].filter(
    (slot) => open(slot) && !pointless(state, slot),
  );
}

// Buttons on the operator's desk: { slot, text }.
const MOST_SUGGESTIONS = 5;
export const suggestions = (state) =>
  useful(state)
    .slice(0, MOST_SUGGESTIONS)
    .map((slot) => ({ slot, text: BOOK[slot]?.question ?? `${ASKING[slot]}؟` }));

// The same choice the AI makes (followUps in ai/claude.js), without it: for planQuestions.
const MOST_AT_ONCE = 2;
export function nextFromBook(state) {
  const slots = useful(state).slice(0, MOST_AT_ONCE);
  return {
    ask: slots.filter((slot) => Object.hasOwn(QUESTIONS, slot)),
    own: slots.filter((slot) => Object.hasOwn(BOOK, slot)).map(screenOf),
  };
}

// The operator asked these questions of the book. The first goes on the phone now, in the operator's own words
// if they asked only that; the others wait for a free screen.
export function askFromBook(state, slots, words) {
  const [first, ...rest] = slots.map(screenOf);
  if (!first) return;
  const theirs = words && !rest.length && /[\u0600-\u06ff]/.test(words); // Roman Urdu would be read out badly
  passOn(state, theirs ? words : first.question, first);
  state.own.push(...rest);
}
