// Who should be answered first when several people call at once. Fixed rules on what each person tapped: no AI, and
// nothing the camera or the microphone only guesses. It orders the line; the operator still chooses.
import { isUrgent } from './facts.js';

export const LONG_WAIT_MS = 5 * 60e3; // after this, a less urgent call counts as urgent

// Signs that someone may die within minutes, the fastest first. first: before the other critical calls.
const CRITICAL = [
  { why: 'Not breathing normally', first: true, when: (f) => isUrgent('breathing', f.breathing) },
  { why: 'Drowning', first: true, when: (f) => f.accident_kind === 'drowning' },
  { why: 'Not conscious', when: (f) => isUrgent('conscious', f.conscious) },
  { why: 'Heavy bleeding', when: (f) => isUrgent('bleeding', f.bleeding) },
  { why: 'Trapped in a fire', when: (f) => f.emergency_type === 'fire' && f.trapped === 'yes' },
  { why: 'Trapped in a collapsed building', when: (f) => f.accident_kind === 'collapse' && f.trapped === 'yes' },
  { why: 'Attacker near', when: (f) => isUrgent('attacker_near', f.attacker_near) },
  // A weapon, unless they said that the attacker is not near.
  { why: 'Gun', when: (f) => f.weapon === 'gun' && f.attacker_near !== 'no' },
  { why: 'Knife', when: (f) => f.weapon === 'knife' && f.attacker_near !== 'no' },
];

// A call is less urgent only when the answers say so. A question nobody answered is never taken as good news:
// the person may be unable to answer. A fire is never less urgent.
const CALM = {
  medical: (f) =>
    (f.conscious === 'yes' || f.patient === 'me') && // whoever taps pictures is awake
    f.breathing === 'yes' &&
    f.bleeding === 'no' &&
    [undefined, 'burn'].includes(f.medical_kind),
  accident: (f) => f.injured === 'no' && f.trapped === 'no',
  violence: (f) => f.attacker_near === 'no' && f.safe_place === 'yes' && f.injured !== 'yes',
};

// { level, why, rank }: why is shown to the operator, so nobody has to trust a number. rank: the lowest goes first.
export function urgencyOf({ facts, startedAt, wasDanger }, now) {
  const signs = CRITICAL.filter(({ when }) => when(facts));
  if (signs.length) return { level: 'critical', why: signs.map(({ why }) => why), rank: signs[0].first ? 0 : 1 };
  // "Danger" changed to something else: someone else may have the phone, so good news is not believed.
  if (wasDanger || !CALM[facts.emergency_type]?.(facts)) return { level: 'urgent', why: [], rank: 2 };
  if (now - startedAt >= LONG_WAIT_MS) return { level: 'urgent', why: ['Long wait'], rank: 2 };
  return { level: 'less', why: [], rank: 3 };
}

// The most urgent first. Of two alike, the one who has waited longer.
export const byNeed = (calls, now) =>
  calls
    .map((call) => ({ call, rank: urgencyOf(call, now).rank }))
    .sort((a, b) => a.rank - b.rank || a.call.startedAt - b.call.startedAt)
    .map(({ call }) => call);
