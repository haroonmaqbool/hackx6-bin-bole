// A page's scripts share their names. Two that use the same one break the whole page, though each file is fine alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');

for (const page of ['user/user.html', 'operator/operator.html', 'dashboard/proof.html'])
  test(`no two scripts of ${page} use the same name`, () => {
    const ours = [...read(page).matchAll(/<script src="\/((?:shared|user|operator|dashboard)\/[^"]+)"/g)].map(([, path]) => path);
    assert.ok(ours.length > 5);
    assert.doesNotThrow(() => new vm.Script(ours.map(read).join('\n;\n')));
  });

test('the send button is full exactly when the photo sends itself', () => {
  const [, wait] = read('user/camera.js').match(/SEND_AFTER_MS = (\d+)/);
  const [, fill] = read('user/camera.css').match(/sendingSoon (\d+)ms/);
  assert.equal(fill, wait);
});
