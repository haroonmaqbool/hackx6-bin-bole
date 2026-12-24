// What the phone tells a frightened person must be kind, and must also be true.
import test from 'node:test';
import assert from 'node:assert/strict';
import { screenLine } from '../agent/index.js';

const lineFor = (status, facts = {}) => screenLine({ status, facts: { emergency_type: 'medical', ...facts } }).text;

test('a caller who waits behind another call is told so, but getting out of a fire comes first', () => {
  const waiting = (emergency_type) => screenLine({ status: 'ringing', facts: { emergency_type } }, true).text;
  assert.match(waiting('medical'), /دوسری کال/);
  assert.doesNotMatch(lineFor('ringing'), /دوسری کال/);
  assert.equal(waiting('fire'), lineFor('ringing', { emergency_type: 'fire' }));
});

test('while it rings, the phone never says someone is already talking', () => {
  assert.notEqual(lineFor('ringing'), lineFor('active'));
  assert.doesNotMatch(lineFor('ringing'), /بات ہو رہی/);
});

test('only an approved call says help is approved', () => {
  assert.match(lineFor('approved'), /منظور ہو گئی/);
  for (const status of ['ringing', 'active', 'rejected']) assert.doesNotMatch(lineFor(status), /منظور ہو گئی/);
});

test('in a fire, getting out comes before comfort', () => {
  assert.match(lineFor('ringing', { emergency_type: 'fire' }), /باہر نکلیں/);
});
