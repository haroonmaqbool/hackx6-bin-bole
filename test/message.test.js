// The operator's instructions: passed on word for word, and reported as read only after a tap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINES, answer, composeReply, passOn, readMessage } from '../agent/index.js';
import { callWith, fire } from './helpers.js';

const told = { talk: 'جی، میں ان تک یہ بات پہنچا رہا ہوں۔', facts: [], ask: null, slot: 'instruction' };

test('an instruction is shown word for word, and the operator is told it is on the screen', () => {
  const state = callWith(fire);
  passOn(state, ' بولو باہر آئیں جلدی ');
  assert.deepEqual(state.message, { lines: ['بولو باہر آئیں جلدی'], read: false });
  assert.equal(composeReply(state, told).say, LINES.onScreen);
  assert.deepEqual(answer(state, 'instruction').say, [LINES.onScreen]);
});

test('it never claims a message is on the screen when none is', () => {
  const state = callWith(fire);
  passOn(state, '   ');
  assert.equal(state.message, null);
  assert.equal(composeReply(state, told).say, LINES.repeat);
  assert.deepEqual(answer(state, 'instruction').say, [LINES.repeat]);
});

test('"read" is said only after the user taps, and only once', () => {
  const state = callWith(fire);
  assert.deepEqual(readMessage(state), []);
  passOn(state, 'stay calm');
  assert.deepEqual(readMessage(state), [LINES.messageRead]);
  assert.deepEqual(readMessage(state), []);
});

test('a second instruction does not wipe out one not read yet', () => {
  const state = callWith(fire);
  passOn(state, 'one');
  passOn(state, 'two');
  assert.deepEqual(state.message.lines, ['one', 'two']);
  readMessage(state);
  passOn(state, 'three');
  assert.deepEqual(state.message.lines, ['three']);
});

test('an instruction with a question still asks the question', () => {
  const state = callWith(fire);
  passOn(state, 'باہر آئیں۔ کتنے لوگ ہیں؟');
  const { say, ask } = composeReply(state, { ...told, ask: 'people_count' });
  assert.equal(ask, 'people_count');
  assert.ok(say.startsWith(LINES.onScreen) && say.includes('کتنے لوگ'));
});
