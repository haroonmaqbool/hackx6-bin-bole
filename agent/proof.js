// The Proof (/proof): each fact the AI spoke beside the tap it came from, and what the safety check stopped.
// Only what that page shows leaves here: no coordinates, no photo, no links.
import { valueOf } from './call.js';

const GPS_ONLY = /تصدیق نہیں/; // the sentence itself says that they had not confirmed the place
const CHANGED = / \(was .+\)$/;

// Why the safety check stopped the AI's own words (checkTalk in safety-gate.js), for people in the room.
const reasonOf = (why = '') =>
  why === 'only a yes'
    ? 'It agreed to something that nobody tapped'
    : why === 'no words'
      ? 'There was nothing in it to say'
      : 'It is not on the list of allowed sentences';

// The line of the log that a fact came from, or undefined. at: where the sentence is in the log.
function tapBehind(log, at, { slot, value, question }) {
  const taps = log.map((line, i) => ({ ...line, i })).filter(({ who }) => who === 'user');
  const before = taps.filter(({ i }) => i < at).reverse(); // the newest first
  if (question) return before.find(({ text }) => text.startsWith(`answer to "${question}": `));
  if (slot === 'location') return before.find(({ text }) => text === 'location confirmed on the map');
  const says = ({ text }) => {
    if (slot === 'emergency_type' && text.match(/^emergency: (\w+)/)?.[1] === value) return true;
    return text.replace(CHANGED, '') === `${slot}: ${value}`;
  };
  const isAbout = ({ text }) =>
    text.startsWith(`${slot}: `) || (slot === 'emergency_type' && text.startsWith('emergency: '));
  const last = before.find(isAbout);
  if (last && says(last)) return last;
  // A corrected answer counts at once, but its line is written a moment later, when they have stopped changing it.
  return taps.find((line) => line.i > at && CHANGED.test(line.text) && says(line));
}

// call.log: each line with at, when it was written, and said, the answers in a spoken line with their values at that
// moment, by slot or by number (factsNow in server.js). times: when the operator began to hear what happened (what), and when the desk had the place (where).
export function proof(call, times = {}, now = Date.now()) {
  if (!call.id || call.status === 'idle') return { id: null, rows: [] };
  const after = (at) => (at ? Math.max(0, (at - call.startedAt) / 1000) : null);
  const rows = [];
  const shown = new Set();
  const counts = { facts: 0, traced: 0, stopped: 0, other: 0 };
  call.log.forEach((line, i) => {
    if (line.who === 'gate') {
      counts.stopped += 1;
      return rows.push({ stopped: true, text: line.text, reason: reasonOf(line.why), at: after(line.at) });
    }
    if (line.who !== 'ai' || line.unsaid) return;
    const said = Object.entries(line.said ?? {})
      .filter(([, value]) => value != null) // "they don't know" states nothing
      .map(([key, value]) => {
        const question = key in call.facts ? undefined : call.answers[key]?.question;
        return question ? { question, value } : { slot: key, value };
      });
    if (line.from?.includes('location')) said.push({ slot: 'location', gps: GPS_ONLY.test(line.text) });
    if (!said.length) return void (counts.other += 1);
    // A fact that is told again is shown once.
    const fresh = said.filter((fact) => !shown.has(JSON.stringify(fact)));
    if (!fresh.length) return;
    const facts = fresh.map((fact) => {
      shown.add(JSON.stringify(fact));
      const tap = fact.gps ? null : tapBehind(call.log, i, fact);
      const traced = Boolean(fact.gps || tap); // the phone's own GPS is no tap, and the page says so
      counts.facts += 1;
      if (traced) counts.traced += 1;
      return { ...fact, traced, at: after(tap?.at) };
    });
    rows.push({ text: line.text, facts, at: after(line.at) });
  });
  const known = times.what && times.where ? Math.max(times.what, times.where) : null;
  return {
    id: call.id,
    kind: valueOf(call, 'emergency_type'),
    answered: Boolean(call.answeredAt),
    elapsed: after(now),
    seconds: after(known),
    counts,
    rows,
  };
}
