// Run: npm test. Checks the rule that matters: nothing unconfirmed is ever said.
import assert from 'node:assert/strict';
import { newState, answer, tap, intro, allLines, LINES } from './agent.js';

const s = newState();
s.facts.emergency_type = 'fire';
s.status = 'ringing';

// A tap before pickup is silent, then included in the intro.
assert.deepEqual(tap(s, 'floor', '2').say, []);
assert.ok(intro(s).some((l) => l.includes('دوسری منزل')));
s.status = 'active';

// Known fact: answered. Unknown fact: never guessed; the user is asked.
assert.ok(answer(s, 'floor').say[0].includes('دوسری منزل'));
const a = answer(s, 'people_count');
assert.deepEqual(a, { say: [LINES.wait], ask: 'people_count' });
assert.equal(s.pending, 'people_count');

// The answer tap clears the question and is spoken plainly.
const t = tap(s, 'people_count', '3');
assert.equal(s.pending, null);
assert.ok(t.say[0].includes('تین لوگ') && !t.urgent);

// "Can't breathe" interrupts.
const u = tap(s, 'breathing', 'no');
assert.ok(u.urgent && u.say[0] === 'ضروری اطلاع۔' && u.say[1].includes('سانس'));

// Things the user can't be asked get a fixed refusal, not an invented answer.
assert.deepEqual(answer(s, 'other').say, [LINES.other]);

// Bad input from the browser is rejected.
assert.throws(() => tap(s, 'floor', '99'));
assert.throws(() => tap(s, 'injured', 'maybe'));

// Every sentence produced above is one the voice can pre-record.
const all = new Set(allLines());
for (const line of [...intro(s), ...t.say, ...u.say, LINES.wait]) assert.ok(all.has(line), line);

console.log('agent ok');
