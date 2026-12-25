// A hard fall: the phone feels it, the person gets 30 seconds to say they are fine, and otherwise the phone calls.
// What the operator hears is only what the phone felt: nobody tapped what happened, so nothing is said about it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as agent from '../agent/index.js';
import { callWith } from './helpers.js';

const { FACT, LINES, UPDATE } = agent;

// --- What the phone feels ------------------------------------------------------------------------------------------

// The page's script is not a module, so it is run the way a browser runs it and its functions are picked up after.
const script = readFileSync(new URL('../public/user/fall.js', import.meta.url), 'utf8');
const load = (browser = {}) => vm.runInNewContext(`${script}; ({ makeFallDetector, watchForFalls })`, browser);
const { makeFallDetector } = load();

const STEP = 1000 / 60; // phones send about 60 readings a second
// Readings in g, one per step, for `ms`: shape(i) gives each one.
const readings = (ms, shape) => Array.from({ length: Math.round(ms / STEP) }, (_, i) => shape(i));
let seed = 1;
const wobble = (size) => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32 - 0.5) * size; // a little noise
const lying = (ms) => readings(ms, () => 1 + wobble(0.02)); // on the floor
const breathing = (ms) => readings(ms, (i) => 1 + 0.04 * Math.sin(i / 15)); // in the pocket of someone lying down
const inHand = (ms) => readings(ms, () => 1 + wobble(0.15));
const walking = (ms) => readings(ms, (i) => 1 + 0.5 * Math.sin((i * 2 * Math.PI) / 30)); // two steps a second
const running = (ms) => readings(ms, (i) => 1 + 2 * Math.abs(Math.sin((i * Math.PI) / 20))); // peaks of 3 g
const air = (ms) => readings(ms, () => 0.05);
const knock = (g) => readings(50, () => g);
const bounce = () => readings(300, (i) => 1 + 0.5 * Math.sin(i));
const pickUp = () => readings(400, (i) => 1 + 0.6 * Math.sin(i / 4)); // lifted off the floor

// Feeds the readings in order. Returns when each fall was felt, in ms from the start.
function feel(...parts) {
  const felt = makeFallDetector();
  return parts.flat().flatMap((g, i) => (felt({ t: i * STEP, g }) ? [Math.round(i * STEP)] : []));
}

test('a phone dropped on a cushion and left there is a fall', () => {
  assert.equal(feel(inHand(1000), air(300), knock(1.9), bounce(), lying(4000)).length, 1);
});

test('someone who falls with the phone in a pocket and lies there is a fall', () => {
  assert.equal(feel(walking(3000), knock(3.5), bounce(), breathing(4000)).length, 1);
});

test('it is felt after about two seconds of stillness, and only once however long it lies there', () => {
  const [at, ...more] = feel(inHand(1000), air(300), knock(2), lying(20000));
  assert.deepEqual(more, []);
  const landed = 1300 + 50;
  assert.ok(at >= landed + 1900 && at <= landed + 2200, `felt at ${at - landed} ms after landing`);
});

test('a phone moved quickly from the head down to the chest and held there is a fall: how it is shown', () => {
  const down = readings(200, () => 0.3); // the hand goes down fast
  const stopped = readings(120, () => 1.8); // and stops at the chest
  assert.equal(feel(inHand(1000), down, stopped, inHand(4000)).length, 1);
});

test('walking, running and holding the phone are not falls', () => {
  assert.deepEqual(feel(inHand(5000), walking(30000), inHand(2000)), []);
  assert.deepEqual(feel(running(30000)), []);
});

test('a phone dropped and picked up again at once is not a fall', () => {
  assert.deepEqual(feel(inHand(1000), air(300), knock(2.2), lying(1200), pickUp(), inHand(5000)), []);
});

test('putting the phone down on a table is not a fall', () => {
  assert.deepEqual(feel(inHand(1000), knock(1.4), lying(5000)), []);
  assert.deepEqual(feel(inHand(1000), knock(2.2), lying(5000)), []); // put down firmly
});

test('a short jolt in the hand is not a drop, so a soft knock after it is not a fall', () => {
  assert.deepEqual(feel(inHand(1000), air(40), knock(1.9), lying(5000)), []);
});

test('a second knock while it settles starts the wait again', () => {
  const [at] = feel(inHand(500), knock(3), lying(1500), knock(3), lying(5000));
  const second = 500 + 50 + 1500 + 50;
  assert.ok(at >= second + 1900, `felt ${at - second} ms after the second knock`);
});

test('the page hears the phone move, and says nothing without readings', () => {
  const listeners = {};
  let clock = 0;
  const browser = {
    performance: { now: () => clock },
    addEventListener: (name, fn) => (listeners[name] = fn),
    removeEventListener: (name, fn) => listeners[name] === fn && delete listeners[name],
  };
  const { watchForFalls } = load(browser);
  let falls = 0;
  const stop = watchForFalls(() => falls++);
  const push = (g, t) => {
    clock = t;
    listeners.devicemotion({ accelerationIncludingGravity: { x: 0, y: 0, z: g * 9.81 } });
  };
  listeners.devicemotion({ accelerationIncludingGravity: null }); // a laptop: no readings at all
  listeners.devicemotion({ accelerationIncludingGravity: { x: null, y: null, z: null } });
  [...inHand(500), ...air(300), ...knock(2), ...lying(4000)].forEach((g, i) => push(g, i * STEP));
  assert.equal(falls, 1);
  stop();
  assert.equal(listeners.devicemotion, undefined);
});

// --- A call the phone placed itself ----------------------------------------------------------------------------------

const medical = FACT.emergency_type.medical;
const phoneCall = (status = 'active') =>
  Object.assign(callWith({ emergency_type: 'medical' }, status), { fall: { at: 0, auto: true, tapped: false } });

test('the operator hears what the phone felt, never "medical emergency"', () => {
  const state = phoneCall('ringing');
  for (const lines of [agent.intro(state), agent.situationParts(state)]) {
    assert.ok(lines.includes(LINES.fallAuto));
    assert.ok(!lines.join(' ').includes(medical.replace(/۔$/, '')), lines.join(' '));
  }
  assert.ok(!agent.confirmed(state).join(' ').includes(medical)); // nor does the AI see it as a fact
  assert.equal(agent.sentence(state, 'emergency_type'), LINES.kindUnknown);
  assert.deepEqual(agent.factsIn(state, LINES.kindUnknown), []); // and the desk shows no tap behind it
});

test('it rings at once and asks only what happened, nothing that takes a kind for granted', () => {
  const state = phoneCall('preparing');
  agent.nextQuestion(state);
  assert.equal(state.pending, 'emergency_type');
  assert.equal(agent.readyToCall(state, 0), true);
});

test('a question chosen before the server knew of the fall gives way to "what happened?"', () => {
  const state = agent.newState(); // the order of POST /start: the emergency is tapped first, then the fall is known
  agent.tap(state, 'emergency_type', 'medical');
  state.fall = { at: 0, auto: true, tapped: false };
  state.status = 'preparing';
  agent.nextQuestion(state);
  assert.equal(state.pending, 'emergency_type');
});

test('the operator is offered nothing that takes "medical" for granted', () => {
  const state = phoneCall();
  const offered = agent.suggestions(state).map(({ slot }) => slot);
  assert.ok(offered.length && !offered.includes('medical_kind'), offered.join());
  assert.ok(!agent.factsThatMatter(state).includes('medical_kind'));
  assert.ok(agent.factsThatMatter(state).includes('breathing'));
});

test('"what happened?" from the operator is asked of the person, not answered', () => {
  const state = phoneCall();
  const { say, ask } = agent.answer(state, 'emergency_type');
  assert.deepEqual([say, ask], [[LINES.wait], 'emergency_type']);
  assert.equal(state.pending, 'emergency_type');
  const { say: told } = agent.composeReply(state, { talk: '', facts: ['emergency_type'], slot: 'emergency_type' });
  assert.ok(!told.includes(medical), told);
});

test('what they tap is told as news, not as a correction of something never said', () => {
  for (const kind of ['accident', 'medical']) {
    const state = phoneCall();
    agent.nextQuestion(state);
    const { say, corrects } = agent.tap(state, 'emergency_type', kind);
    assert.equal(corrects, null);
    assert.ok(say.at(-1).includes(FACT.emergency_type[kind]), say.join(' '));
    assert.ok(!say.join(' ').includes(agent.CORRECTION), say.join(' '));
    assert.equal(agent.kindUnknown(state), false);
    assert.equal(state.facts.emergency_type, kind);
    assert.ok(agent.intro(state).includes(LINES.fallAuto)); // what the phone felt is still told, after the kind
  }
});

test('danger tapped after the phone called: the operator is told not to ring back', () => {
  const state = phoneCall();
  const { say } = agent.tap(state, 'emergency_type', 'violence');
  assert.ok(say.join(' ').includes(LINES.doNotCall));
  assert.equal(agent.staysSilent(state), true);
});

test('unanswered, "what happened?" comes back; "don\'t know" is not asked again', () => {
  const state = phoneCall();
  agent.nextQuestion(state);
  agent.skip(state, true); // ran out of time
  assert.equal(state.pending, 'emergency_type');
  agent.skip(state); // pressed "don't know"
  assert.equal(state.pending, null);
});

test('the crew card says the phone placed the call, until the person says what happened', () => {
  const state = phoneCall();
  let card = agent.handover(state, 0);
  assert.equal(card.title, 'Hard fall felt by the phone');
  assert.ok(card.warnings.some((line) => line.startsWith('The phone placed this call itself')));
  assert.ok(card.warnings.some((line) => line.includes('nobody touched it for 30 seconds')));
  agent.tap(state, 'emergency_type', 'accident');
  card = agent.handover(state, 0);
  assert.equal(card.title, 'Accident');
  assert.ok(!card.warnings.some((line) => line.startsWith('The phone placed this call itself')));
});

// --- A fall in a call the person started ---------------------------------------------------------------------------

test('a fall during the call is told once, as felt and not confirmed', () => {
  const state = callWith({ emergency_type: 'fire' });
  assert.deepEqual(agent.felt(state, 1), [UPDATE, LINES.fall]);
  assert.deepEqual(agent.felt(state, 2), []);
  assert.equal(agent.kindUnknown(state), false);
  assert.ok(agent.handover(state, 0).warnings.includes("The caller's phone felt a hard fall. Not confirmed."));
});

test('a fall before the pickup waits for the opening, and the emergency they tapped is told as usual', () => {
  const state = callWith({ emergency_type: 'medical' }, 'ringing');
  assert.deepEqual(agent.felt(state, 1), []);
  const opening = agent.intro(state);
  assert.ok(opening.includes(medical) && opening.includes(LINES.fall));
  assert.deepEqual(agent.felt(callWith({}, 'idle'), 1), []); // no call, nothing to tell
});
