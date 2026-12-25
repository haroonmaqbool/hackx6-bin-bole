// The caller's screen in Punjabi: every word of the app has its Punjabi, and what was really said is left alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { PUNJABI, inPunjabi } = vm.runInNewContext(`${read('public/user/language.js')}\n;({ PUNJABI, inPunjabi })`, {});
const URDU = /[\u0600-\u06ff]/;

// Every Urdu text the caller's page can show, as it is written in the code.
function shownToTheCaller() {
  const scripts = [
    'user/user.js',
    'user/picture-questions.js',
    'user/my-answers.js',
    'user/camera.js',
    'shared/operator-message.js',
  ]
    .map((path) => read(`public/${path}`).replace(/const FAMILY_TEXT = `[^`]*`/, '')) // for the family, not the caller
    .concat(read('agent/call.js').match(/export function screenLine[\s\S]*?\n}/)[0])
    .concat(read('agent/call.js').match(/const COMPANY = \[[\s\S]*?\n\];/)[0]) // the kind lines while help is coming
    .join('\n')
    .replace(/^\s*\/\/.*$/gm, '');
  const quoted = [...scripts.matchAll(/'([^'\n]*)'/g)].map(([, text]) => text);
  const tagged = [...`${scripts}${read('public/user/user.html')}`.matchAll(/>([^<>`${}]+)</g)].map(([, text]) => text);
  return [...new Set([...quoted, ...tagged].map((text) => text.trim()).filter((text) => URDU.test(text)))];
}

test('every Urdu word on the caller screen has its Punjabi', () => {
  const shown = shownToTheCaller();
  assert.ok(shown.length > 80, `only ${shown.length} found`);
  assert.deepEqual(
    shown.filter((text) => !Object.hasOwn(PUNJABI, text)),
    [],
  );
});

test('no Punjabi is kept for words the app no longer shows', () => {
  const shown = shownToTheCaller();
  assert.deepEqual(
    Object.keys(PUNJABI).filter((text) => !shown.includes(text)),
    [],
  );
});

test('the minutes are kept, and unknown words stay as they are', () => {
  assert.equal(inPunjabi('مدد 7 منٹ دور ہے'), 'مدد 7 منٹ دور اے');
  assert.equal(inPunjabi('باہر آ جائیں'), 'باہر آ جائیں');
});
