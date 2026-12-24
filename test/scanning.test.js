import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// scanning.js is a browser script, not a module: run it in an empty world and take the part that needs no page.
const world = vm.createContext({});
vm.runInContext(readFileSync(new URL('../public/user/scanning.js', import.meta.url), 'utf8'), world);
const { blinkSwitch } = world;

// Feeds one reading every 50 ms, as the camera would, and counts how often the switch fires.
function watch(feed, readings, from = 0) {
  let fired = 0;
  readings.forEach((closed, index) => (fired += feed(closed, from + index * 50)));
  return fired;
}
const shut = (ms) => Array(ms / 50 + 1).fill(0.9);
const open = (ms) => Array(ms / 50 + 1).fill(0.1);

test('an ordinary blink picks nothing', () => {
  assert.equal(watch(blinkSwitch(), [...open(200), ...shut(200), ...open(200)]), 0);
});

test('eyes closed for 700 ms pick exactly once', () => {
  assert.equal(watch(blinkSwitch(), [...open(200), ...shut(700), ...open(200)]), 1);
});

test('eyes that stay closed do not pick again', () => {
  assert.equal(watch(blinkSwitch(), shut(10000)), 1);
});

test('open, then closed again, picks again', () => {
  assert.equal(watch(blinkSwitch(), [...shut(700), ...open(100), ...shut(700)]), 2);
});

test('a lost face starts the count again', () => {
  const feed = blinkSwitch();
  assert.equal(watch(feed, [...shut(400), null, ...shut(400)]), 0);
  assert.equal(watch(feed, shut(300), 1000), 1); // counted from when the face came back
});

test('eyes flickering around half closed pick nothing', () => {
  const flicker = Array.from({ length: 60 }, (_, index) => (index % 4 === 3 ? 0.45 : 0.55)); // open every 200 ms
  assert.equal(watch(blinkSwitch(), flicker), 0);
});

test('the hold can be made longer', () => {
  assert.equal(watch(blinkSwitch(1000), shut(700)), 0);
});
