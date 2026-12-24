// The marked place stays on the same spot of the scene however the phone moves (public/user/steady.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const page = vm.createContext({ Math, Float32Array, Float64Array });
const source = readFileSync(new URL('../public/user/steady.js', import.meta.url), 'utf8');
vm.runInContext(`${source}; globalThis.makeSteady = makeSteady;`, page);

const [WIDE, HIGH] = [160, 284];
// The same made-up numbers every time.
function dice(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0), seed / 2 ** 32);
}
// A street of a thousand rectangles, much larger than one picture.
const SIDE = 1000;
const world = new Float32Array(SIDE * SIDE).fill(120);
{
  const roll = dice(7);
  for (let i = 0; i < 1400; i++) {
    const [x, y, w, h] = [roll() * SIDE, roll() * SIDE, 8 + roll() * 50, 8 + roll() * 50].map(Math.floor);
    const shade = 20 + roll() * 215;
    for (let py = y; py < Math.min(SIDE, y + h); py++)
      world.fill(shade, py * SIDE + x, py * SIDE + Math.min(SIDE, x + w));
  }
}
// What a phone sees that looks at (x, y) from closer (zoom) and turned a little (turn).
function view({ x, y, zoom = 1, turn = 0, light = 1, noise = 4 }, roll) {
  const grey = new Float32Array(WIDE * HIGH);
  const [c, s] = [Math.cos(turn) / zoom, Math.sin(turn) / zoom];
  for (let py = 0; py < HIGH; py++)
    for (let px = 0; px < WIDE; px++) {
      const [dx, dy] = [px - WIDE / 2, py - HIGH / 2];
      const [wx, wy] = [x + c * dx + s * dy, y - s * dx + c * dy];
      const [ix, iy] = [Math.floor(wx), Math.floor(wy)];
      const [fx, fy] = [wx - ix, wy - iy];
      const at = iy * SIDE + ix;
      const top = world[at] * (1 - fx) + world[at + 1] * fx;
      const low = world[at + SIDE] * (1 - fx) + world[at + SIDE + 1] * fx;
      grey[py * WIDE + px] = (top * (1 - fy) + low * fy) * light + (roll() - 0.5) * noise;
    }
  return { grey, width: WIDE, height: HIGH };
}
// Where a spot of the world is in that picture, from 0 to 1.
function placeOf(spot, { x, y, zoom = 1, turn = 0 }) {
  const [dx, dy] = [(spot.x - x) * zoom, (spot.y - y) * zoom];
  return {
    x: (Math.cos(turn) * dx - Math.sin(turn) * dy) / WIDE + 0.5,
    y: (Math.sin(turn) * dx + Math.cos(turn) * dy) / HIGH + 0.5,
  };
}

// Move the phone along a path. Returns how far the mark was from its real spot, at worst and at the end, in widths.
function walk(path, frames) {
  const roll = dice(3);
  const start = path(0);
  const spot = { x: start.x + 25, y: start.y - 30 };
  const steady = page.makeSteady(view(start, roll));
  const home = placeOf(spot, start);
  let [worst, last, lost] = [0, 0, 0];
  for (let i = 1; i <= frames; i++) {
    const eye = path(i / frames);
    steady.step(view(eye, roll));
    if (steady.lost) {
      lost += 1;
      continue;
    }
    const [real, shown] = [placeOf(spot, eye), steady.at(home)];
    last = Math.hypot(shown.x - real.x, ((shown.y - real.y) * HIGH) / WIDE);
    worst = Math.max(worst, last);
  }
  return { worst, last, lost };
}
const TIGHT = 0.02; // of the picture's width: 8 pixels on a phone

test('an unsteady hand: the mark does not leave its spot', () => {
  const { worst, lost } = walk((t) => ({ x: 500 + 14 * Math.sin(t * 40), y: 500 + 11 * Math.sin(t * 53) }), 150);
  assert.ok(worst < TIGHT, `off by ${worst}`);
  assert.equal(lost, 0);
});

test('the phone turns away until the spot is out of the picture, and back: the mark is where it was', () => {
  const { worst, last, lost } = walk((t) => ({ x: 500 + 260 * Math.sin(Math.PI * t), y: 500 }), 150);
  assert.ok(worst < 2 * TIGHT, `off by ${worst}`);
  assert.ok(last < TIGHT, `off by ${last} at the end`);
  assert.ok(lost < 5, `lost for ${lost}`);
});

test('walking closer, tilting the phone and a change of light', () => {
  const path = (t) => ({ x: 500 + 30 * t, y: 500, zoom: 1 + 0.6 * t, turn: 0.3 * Math.sin(3 * t), light: 1 - 0.3 * t });
  const { worst, lost } = walk(path, 120);
  assert.ok(worst < TIGHT, `off by ${worst}`);
  assert.equal(lost, 0);
});

test('the box grows as the phone comes closer', () => {
  const roll = dice(5);
  const steady = page.makeSteady(view({ x: 500, y: 500 }, roll));
  for (let i = 1; i <= 60; i++) steady.step(view({ x: 500, y: 500, zoom: 1 + i / 120 }, roll));
  assert.ok(Math.abs(steady.scale - 1.5) < 0.04, String(steady.scale));
});

test('after a jerk too fast to follow, or a covered lens, it says it is lost and finds the spot again', () => {
  const roll = dice(9);
  const start = { x: 500, y: 500 };
  const steady = page.makeSteady(view(start, roll));
  const dark = { grey: new Float32Array(WIDE * HIGH), width: WIDE, height: HIGH };
  for (let i = 0; i < 10; i++) steady.step(dark);
  assert.ok(steady.lost);
  const back = { x: 530, y: 480 };
  for (let i = 0; i < 6; i++) steady.step(view(back, roll));
  assert.ok(!steady.lost);
  const spot = { x: 510, y: 510 };
  const [shown, real] = [steady.at(placeOf(spot, start)), placeOf(spot, back)];
  assert.ok(Math.hypot(shown.x - real.x, shown.y - real.y) < TIGHT);
});

test('a place tapped now is the same place as one known from before', () => {
  const roll = dice(11);
  const steady = page.makeSteady(view({ x: 500, y: 500 }, roll));
  for (let i = 1; i <= 20; i++) steady.step(view({ x: 500 + i, y: 500, zoom: 1 + i / 100 }, roll));
  const there = steady.at(steady.from({ x: 0.3, y: 0.7 }));
  assert.ok(Math.hypot(there.x - 0.3, there.y - 0.7) < 1e-6);
});

test("the phone page's scripts can be loaded together: no two use the same name", () => {
  const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');
  const html = read('user/user.html');
  const scripts = [...html.matchAll(/<script src="\/((?:shared|user)\/[\w-]+\.js)"><\/script>/g)].map(
    ([, path]) => path,
  );
  assert.ok(scripts.includes('user/steady.js') && scripts.includes('user/camera.js'), scripts.join());
  new vm.Script(scripts.map(read).join('\n;'));
});
