// Someone who taps pictures is awake. So "it is me who needs help" and "unconscious" are never both told as true.
// Which of the two is wrong nobody knows, so the sign that can kill is the one that stays.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as agent from '../agent/index.js';
import { callWith } from './helpers.js';

const { FACT, URGENT } = agent;
const bare = (line) => line.replace(/۔$/, '');
const medical = { emergency_type: 'medical' };
const me = { ...medical, patient: 'me' };
const plan = (slot) => ({ talk: '', facts: [slot], ask: slot, slot });

test('"is the person conscious?" is not asked of the person who needs help', () => {
  const state = callWith({ ...medical, medical_kind: 'chest' }, 'preparing');
  agent.nextQuestion(state);
  assert.equal(state.pending, 'patient');
  agent.tap(state, 'patient', 'me');
  assert.equal(state.pending, 'breathing');
  assert.ok(!Object.hasOwn(state.facts, 'conscious')); // not asked, and not made up either
});

test('for someone else it is still asked', () => {
  const state = callWith({ ...medical, medical_kind: 'chest' }, 'preparing');
  agent.nextQuestion(state);
  agent.tap(state, 'patient', 'other');
  assert.equal(state.pending, 'conscious');
});

test('it leaves the screen when they say that it is them', () => {
  const state = callWith({ ...medical }, 'preparing');
  state.photoAsks = ['conscious'];
  agent.nextQuestion(state);
  assert.equal(state.pending, 'conscious');
  agent.tap(state, 'patient', 'me');
  assert.notEqual(state.pending, 'conscious');
});

test('the operator who asks hears who is tapping, and is not left waiting for an answer', () => {
  const state = callWith({ ...me });
  const { say, asks } = agent.composeReply(state, plan('conscious'));
  assert.deepEqual([say, asks], [FACT.patient.me, []]);
  assert.deepEqual(agent.answer(state, 'conscious').say, [FACT.patient.me]);
  assert.deepEqual([state.asks, state.pending], [[], null]);
  assert.ok(!agent.suggestions(state).some(({ slot }) => slot === 'conscious'));
});

test('an answer that was given is told as it is', () => {
  const state = callWith({ ...me, conscious: 'yes' });
  assert.equal(agent.composeReply(state, plan('conscious')).say, FACT.conscious.yes);
  assert.deepEqual(agent.answer(state, 'conscious').say, [FACT.conscious.yes]);
});

test('"unconscious" after "me", before the call: the opening tells only that someone is unconscious', () => {
  const state = callWith({ ...me }, 'ringing');
  agent.tap(state, 'conscious', 'no');
  assert.deepEqual(state.facts, { ...medical, conscious: 'no' });
  const said = agent.situation(state);
  assert.ok(said.includes(bare(FACT.conscious.no)) && !said.includes(bare(FACT.patient.me)), said);
});

test('"unconscious" after "me", on the line: it cuts in, with what they heard before', () => {
  const state = callWith({ ...me });
  const { say, urgent } = agent.tap(state, 'conscious', 'no');
  assert.equal(urgent, true);
  assert.equal(say[0], URGENT);
  assert.ok(say[1].startsWith(FACT.conscious.no) && say[1].includes(bare(FACT.patient.me)), say[1]);
  assert.deepEqual(agent.factsIn(state, say[1]), ['conscious']); // "me" is quoted, not stated
  assert.ok(agent.suggestions(state).some(({ slot }) => slot === 'patient')); // the operator may ask again
});

for (const patient of [undefined, 'other'])
  test(`"me" after "unconscious" (before: ${patient}): the sign that can kill is never lost`, () => {
    const facts = { ...medical, conscious: 'no', ...(patient && { patient }) };
    const ringing = callWith({ ...facts }, 'ringing');
    ringing.pending = 'patient';
    assert.deepEqual(agent.tap(ringing, 'patient', 'me').say, []);
    assert.deepEqual(ringing.facts, { ...medical, conscious: 'no' });
    assert.notEqual(ringing.pending, 'patient'); // the screen moves on

    const state = callWith({ ...facts });
    agent.askUser(state, 'patient');
    const { say, corrects } = agent.tap(state, 'patient', 'me');
    assert.equal(state.facts.conscious, 'no');
    assert.ok(!state.asks.includes('patient') && state.pending !== 'patient');
    assert.equal(corrects, null);
    assert.equal(say.length, 1); // the operator asked, so is told what was tapped
    assert.ok(say[0].includes(FACT.patient.me) && say[0].includes(bare(FACT.conscious.no)), say[0]);
  });

test('a caller who needs help and has no bad sign can still be the less urgent call', () => {
  const calm = { ...me, breathing: 'yes', bleeding: 'no' };
  assert.equal(agent.urgencyOf({ facts: calm, startedAt: 0 }, 0).level, 'less');
  const other = { ...calm, patient: 'other' }; // nobody said that this person is awake
  assert.equal(agent.urgencyOf({ facts: other, startedAt: 0 }, 0).level, 'urgent');
});

test('in every order of taps, on the line or before it, the two are never both facts', () => {
  const taps = [['patient', 'me'], ['patient', 'other'], ['conscious', 'yes'], ['conscious', 'no']]; // prettier-ignore
  for (const status of ['preparing', 'ringing', 'active', 'approved'])
    for (const a of taps)
      for (const b of taps)
        for (const c of taps)
          for (const d of taps) {
            const state = callWith({ ...medical }, status);
            for (const [slot, value] of [a, b, c, d]) {
              agent.tap(state, slot, value);
              const { patient, conscious } = state.facts;
              assert.ok(!(patient === 'me' && conscious === 'no'), JSON.stringify([status, a, b, c, d]));
              if (slot === 'conscious') assert.equal(conscious, value);
            }
          }
});
