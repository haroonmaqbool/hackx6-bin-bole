// The family link: only how far help is, only after a human approved it, and never in danger from a person.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { familyCard, mayTellFamily, tap } from '../agent/index.js';
import { callWith } from './helpers.js';

const medical = { emergency_type: 'medical', breathing: 'no' };

test('the button is there only once help is approved', () => {
  for (const status of ['idle', 'preparing', 'ringing', 'active', 'rejected'])
    assert.equal(mayTellFamily(callWith(medical, status)), false, status);
  for (const emergency_type of ['fire', 'medical', 'accident'])
    assert.equal(mayTellFamily(callWith({ emergency_type }, 'approved')), true, emergency_type);
});

test('never in danger from a person, also when the call turns into that after the link was sent', () => {
  const call = callWith({ ...medical }, 'approved');
  assert.equal(familyCard(call, 0).step, 'approved');
  call.facts.emergency_type = 'violence';
  assert.equal(mayTellFamily(call), false);
  assert.deepEqual(familyCard(call, 0), { step: 'checking' });
});

test('nor when "danger" was changed to something else: the attacker may have changed it', () => {
  const call = callWith({ emergency_type: 'violence' }, 'approved');
  tap(call, 'emergency_type', 'medical');
  assert.equal(mayTellFamily(call), false);
  assert.deepEqual(familyCard(call, 0), { step: 'checking' });
});

test('it shows how far help is and nothing about the call', () => {
  const call = callWith({ ...medical }, 'approved');
  Object.assign(call, {
    location: { lat: 31.5, lng: 74.3 },
    help: { startedAt: 1000, duration: 90000, route: [], to: {} },
  });
  assert.deepEqual(familyCard(call, 31000), { step: 'coming', elapsed: 30000, duration: 90000 });
});

test('only the operator can say that help arrived', () => {
  const call = Object.assign(callWith(medical, 'approved'), { help: { startedAt: 0, duration: 90000 } });
  assert.equal(familyCard(call, 1e9).step, 'coming');
  assert.deepEqual(familyCard(call, 1e9, 'resolved'), { step: 'arrived' });
  assert.deepEqual(familyCard(call, 1e9, 'ended'), { step: 'ended' });
});
