// The picture library: every picture a question names must exist, and only those reach the phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BOOK, PICTURES, cleanShow } from '../agent/index.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every name in the library has its file, and every file its name', () => {
  const files = readdirSync(new URL('../public/pictures', import.meta.url)).filter((f) => f.endsWith('.png'));
  assert.deepEqual(files.map((f) => f.slice(0, -4)).sort(), [...PICTURES].sort());
});

test('every question in the book is drawn from the library, with a different picture for each answer', () => {
  for (const [slot, { icons, options = [] }] of Object.entries(BOOK)) {
    const answers = options.map(({ icon }) => icon);
    for (const name of [...icons, ...answers]) assert.ok(PICTURES.includes(name), `${slot}: ${name}`);
    assert.equal(new Set(answers).size, answers.length, slot);
  }
});

test('every ready question is drawn from the library', () => {
  const source = read('public/user/picture-questions.js');
  const names = [...source.matchAll(/(?:scene: |drawPicture\(|\w+: \[)'([a-z_]+)'/g)].map((m) => m[1]);
  assert.ok(names.length > 30);
  for (const name of names) assert.ok(PICTURES.includes(name), name);
});

test('a picture that is not in the library is dropped', () => {
  const show = { icons: ['window', 'dragon', '../secret'], answers: 'yes_no' };
  assert.deepEqual(cleanShow(show, true).icons, ['window']);
});
