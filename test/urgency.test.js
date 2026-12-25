// Several people call at once: who is answered first.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LONG_WAIT_MS, byNeed, urgencyOf } from '../agent/index.js';
import { callWith } from './helpers.js';

const NOW = 1e9;
const waited = (facts, ms = 0) => Object.assign(callWith(facts, 'ringing'), { startedAt: NOW - ms });
const level = (facts, ms) => urgencyOf(waited(facts, ms), NOW).level;
const well = { emergency_type: 'medical', conscious: 'yes', breathing: 'yes', bleeding: 'no' };

test('a sign that can kill in minutes is critical, and the operator is told which', () => {
  for (const [facts, why] of [
    [{ ...well, breathing: 'no' }, 'Not breathing normally'],
    [{ ...well, conscious: 'no' }, 'Not conscious'],
    [{ ...well, bleeding: 'yes' }, 'Heavy bleeding'],
    [{ emergency_type: 'fire', trapped: 'yes' }, 'Trapped in a fire'],
    [{ emergency_type: 'accident', accident_kind: 'drowning' }, 'Drowning'],
    [{ emergency_type: 'accident', accident_kind: 'collapse', trapped: 'yes' }, 'Trapped in a collapsed building'],
    [{ emergency_type: 'violence', attacker_near: 'yes' }, 'Attacker near'],
    [{ emergency_type: 'violence', weapon: 'gun' }, 'Gun'],
  ])
    assert.deepEqual(urgencyOf(waited(facts), NOW), {
      level: 'critical',
      why: [why],
      rank: ['Not breathing normally', 'Drowning'].includes(why) ? 0 : 1,
    });
});

test('good news is not believed once "danger" was changed to something else', () => {
  assert.equal(level(well), 'less');
  assert.equal(urgencyOf({ ...waited(well), wasDanger: true }, NOW).level, 'urgent');
});

test('an unanswered question is never taken as good news', () => {
  for (const emergency_type of ['fire', 'medical', 'accident', 'violence'])
    assert.equal(level({ emergency_type }), 'urgent', emergency_type);
  for (const slot of ['conscious', 'breathing', 'bleeding'])
    assert.equal(level({ ...well, [slot]: undefined }), 'urgent');
});

test('only answers that say so make a call less urgent', () => {
  assert.equal(level(well), 'less');
  assert.equal(level({ ...well, medical_kind: 'chest' }), 'urgent');
  assert.equal(level({ emergency_type: 'accident', injured: 'no', trapped: 'no' }), 'less');
  assert.equal(level({ emergency_type: 'violence', attacker_near: 'no', safe_place: 'yes', weapon: 'gun' }), 'less');
  assert.equal(level({ emergency_type: 'fire', trapped: 'no', injured: 'no' }), 'urgent');
});

test('the camera and the microphone change nothing: they only guess', () => {
  const call = Object.assign(waited(well), { alarm: { at: 1 }, photo: { sees: 'blood', match: 99 } });
  assert.equal(urgencyOf(call, NOW).level, 'less');
});

test('the most urgent goes first, and of two alike the one who waited longer', () => {
  const calls = {
    calm: waited(well, 60e3),
    oldFire: waited({ emergency_type: 'fire' }, 50e3),
    newFire: waited({ emergency_type: 'fire' }, 10e3),
    bleeding: waited({ ...well, bleeding: 'yes' }, 40e3),
    notBreathing: waited({ ...well, breathing: 'no' }, 1e3),
  };
  const given = Object.values(calls);
  const order = byNeed(given, NOW).map((call) => Object.keys(calls).find((name) => calls[name] === call));
  assert.deepEqual(order, ['notBreathing', 'bleeding', 'oldFire', 'newFire', 'calm']);
  assert.equal(given[0], calls.calm); // the list it was given stays as it was
});

test('nobody is passed over for ever, but a long wait never goes before a life at risk', () => {
  const calm = waited(well, LONG_WAIT_MS);
  assert.deepEqual(urgencyOf(calm, NOW), { level: 'urgent', why: ['Long wait'], rank: 2 });
  const fire = waited({ emergency_type: 'fire' }, 1e3);
  const critical = waited({ ...well, breathing: 'no' }, 0);
  assert.deepEqual(byNeed([fire, calm, critical], NOW), [critical, calm, fire]);
});

test('a corrected answer changes the place in the line', () => {
  const call = waited({ ...well, breathing: 'no' });
  call.facts.breathing = 'yes';
  assert.equal(urgencyOf(call, NOW).level, 'less');
});
