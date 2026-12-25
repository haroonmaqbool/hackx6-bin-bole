// A page's scripts share their names. Two that use the same one break the whole page, though each file is fine alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');

for (const page of ['user/user.html', 'operator/operator.html', 'dashboard/proof.html'])
  test(`no two scripts of ${page} use the same name`, () => {
    const ours = [...read(page).matchAll(/<script src="\/((?:shared|user|operator|dashboard)\/[^"]+)"/g)].map(
      ([, path]) => path,
    );
    assert.ok(ours.length > 5);
    assert.doesNotThrow(() => new vm.Script(ours.map(read).join('\n;\n')));
  });

test('the send button is full exactly when the photo sends itself', () => {
  // One function starts both the last stretch of the button and the timer, with the same time.
  assert.match(read('user/camera.js'), /fill\(1, ms\);\s+sendIn\(ms\);/);
  assert.match(read('user/camera.css'), /transition: transform var\(--fill-ms, 0ms\) linear/);
});
