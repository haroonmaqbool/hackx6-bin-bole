// The Proof (agent/proof.js): a fact counts as traced only when that same answer is really in the call.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proof } from '../agent/index.js';
import { callWith } from './helpers.js';

const START = 1_000_000;
const user = (text, s = 1) => ({ who: 'user', text, at: START + s * 1000 });
// facts: what the line said, with the values at that moment.
const ai = (text, facts = {}, more = {}) => ({
  who: 'ai',
  text,
  from: Object.keys(facts),
  at: START + 9000,
  said: facts,
  ...more,
});
const read = (log, { facts = { emergency_type: 'fire', floor: '3' }, answers = [], times, location } = {}) =>
  proof(
    Object.assign(callWith(facts), { id: 'a', startedAt: START, answeredAt: START + 5000, log, answers, location }),
    times,
    START + 20000,
  );

test('a fact is traced to the tap above it, with its time', () => {
  const { rows, counts } = read([user('emergency: fire'), user('floor: 3', 4), ai('منزل', { floor: '3' })]);
  assert.deepEqual(rows[0].facts, [{ slot: 'floor', value: '3', traced: true, at: 4 }]);
  assert.deepEqual(counts, { facts: 1, traced: 1, stopped: 0, other: 0 });
});

test('no tap, a later tap or another answer proves nothing, and the fact is still shown', () => {
  for (const log of [
    [ai('a', { floor: '3' })],
    [ai('a', { floor: '3' }), user('floor: 3')],
    [user('floor: 2'), ai('a', { floor: '3' })],
    [user('floor: 3'), user("floor: don't know (was 3)"), ai('a', { floor: '3' })],
  ]) {
    const { rows, counts } = read(log);
    assert.equal(rows[0].facts[0].traced, false);
    assert.deepEqual([counts.facts, counts.traced], [1, 0]);
  }
});

test('a correction is traced, also when its line is written just after the sentence', () => {
  const { counts } = read([
    user('floor: 3'),
    ai('a', { floor: '3' }),
    user('floor: 2 (was 3)'),
    ai('b', { floor: '2' }),
    ai('c', { floor: '1' }),
    user('floor: 1 (was 2)'),
  ]);
  assert.deepEqual([counts.facts, counts.traced], [3, 3]);
});

test('a place is called confirmed only when they confirmed it', () => {
  const said = (text, log = []) =>
    read([user('emergency: fire, location shared'), ...log, { ...ai(text), from: ['location'] }]).rows[0].facts[0];
  const gps = said('ان کے فون کا مقام نقشے پر بھیج دیا گیا ہے۔ انہوں نے ابھی اس کی تصدیق نہیں کی۔');
  assert.deepEqual([gps.gps, gps.traced], [true, true]);
  const line = 'ان کا مقام نقشے پر بھیج دیا گیا ہے۔';
  assert.equal(said(line).traced, false);
  assert.equal(said(line, [user('location confirmed on the map')]).traced, true);
});

test("an answer to the operator's own question is traced to that question", () => {
  const answers = [{ question: 'کھڑکی ہے؟', answer: 'جی ہاں' }];
  const line = ai('جی ہاں', { 0: 'جی ہاں' });
  assert.equal(read([user('answer to "کھڑکی ہے؟": yes'), line], { answers }).rows[0].facts[0].traced, true);
  assert.equal(read([user('answer to "دروازہ؟": yes'), line], { answers }).rows[0].facts[0].traced, false);
});

test('repeats are shown once, lines never spoken are not shown, and stopped ones say why', () => {
  const { rows, counts } = read([
    user('floor: 3'),
    ai('a', { floor: '3' }),
    ai('b', { floor: '3' }),
    ai('c', { emergency_type: 'fire' }, { unsaid: true }),
    ai('السلام علیکم'),
    { who: 'gate', text: 'جی', why: 'only a yes' },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1], {
    stopped: true,
    text: 'جی',
    reason: 'It agreed to something that nobody tapped',
    at: null,
  });
  assert.deepEqual(counts, { facts: 1, traced: 1, stopped: 1, other: 1 });
});

test('the clock stops when the operator knows both what and where', () => {
  assert.equal(read([], { times: { what: START + 7000 } }).seconds, null);
  assert.equal(read([], { times: { what: START + 7000, where: START + 5000 } }).seconds, 7);
  assert.equal(read([]).elapsed, 20);
});

test('the page never gets the coordinates, the operator’s words or the log', () => {
  const log = [user('emergency: fire'), { who: 'operator', text: 'secret words' }, ai('a', { emergency_type: 'fire' })];
  const sent = JSON.stringify(read(log, { location: { lat: 31.5204, lng: 74.3587 } }));
  assert.doesNotMatch(sent, /31\.52|74\.35|secret|"log"/);
});
