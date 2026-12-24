// When the rescuer may plant the flag without a tap: only if the phone's own model sees the same thing.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { MARK_KINDS } from '../agent/index.js';
import { KINDS, VECTORS } from '../public/user/sight-words.js';

// sight.js is a browser script, not a module: run it in a small world with a model that answers what we choose.
function open({ kinds, silent, connection } = {}) {
  const made = [];
  class Worker {
    constructor() {
      made.push(this);
      this.asked = 0;
    }
    postMessage({ id }) {
      this.asked += 1;
      const answer = Array.isArray(kinds) ? kinds[this.asked - 1] : kinds; // one for each box, or the same for all
      if (!silent) queueMicrotask(() => this.onmessage({ data: { type: 'result', id, kinds: answer } }));
    }
    terminate() {
      this.ended = true;
    }
  }
  const context = { drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }) };
  const document = { createElement: () => ({ getContext: () => context }) };
  const world = vm.createContext({
    Worker,
    document,
    navigator: { connection },
    performance,
    queueMicrotask,
    setTimeout: (done, ms) => setTimeout(done, silent ? 5 : ms).unref(),
  });
  vm.runInContext(readFileSync(new URL('../public/user/sight.js', import.meta.url), 'utf8'), world);
  return { ...world, made, sight: world.makeSight() };
}
const picture = { width: 400, height: 800 };
const fire = { kind: 'fire', x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
const person = { ...fire, kind: 'person' };
async function ask(options, boxes = [fire]) {
  const world = open(options);
  world.sight.load();
  world.made[0].onmessage({ data: { type: 'ready' } });
  return { ...world, ...(await world.sight.confirm(picture, boxes)) };
}

test('both see the same thing, and the model is sure: that box', async () => {
  assert.equal((await ask({ kinds: { fire: 0.8, none: 0.2 } })).box, fire);
  assert.equal((await ask({ kinds: { smoke: 0.8, none: 0.2 } })).box, fire); // a burning house is both
  assert.equal((await ask({ kinds: { fire: 0.45, smoke: 0.45, none: 0.1 } })).score, 0.9);
});

test('not sure, an ordinary scene, or something else: no box', async () => {
  assert.equal((await ask({ kinds: { fire: 0.59, none: 0.41 } })).box, undefined);
  assert.equal((await ask({ kinds: { none: 0.9, fire: 0.1 } })).box, undefined);
  assert.equal((await ask({ kinds: { vehicle: 0.9, fire: 0.1 } })).box, undefined);
});

test('a box the model does not confirm is passed over for one it does', async () => {
  assert.equal((await ask({ kinds: { person: 0.9, none: 0.1 } }, [fire, person])).box, person);
});

test('of several boxes that both see, the one with the highest percentage', async () => {
  const kinds = [
    { fire: 0.7, none: 0.3 },
    { person: 0.95, none: 0.05 },
    { fire: 0.8, none: 0.2 },
  ];
  const { box, score } = await ask({ kinds }, [fire, person, { ...fire }]);
  assert.deepEqual([box, score], [person, 0.95]);
});

test('not loaded, too slow or broken: no box, and nobody is kept waiting', async () => {
  const unloaded = open({ kinds: { fire: 1 } });
  assert.deepEqual({ ...(await unloaded.sight.confirm(picture, [fire])) }, { looked: false }); // so the camera asks again
  const slow = await ask({ silent: true });
  assert.deepEqual([slow.looked, slow.box], [true, undefined]);
  const broken = open({ kinds: { fire: 1 } });
  broken.sight.load();
  broken.made[0].onmessage({ data: { type: 'ready' } });
  broken.made[0].onmessage({ data: { type: 'error', text: 'out of memory' } });
  assert.equal(broken.made[0].ended, true);
  assert.equal((await broken.sight.confirm(picture, [fire])).box, undefined);
  broken.sight.load();
  assert.equal(broken.made.length, 1); // it does not download again and again
});

test('the model is fetched once, and never over a slow or saving connection', () => {
  const good = open();
  good.sight.load();
  good.sight.load();
  assert.equal(good.made.length, 1);
  for (const connection of [{ saveData: true }, { downlink: 0.7 }, { effectiveType: 'slow-2g' }]) {
    const slow = open({ connection });
    slow.sight.load();
    assert.equal(slow.made.length, 0);
  }
  const faraway = open({ connection: { effectiveType: '3g', rtt: 300, downlink: 8 } }); // good Wi-Fi in Lahore
  faraway.sight.load();
  assert.equal(faraway.made.length, 1);
});

test('a connection that gets better is used while the camera is open', async () => {
  const connection = { downlink: 0.5 };
  const world = open({ connection });
  await world.sight.confirm(picture, [fire]);
  assert.equal(world.made.length, 0);
  connection.downlink = 8;
  await world.sight.confirm(picture, [fire]);
  assert.equal(world.made.length, 1);
});

test('the model sees the box and a little around it, never outside the picture', () => {
  const { closeUp } = open();
  const at = (box) => Object.values(closeUp(box, 400, 800)).map(Math.round);
  assert.deepEqual(at({ x: 0.4, y: 0.45, w: 0.2, h: 0.1 }), [158, 358, 84, 84]);
  assert.deepEqual(at({ x: 0, y: 0.9, w: 0.2, h: 0.1 }), [0, 716, 84, 84]);
  assert.deepEqual(at({ x: 0, y: 0, w: 1, h: 1 }), [0, 0, 400, 800]);
});

test('the model knows every kind of box the AI can draw', () => {
  for (const kind of MARK_KINDS) assert.ok(KINDS.includes(kind), kind);
  assert.equal(VECTORS.length, KINDS.length);
  assert.ok(VECTORS.every((vector) => vector.length === 512));
});
