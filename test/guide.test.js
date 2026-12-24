// The guide: her flag stands exactly where help is needed, and the end of a call shows a smile only when it may.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');
const [guide, camera, styles] = ['shared/rescuer.js', 'user/camera.js', 'shared/rescuer.css'].map(read);

// A page with just enough in it for rescuer.js.
class Element {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.style = { setProperty: (name, value) => (this.style[name] = value) };
    const names = new Set();
    this.classList = {
      add: (name) => names.add(name),
      contains: (name) => names.has(name),
      toggle: (name, on) => (on ? names.add(name) : names.delete(name)),
    };
  }
  setAttribute(name, value) {
    this[name] = value;
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  replaceChildren() {
    this.children = [];
  }
}
function open({ calm = false } = {}) {
  const page = vm.createContext({
    document: { createElement: () => new Element() },
    matchMedia: () => ({ matches: calm }),
    addEventListener() {},
    performance,
  });
  vm.runInContext(guide, page);
  return page;
}

test('she smiles only when help was approved and nobody is in mortal danger', () => {
  const { bbEnding, showFarewellPortrait } = open();
  for (const kind of ['fire', 'medical', 'accident']) {
    const ending = (status, facts) => bbEnding({ status, facts: { emergency_type: kind, ...facts } });
    assert.equal(ending('approved'), 'wave');
    assert.equal(ending('approved', { breathing: 'yes', conscious: 'yes', bleeding: 'no', trapped: 'no' }), 'wave');
    for (const danger of [{ breathing: 'no' }, { conscious: 'no' }, { bleeding: 'yes' }, { trapped: 'yes' }])
      assert.equal(ending('approved', danger), 'urgent');
    for (const status of ['rejected', 'ringing', 'active']) assert.equal(ending(status), 'concern');
  }
  for (const status of ['approved', 'rejected', 'active']) {
    const host = new Element();
    showFarewellPortrait(host, { status, facts: { emergency_type: 'violence' } });
    assert.ok(host.hidden, 'nothing lights up after a danger call');
    assert.equal(host.children.length, 0);
  }
});

test('every ending has its picture, and says that it is an illustration', () => {
  const { showFarewellPortrait } = open();
  for (const [status, facts] of [
    ['approved', {}],
    ['approved', { breathing: 'no' }],
    ['rejected', {}],
  ]) {
    const host = new Element();
    showFarewellPortrait(host, { status, facts: { emergency_type: 'medical', ...facts } });
    const [portrait, note] = host.children;
    const file = readFileSync(new URL(`../public${portrait.children[0].src}`, import.meta.url));
    assert.equal(file.toString('latin1', 8, 12), 'WEBP');
    assert.match(note.textContent, /Unofficial/);
  }
});

test('the goodbye is two gentle sweeps that come to rest', () => {
  const { bbWavePose } = open();
  let [sweeps, last, fastest] = [0, 0, 0];
  for (let ms = 0; ms <= 2700; ms += 5) {
    const { angle } = bbWavePose(ms);
    assert.ok(Math.abs(angle) < 0.3);
    if (last >= -0.13 && angle < -0.13) sweeps += 1;
    fastest = Math.max(fastest, Math.abs(angle - last));
    last = angle;
  }
  assert.equal(sweeps, 2);
  assert.equal(last, 0);
  assert.ok(fastest < 0.013);
});

test('with reduced motion she does not wave', () => {
  const portrait = Object.assign(new Element(), { isConnected: true });
  open({ calm: true }).bbPlayWave(portrait, {});
  assert.equal(portrait.children.length, 0);
});

test('the flag stands exactly on the tapped point, at every edge of the picture', () => {
  const { focusRegion, placeHighlight } = open();
  for (const aspect of [0.5, 1, 1.8])
    for (const x of [0, 0.05, 0.42, 0.95, 1])
      for (const y of [0, 0.03, 0.65, 0.96, 1]) {
        const element = new Element();
        const at = placeHighlight(element, focusRegion({ x, y }, null, aspect, x < 0.5 ? 1 : -1, true), { x, y });
        assert.ok(Math.hypot(at.x - x, at.y - y) < 1e-9);
        assert.equal(element.classList.contains('bb-low'), y < 0.22); // near the top it hangs, to stay on the screen
      }
});

test('for a box the flag stands on its edge, and does not cover what is inside', () => {
  const { placeHighlight } = open();
  const element = new Element();
  const box = { x: 0.1, y: 0.1, w: 0.5, h: 0.5, box: true };
  assert.equal(placeHighlight(element, { ...box, side: 1 }, { x: 0.35, y: 0.35 }).x, 0.6);
  assert.equal(placeHighlight(element, { ...box, side: -1 }, { x: 0.35, y: 0.35 }).x, 0.1);
});

test('every part of her that the camera moves is in the drawing', () => {
  const drawing = vm.runInContext('RESCUER', open());
  const parts = [...camera.matchAll(/guide\.querySelector\('\.([\w-]+)'\)/g)].map(([, name]) => name);
  assert.ok(parts.length >= 4);
  for (const name of parts) assert.ok(drawing.includes(`class="${name}"`), name);
  for (const [, id] of camera.matchAll(/url\(#([\w-]+)\)/g)) assert.ok(drawing.includes(`id="${id}"`), id);
  for (const [, file] of styles.matchAll(/url\('\/([^']+)'\)/g))
    assert.ok(readFileSync(new URL(`../public/${file}`, import.meta.url)));
});
