// Long lines are made as two halves at once, split where a sentence ends.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { halves } from '../ai/voice.js';

test('a long line splits in two at a sentence end, a short one stays whole', () => {
  const intro = 'میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں۔ یہاں آگ لگی ہے۔ انہیں آپ کی مدد کی ضرورت ہے، آپ پوچھیے۔';
  const parts = halves(intro);
  assert.equal(parts.length, 2);
  assert.equal(parts.join(' '), intro); // nothing lost or added
  assert.ok(parts.every((p) => /[۔]$/.test(p)), parts.join(' | '));
  assert.deepEqual(halves('وہ تیسری منزل پر ہیں۔ دو لوگ ہیں۔'), ['وہ تیسری منزل پر ہیں۔ دو لوگ ہیں۔']);
});
