// The phone's alarm check: a smoke alarm's beeps are heard, and ordinary sounds are not.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

// alarm.js is a browser script, not a module: run it in an empty world and take the part that needs no page.
const world = vm.createContext({});
vm.runInContext(readFileSync(new URL('../public/user/alarm.js', import.meta.url), 'utf8'), world);
const { alarmBeeps } = world;

// One reading every 25 ms, as the phone takes them.
const beep = (ms, hz = 3100) => Array(ms / 25).fill({ tone: true, hz, db: -40 });
const quiet = (ms) => Array(ms / 25).fill({ tone: false, hz: 200, db: -70 });
// Three half-second beeps, then a pause: the pattern smoke alarms use.
const round = [...beep(500), ...quiet(500), ...beep(500), ...quiet(500), ...beep(500), ...quiet(1500)];

test('a smoke alarm is heard once its pattern comes round again', () => {
  assert.equal(alarmBeeps(round), false);
  assert.equal(alarmBeeps([...round, ...round]), true);
});

test('silence, one long whistle, and beeps that change pitch are not an alarm', () => {
  assert.equal(alarmBeeps(quiet(6000)), false);
  assert.equal(alarmBeeps(beep(6000)), false);
  const twoNotes = [2700, 3500, 2700, 3500, 2700].flatMap((hz) => [...beep(300, hz), ...quiet(300)]);
  assert.equal(alarmBeeps(twoNotes), false);
});
