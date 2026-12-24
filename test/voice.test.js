// A reply is built from recordings: runs of sentences already recorded are reused whole.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pieces } from '../ai/voice.js';

test('a reply is cut into the longest recorded runs, and each new sentence stands alone', () => {
  const known = new Set(['a۔ b۔', 'd۔']);
  assert.deepEqual(
    pieces('a۔ b۔ c۔ d۔', (words) => known.has(words)),
    ['a۔ b۔', 'c۔', 'd۔'],
  );
  assert.deepEqual(
    pieces('x۔ y؟', () => false),
    ['x۔', 'y؟'],
  );
  assert.deepEqual(
    pieces('one sentence', () => false),
    ['one sentence'],
  );
  const reply = 'a۔ b۔ c۔ d۔';
  assert.equal(pieces(reply, () => false).join(' '), reply); // nothing lost or added
});
