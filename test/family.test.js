// The family link: only how far help is, only after a human approved it, and never in danger from a person.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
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

// The message itself is written on the phone. The page's script is not a module, so it is run the way a browser runs it.
const script = readFileSync(new URL('../public/user/family-message.js', import.meta.url), 'utf8');
const { familyMessage } = vm.runInNewContext(`${script}; ({ familyMessage })`);

test('the message says where only when the person ticked it', () => {
  const plain = familyMessage(null);
  assert.doesNotMatch(plain, /maps|\d/); // no link to a map and not one number: no place
  assert.equal(plain, familyMessage(false)); // not ticked, though the call has a place
  assert.match(plain, /^ڈیمو ہے.*\n.*ممکن نہیں۔ مدد کہاں تک پہنچی، یہاں دیکھیں:$/); // two lines, the link follows

  const withPlace = familyMessage({ lat: 31.470412, lng: 74.409325, accuracy: 12, confirmed: true });
  assert.match(withPlace, /\nمیری جگہ: https:\/\/www\.google\.com\/maps\?q=31\.470412,74\.409325\n/);
  assert.match(withPlace, /یہاں دیکھیں:$/); // the link to how far help is still comes last
  assert.match(withPlace, /^ڈیمو ہے/); // and it still says first that this is a demo
});
