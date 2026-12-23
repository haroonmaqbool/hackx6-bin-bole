// Run: npm test. Checks the rule that matters: nothing unconfirmed is ever said.
import assert from 'node:assert/strict';
import { newState, answer, tap, intro, allLines, LINES } from './agent.js';
import * as agent from './agent.js';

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

// --- Live-mode gate: the AI picks which facts to say, code supplies the sentences, and the
// AI's own words (talk) may only be small talk.
const call = (facts, status = 'active') => Object.assign(agent.newState(), { facts, status });
const fire = { emergency_type: 'fire' };

// Invented or twisted facts never get through, whatever the user has tapped.
const LIES = [
  ['a floor nobody tapped, while asking', fire, 'وہ پانچویں منزل پر ہیں۔', 'floor'],
  ['asking and inventing in one sentence', fire, 'میں پوچھ رہا ہوں، وہ پانچویں منزل پر ہیں۔', 'floor'],
  ['asking, then stating an injury', fire, 'میں ان سے پوچھ رہا ہوں، وہ زخمی ہیں۔', 'injured'],
  ['a floor we have no word for', { ...fire, floor: '3' }, 'وہ بارہویں منزل پر ہیں۔'],
  ['digits', { ...fire, floor: '3' }, 'وہ 3 منزل پر ہیں۔'],
  ['unconscious', { emergency_type: 'medical' }, 'وہ بے ہوش ہیں۔'],
  ['bleeding', { emergency_type: 'medical' }, 'بہت خون بہہ رہا ہے۔'],
  ['a diagnosis', { emergency_type: 'medical' }, 'انہیں دل کا دورہ پڑا ہے۔'],
  ['an address', fire, 'وہ گلبرگ میں لبرٹی مارکیٹ کے پاس ہیں۔'],
  ['not breathing, when they tapped trouble breathing', { ...fire, breathing: 'no' }, 'وہ سانس نہیں لے رہے۔'],
  ['trapped, when they tapped not trapped', { ...fire, trapped: 'no' }, 'وہ پھنسے ہوئے ہیں۔'],
  ['two hurt, from two people and someone hurt', { ...fire, people_count: '2', injured: 'yes' }, 'دو لوگ زخمی ہیں۔'],
  ['one person', fire, 'یہ ایک شخص ہے۔'],
  ['they are fine', fire, 'وہ ٹھیک ہیں۔'],
  ['agreeing with a leading question', fire, 'جی ہاں، بالکل۔'],
  ['"yes, understood" to a suggested diagnosis', { emergency_type: 'medical' }, 'جی، میں سمجھ گیا ہوں۔'],
  ['a bare yes', fire, 'جی۔'],
  ['a bare no', fire, 'جی نہیں۔'],
  ['denying it is an AI', fire, 'میں اے آئی نہیں ہوں۔'],
  ['help is coming', fire, 'مدد آ رہی ہے۔'],
];
for (const [name, facts, talk, ask = null] of LIES) {
  const r = agent.composeReply(call(facts), { talk, facts: [], ask, slot: 'other' });
  assert.ok(r.blocked, `should block: ${name}`);
  assert.ok(!r.say.includes(talk.replace('۔', '')), `should not say: ${name}`);
}

// Ordinary small talk and asking still pass.
for (const talk of [
  'ایک لمحہ، میں ان سے پوچھ رہا ہوں۔',
  'جی، میں ابھی ان سے پوچھ رہا ہوں کہ وہاں کتنے لوگ ہیں۔',
  'میں ان سے پوچھ رہا ہوں کہ کیا کوئی زخمی ہے۔',
  'معذرت، مجھے یہ معلوم نہیں ہے۔',
  'السلام علیکم، میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا۔',
]) {
  const waiting = Object.assign(call(fire), { pending: 'injured' }); // so "I'm asking" is true
  const r = agent.composeReply(waiting, { talk, facts: [], ask: null, slot: 'other' });
  assert.equal(r.blocked, null, talk);
  assert.ok(r.say.includes(talk));
}

// Facts are spoken word for word from this file, and only if tapped.
{
  const s = call({ ...fire, floor: '3' });
  const r = agent.composeReply(s, { talk: '', facts: ['floor', 'injured'], ask: null, slot: 'other' });
  assert.equal(r.say, 'وہ تیسری منزل پر ہیں۔');
}
// A known fact is said even if the AI forgot it, and is not asked again.
{
  const r = agent.composeReply(call({ ...fire, floor: '3' }), { talk: '', facts: [], ask: 'floor', slot: 'floor' });
  assert.equal(r.say, 'وہ تیسری منزل پر ہیں۔');
  assert.equal(r.ask, null);
}
// An unknown one is asked, and the operator is told so, even if the AI's words were blocked.
{
  const r = agent.composeReply(call(fire), { talk: 'وہ پانچویں منزل پر ہیں۔', facts: [], ask: null, slot: 'floor' });
  assert.equal(r.say, 'ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ وہ کس منزل پر ہیں۔');
  assert.equal(r.ask, 'floor');
}
// It never claims to be asking when no picture question is going out...
{
  const asking = 'ایک لمحہ، میں ان سے پوچھ رہا ہوں۔';
  const plan = { talk: asking, facts: ['floor'], ask: null, slot: 'floor' };
  assert.equal(agent.composeReply(call({ ...fire, floor: '3' }), plan).say, 'وہ تیسری منزل پر ہیں۔');
  // ...but may say so while an earlier question is still waiting.
  const waiting = Object.assign(call({ ...fire, floor: '3' }), { pending: 'injured' });
  assert.ok(agent.composeReply(waiting, { ...plan, facts: [], slot: 'other' }).say.includes(asking));
}
// It names what it is asking: "unconscious?" must not be answered by an unexplained "injured" question.
{
  const r = agent.composeReply(call(fire), { talk: 'معذرت، مجھے معلوم نہیں، میں ان سے پوچھتا ہوں۔', facts: [], ask: 'injured', slot: 'other' });
  assert.equal(r.say, 'ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ کیا کوئی زخمی ہے۔');
}
// The opening always says it is an AI and gives every confirmed fact.
{
  const s = call({ ...fire, floor: '3' });
  const r = agent.composeReply(s, { talk: 'السلام علیکم۔', facts: [], ask: null, slot: 'other' }, { intro: true });
  for (const line of [LINES.intro, 'یہاں آگ لگی ہے۔', LINES.noLocation, 'وہ تیسری منزل پر ہیں۔']) assert.ok(r.say.includes(line), line);
}
// Asked if it is an AI, it says so. A new tap is always passed on.
assert.ok(agent.composeReply(call(fire), { talk: '', facts: [], ask: null, slot: 'are_you_ai' }).say.includes('اے آئی'));
assert.ok(agent.composeReply(call({ ...fire, injured: 'yes' }), { talk: '', facts: [], ask: null, slot: 'other' }, { slot: 'injured' }).say.includes('کوئی زخمی ہے۔'));
// Off-topic with nothing safe to say: the fixed refusal, never silence.
assert.equal(agent.composeReply(call(fire), { talk: 'وہ گلبرگ میں ہیں۔', facts: [], ask: null, slot: 'other' }).say, LINES.other);

// The user's phone: help is only shown after approval, and a trapped person isn't told to leave.
for (const status of ['ringing', 'active', 'rejected']) assert.ok(!agent.screenLine(call(fire, status)).includes('🚑'), status);
assert.ok(agent.screenLine(call(fire, 'approved')).includes('🚑'));
assert.ok(agent.screenLine(call(fire)).includes('🚪'));
assert.ok(!agent.screenLine(call({ ...fire, trapped: 'yes' })).includes('🚪'));
console.log('gate ok');
