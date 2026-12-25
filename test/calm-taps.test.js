// Someone in panic taps the same spot again and again: what must not happen when the screen changes under the finger.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/user/calm-taps.js', import.meta.url), 'utf8');
// taps: [milliseconds, x, y, button]. Returns the buttons that were really pressed.
function pressedBy(taps) {
  const page = vm.createContext({});
  vm.runInContext(source, page);
  return taps.filter(([at, x, y, target]) => !page.isStrayTap({ at, x, y, target })).map(([, , , target]) => target);
}

test('mashing the tick never answers the questions that appear under it', () => {
  const taps = Array.from({ length: 20 }, (_, i) => [i * 250, 200, 600, i < 2 ? 'tick' : i < 9 ? 'dont-know' : 'yes']);
  assert.deepEqual(pressedBy(taps), ['tick', 'tick']);
});

test('after a pause the same spot counts again', () => {
  assert.deepEqual(
    pressedBy([
      [0, 200, 600, 'yes-1'],
      [200, 200, 600, 'yes-2'],
      [900, 200, 600, 'yes-2'],
    ]),
    ['yes-1', 'yes-2'],
  );
});

test('a quick answer somewhere else on the screen counts', () => {
  assert.deepEqual(
    pressedBy([
      [0, 200, 600, 'tick'],
      [450, 90, 400, 'no'],
    ]),
    ['tick', 'no'],
  );
});

test('the same button may be pressed quickly, such as the zoom of the map', () => {
  assert.equal(
    pressedBy([
      [0, 20, 20, 'zoom'],
      [150, 20, 20, 'zoom'],
      [300, 20, 20, 'zoom'],
    ]).length,
    3,
  );
});
