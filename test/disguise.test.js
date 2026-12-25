// The disguise in a danger call: a calculator that works, and a thumbs-up to the camera that puts it up and takes it
// away. Here: when a thumb counts as the sign, and that the calculator's sums are right.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

// The page's script is not a module, so it is run the way a browser runs it and its functions are picked up after.
const script = readFileSync(new URL('../public/user/disguise.js', import.meta.url), 'utf8');
const { makeThumbWatcher, makeCalculator } = vm.runInNewContext(`${script}; ({ makeThumbWatcher, makeCalculator })`);

const LOOK = 250; // the camera is looked at four times a second
const thumb = (ms, score = 0.9) => Array.from({ length: ms / LOOK }, () => ({ sign: 'Thumb_Up', score }));
const nothing = (ms) => Array.from({ length: ms / LOOK }, () => ({ sign: 'None', score: 0 }));
const palm = (ms) => Array.from({ length: ms / LOOK }, () => ({ sign: 'Open_Palm', score: 0.9 }));

// Feeds the looks in order. Returns when each sign was counted, in ms from the start.
function watch(...parts) {
  const held = makeThumbWatcher();
  return parts.flat().flatMap((look, i) => (held({ t: i * LOOK, ...look }) ? [i * LOOK] : []));
}

test('a thumbs-up held for a moment is the sign, once', () => {
  assert.deepEqual(watch(nothing(1000), thumb(1500), nothing(1000)), [1750]);
});

test('a thumbs-up held for a very long time is still one sign', () => {
  assert.deepEqual(watch(thumb(30000)), [750]);
});

test('a hand passing by is no sign', () => {
  assert.deepEqual(watch(thumb(500), nothing(1000), thumb(500), nothing(1000), thumb(500)), []);
});

test('one look the model missed does not break the hold, or count the same thumb twice', () => {
  assert.deepEqual(watch(thumb(500), nothing(250), thumb(500)), [750]);
  assert.deepEqual(watch(thumb(2000), nothing(250), thumb(2000)), [750]);
});

test('the thumb goes away and comes back: two signs, there and back', () => {
  assert.deepEqual(watch(thumb(1000), nothing(1000), thumb(1000)), [750, 2750]);
});

test('a thumb the model is unsure of, or another sign, is no sign', () => {
  assert.deepEqual(watch(thumb(3000, 0.4)), []);
  assert.deepEqual(watch(palm(3000)), []);
});

// The keys in order; what the display says after the last one.
function display(keys) {
  const press = makeCalculator();
  return [...keys].map(press).at(-1);
}

test('the calculator works as a pocket calculator does', () => {
  assert.equal(display('12+3='), '15');
  assert.equal(display('2+3×4='), '20'); // each sum as it is typed
  assert.equal(display('9−10='), '-1');
  assert.equal(display('7÷2='), '3.5');
  assert.equal(display('0.1+0.2='), '0.3');
  assert.equal(display('007'), '7');
  assert.equal(display('1..5'), '1.5');
  assert.equal(display('5×−2='), '3'); // the second sign replaces the first
  assert.equal(display('2+3=4'), '4'); // a digit after = starts again
  assert.equal(display('2+3=×2='), '10'); // a sign after = goes on with the answer
  assert.equal(display('2+='), '2');
  assert.equal(display('98C'), '0');
});

test('dividing by zero is an error, and the next key starts again', () => {
  assert.equal(display('5÷0='), 'Error');
  assert.equal(display('5÷0=7'), '7');
  assert.equal(display('0÷0=+3='), '3');
});
