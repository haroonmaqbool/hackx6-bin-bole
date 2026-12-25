// Someone in panic pressed the wrong picture: what they can put right, and what the operator then knows.
// The server's part (one correction, told once) is in edge-cases.test.js.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as agent from '../agent/index.js';
import { callWith, fire } from './helpers.js';

const { CORRECTION, FACT, LINES } = agent;
const bare = (line) => line.replace(/۔$/, '');
const medical = { emergency_type: 'medical' };
const choice = { answers: 'choice', options: [{ icon: '🔴', label: 'سرخ' }, { icon: '⚫', label: 'کالا' }] }; // prettier-ignore

test('any answer can be changed, or taken back with "don\'t know", and is not asked again by itself', () => {
  const state = callWith({ ...medical, breathing: 'yes', medical_kind: 'chest' });
  assert.deepEqual(agent.tap(state, 'breathing', 'no').corrects, { breathing: 'yes' });
  assert.deepEqual(agent.tap(state, 'breathing', null).corrects, { breathing: 'no' });
  assert.equal(agent.valueOf(state, 'breathing'), null);
  assert.ok(!Object.hasOwn(state.facts, 'breathing'));
  assert.notEqual(state.pending, 'breathing');
  agent.askUser(state, 'breathing'); // the operator still may
  assert.ok(state.asks.includes('breathing'));
  assert.throws(() => agent.tap(state, 'bleeding', null)); // nothing to take back
  assert.throws(() => agent.tap(state, 'emergency_type', null)); // a call is always about something
});

test('a correction says what is true first, then what was said before', () => {
  const state = callWith({ ...medical, bleeding: 'no' });
  const line = agent.changeLine(state, 'bleeding', 'yes');
  assert.ok(line.startsWith(`${CORRECTION} ${FACT.bleeding.no}`));
  assert.ok(line.includes(bare(FACT.bleeding.yes)) && line.endsWith('وہ درست نہیں۔'));
  assert.deepEqual(agent.factsIn(state, line), ['bleeding']); // the old answer is quoted, not stated
});

test('news from the call screen is never told as a mistake: they may have fainted since', () => {
  const state = callWith({ ...medical, conscious: 'no' });
  const line = agent.changeLine(state, 'conscious', 'yes', { fixed: false });
  assert.ok(line.startsWith(FACT.conscious.no) && line.includes(bare(FACT.conscious.yes)));
  assert.ok(!line.includes(CORRECTION) && !line.includes('درست نہیں'));
});

test('an answer taken back is told as not known, not as its opposite', () => {
  const line = agent.changeLine(callWith({ ...medical }), 'breathing', 'yes');
  assert.ok(line.includes(bare(FACT.breathing.yes)) && line.includes('معلوم نہیں'));
  assert.ok(!line.includes(bare(FACT.breathing.no)));
});

test('another emergency: what belonged to the wrong one goes, what fits any call stays, and it comes back with it', () => {
  const state = callWith({ ...medical, medical_kind: 'chest', conscious: 'no' });
  state.asks = ['medical_kind'];
  state.photoAsks = ['medical_kind'];
  agent.tap(state, 'emergency_type', 'accident');
  assert.deepEqual(state.facts, { emergency_type: 'accident', conscious: 'no' });
  assert.equal(state.pending, null); // the operator leads: it is the first question they are offered
  assert.equal(agent.suggestions(state)[0].slot, 'accident_kind');
  assert.deepEqual([state.asks, state.photoAsks], [[], []]);
  assert.ok(!agent.confirmed(state).some((line) => line.startsWith('medical_kind'))); // nor may the AI say it
  const line = agent.changeLine(state, 'emergency_type', 'medical', { gone: { medical_kind: 'chest' } });
  assert.ok(line.includes(bare(FACT.medical_kind.chest))); // they heard "chest pain" too

  agent.tap(state, 'emergency_type', 'medical');
  assert.equal(state.facts.medical_kind, 'chest');
  assert.ok(agent.changeLine(state, 'emergency_type', 'accident').includes(FACT.medical_kind.chest));
});

test('leaving danger is told as changed, never as "that was not right": someone else may have the phone', () => {
  const state = callWith({ emergency_type: 'medical' });
  state.wasDanger = true;
  const line = agent.changeLine(state, 'emergency_type', 'violence', { gone: { weapon: 'gun' } });
  assert.ok(!line.includes('درست نہیں') && !line.includes(CORRECTION));
  assert.ok(line.includes(FACT.emergency_type.medical) && line.includes(bare(FACT.weapon.gun)));
  assert.ok(line.endsWith(LINES.doNotCall));
});

test("the AI's ideas that rested on the wrong answer are dropped, and it thinks again", () => {
  const state = callWith({ ...fire, trapped: 'yes' });
  agent.planQuestions(state, [], [{ question: 'کیا کمرے میں دھواں ہے؟' }, { question: 'کیا کھڑکی کھلتی ہے؟' }]);
  assert.equal(agent.suggestions(state).length, 2);
  agent.tap(state, 'trapped', 'no');
  assert.deepEqual([agent.suggestions(state), state.own], [[], []]);
  agent.tap(state, 'trapped', 'yes');
  assert.ok(agent.wantsPlan(state));
  agent.passOn(state, 'q?', { answers: 'yes_no' }); // the operator's question stays
  agent.tap(state, 'trapped', 'no');
  assert.equal(state.message.lines[0], 'q?');
});

test('a call that was ever a danger call stays silent, and the operator hears that it was one', () => {
  const state = callWith({ emergency_type: 'violence', weapon: 'gun' }, 'ringing');
  assert.ok(agent.staysSilent(state));
  agent.tap(state, 'emergency_type', 'medical');
  assert.ok(agent.staysSilent(state));
  assert.ok(!Object.hasOwn(state.facts, 'weapon'));
  for (const lines of [agent.situationParts(state), agent.openingFacts(state)])
    assert.ok(lines.includes(LINES.doNotCall) && lines.includes(LINES.wasDanger));
  assert.ok(agent.handover(state, 0).warnings[0].startsWith('Do not call'));
  assert.ok(!agent.staysSilent(callWith(medical)));
});

test('an answer on a screen of words can be changed, in its place', () => {
  const state = callWith({ ...medical });
  agent.passOn(state, 'rang?', choice);
  agent.reply(state, 0, { tapped: true });
  agent.passOn(state, 'dhuan?', { answers: 'yes_no' });
  agent.reply(state, 'yes', { tapped: true });
  assert.equal(state.last, 1);
  assert.equal(agent.changeAnswer(state, 0, 1, { question: 'rang?', label: 'کالا' }), 'سرخ'); // what it was
  assert.equal(agent.valueOf(state, 0), 'کالا');
  assert.ok(agent.recalled(state, [1])[0].includes('کالا')); // what the AI may tell again
  const line = agent.changeLine(state, 0, 'سرخ');
  assert.ok(line.startsWith(CORRECTION) && line.includes('rang?') && line.indexOf('کالا') < line.indexOf('سرخ'));
  assert.equal(state.last, 0);
  agent.changeAnswer(state, 1, null, { question: 'dhuan?' });
  assert.equal(agent.valueOf(state, 1), 'معلوم نہیں');
  for (const wrong of [
    [5, 'yes', {}],
    [1, 'yes', { question: 'rang?' }],
    [0, 0, { question: 'rang?', label: 'کالا' }],
  ])
    // prettier-ignore
    assert.throws(() => agent.changeAnswer(state, ...wrong));
});

test('the operator asks the same thing again: the new answer takes the place of the old one', () => {
  const state = callWith({ ...medical });
  for (const value of ['yes', 'no']) {
    agent.passOn(state, 'dhuan?', { answers: 'yes_no' });
    agent.reply(state, value, { tapped: true });
  }
  assert.deepEqual(
    state.answers.map(({ answer }) => answer),
    ['نہیں'],
  );
});

test('"don\'t know" pressed by mistake can still be answered', () => {
  const state = callWith({ ...medical });
  agent.passOn(state, 'dhuan?', { answers: 'yes_no' });
  agent.reply(state, null, { tapped: true });
  assert.equal(state.last, 'message');
  assert.ok(!agent.canReply(state, null, 'dhuan?'));
  const [told] = agent.reply(state, 'yes', { tapped: true, question: 'dhuan?' });
  assert.ok(told.includes('dhuan?')); // the operator heard "no answer" since, so the question is said again

  agent.askUser(state, 'floor');
  state.pending = 'floor';
  agent.skip(state);
  assert.equal(state.last, 'floor');
  assert.equal(agent.tap(state, 'floor', '3').reply, true); // the operator had asked: it comes before other news
});

test('an instruction that was ticked away is the last thing pressed, so it can be read again', () => {
  const state = callWith(fire);
  agent.passOn(state, 'bahar aayein');
  agent.readMessage(state, ['bahar aayein']);
  assert.equal(state.last, 'message');
});

test('while an answer is being changed, no question runs out of time behind it', () => {
  const state = callWith({ ...medical });
  agent.askUser(state, 'floor');
  assert.ok(!agent.heldBack(state));
  state.changing = true;
  assert.ok(agent.heldBack(state));
});

test('the crew card shows a corrected fact with what it was, and warns when help was approved on the old one', () => {
  const state = callWith({ ...medical, conscious: 'yes' }, 'approved');
  state.changed = { conscious: { was: 'no', late: true } };
  const { confirmed, warnings } = agent.handover(state, 0);
  assert.equal(confirmed[0].was, 'No');
  assert.ok(warnings.some((line) => line.includes('Conscious: Yes') && line.includes('No')));
  delete state.facts.conscious;
  assert.ok(agent.handover(state, 0).warnings.some((line) => line.includes("Conscious: they don't know")));
});
