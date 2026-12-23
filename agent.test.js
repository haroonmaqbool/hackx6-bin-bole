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
const shows = (state, name) => agent.screenLine(state).icons.includes(name);
for (const status of ['ringing', 'active', 'rejected']) assert.ok(!shows(call(fire, status), 'ambulance'), status);
assert.ok(shows(call(fire, 'approved'), 'ambulance'));
assert.ok(shows(call(fire), 'door'));
assert.ok(!shows(call({ ...fire, trapped: 'yes' }), 'door'));
console.log('gate ok');

// --- Location: never invented, the user's pin beats GPS, and the operator hears about changes.
{
  const home = { lat: 31.5204, lng: 74.3587 }, near = { lat: 31.52041, lng: 74.35871 }, away = { lat: 31.5304, lng: 74.3587 };
  const s = call(fire, 'ringing');
  assert.deepEqual(agent.setLocation(s, { ...home, accuracy: 30 }), []); // silent before pickup
  assert.deepEqual(s.location, { ...home, accuracy: 30, confirmed: false });
  assert.ok(intro(s).includes(LINES.locationGps)); // says it is not confirmed yet

  s.status = 'active';
  assert.deepEqual(agent.setLocation(s, { ...near, accuracy: 10 }), []); // a sharper GPS fix is not news
  assert.ok(agent.setLocation(s, { ...near, confirmed: true }).includes(LINES.location)); // confirming is
  assert.ok(agent.composeReply(s, { talk: '', facts: [], ask: null, slot: 'location' }).say.includes(LINES.location));
  assert.deepEqual(agent.setLocation(s, { ...away, accuracy: 5 }), []); // GPS can't move a confirmed pin
  assert.equal(s.location.lat, near.lat);
  assert.ok(agent.setLocation(s, { ...away, confirmed: true }).includes(LINES.locationMoved));
  assert.equal(s.location.lat, away.lat);

  for (const bad of [{ lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: '31', lng: 74 }, { lat: NaN, lng: 74 }, {}]) assert.throws(() => agent.setLocation(s, bad));
  assert.equal(s.location.lat, away.lat); // a bad one changes nothing

  const late = call(fire); // GPS arrives after the operator picked up
  assert.ok(agent.setLocation(late, home).includes(LINES.locationGps));
}
// The (simulated) ambulance sets off only once a human approved and there is somewhere to go.
{
  const s = call(fire);
  agent.sendHelp(s, 1000);
  assert.equal(s.help, null);
  s.status = 'approved';
  agent.sendHelp(s, 1000);
  assert.equal(s.help, null);
  agent.setLocation(s, { lat: 31.5204, lng: 74.3587, confirmed: true });
  agent.sendHelp(s, 2000);
  assert.equal(s.help.startedAt, 2000);
  agent.sendHelp(s, 9000);
  assert.equal(s.help.startedAt, 2000); // approving twice doesn't restart it
}
console.log('location ok');

// --- Questions: asked early, one at a time, never swapped under the user's finger, never lost.
{
  const start = (kind) => { const s = newState(); tap(s, 'emergency_type', kind); s.status = 'ringing'; agent.nextQuestion(s); return s; };
  // Medical: the app asks the dispatcher's first questions while the phone is still ringing.
  const s = start('medical');
  assert.equal(s.pending, 'patient');
  assert.deepEqual(tap(s, 'patient', 'other').say, []); // silent before pickup
  assert.equal(s.pending, 'conscious');
  tap(s, 'conscious', 'no');
  assert.equal(s.pending, 'breathing');
  // The opening gives life-threatening facts before the others.
  const order = intro(s);
  assert.ok(order.findIndex((l) => l.includes('بے ہوش')) < order.findIndex((l) => l.includes('کسی اور')));

  // The operator asks something else: it waits its turn, then comes before the app's own questions.
  s.status = 'active';
  agent.answer(s, 'floor');
  assert.equal(s.pending, 'breathing');
  agent.answer(s, 'people_count');
  // "Don't know" to the app's own question says nothing.
  assert.deepEqual(agent.skip(s), []);
  assert.equal(s.pending, 'floor');
  // Answering the operator is a plain answer; the next one they asked is not lost.
  assert.deepEqual(tap(s, 'floor', '2').say, ['وہ دوسری منزل پر ہیں۔']);
  assert.equal(s.pending, 'people_count');
  // "Don't know" to the operator's question is reported.
  assert.deepEqual(agent.skip(s), [LINES.noAnswer]);
  assert.equal(s.pending, 'bleeding');
  // The app's own question, answered mid-call: news, and urgent if life-threatening.
  const b = tap(s, 'bleeding', 'yes');
  assert.ok(b.urgent && b.say.length === 2);
  assert.equal(s.pending, null);
  // Skipped before, but now the operator asks: ask the user again.
  agent.answer(s, 'breathing');
  assert.equal(s.pending, 'breathing');

  // Get out or stay hidden first: nothing pops up on its own.
  assert.equal(start('fire').pending, null);
  assert.equal(start('violence').pending, null);
  assert.equal(agent.skip(start('fire')).length, 0);
}
// "Unconscious?" is now asked properly, and never answered without a tap.
{
  const r = agent.composeReply(call({ emergency_type: 'medical' }), { talk: 'میں ان سے پوچھ رہا ہوں کہ کیا وہ بے ہوش ہیں۔', facts: [], ask: 'conscious', slot: 'conscious' });
  assert.equal(r.ask, 'conscious');
  assert.equal(r.blocked, null);
  assert.ok(agent.composeReply(call({ emergency_type: 'medical' }), { talk: 'میں پوچھ رہا ہوں، وہ بے ہوش ہیں۔', facts: [], ask: 'conscious', slot: 'conscious' }).blocked);
}
// Every question has everything it needs to be asked and spoken.
for (const [slot, values] of Object.entries(agent.QUESTIONS)) {
  assert.equal(agent.composeReply(call(fire), { talk: '', facts: [], ask: slot, slot }).ask, slot);
  for (const v of values) assert.ok(tap(call(fire), slot, v).say.length, `${slot}=${v}`);
}
console.log('questions ok');
