// The camera's models: one that works is found, and the quota for understanding the operator is left alone.
import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

process.env.GEMINI_API_KEY = 'x';
delete process.env.VISION_MODELS;
delete process.env.GEMINI_MODELS;
const { findProblems } = await import('../ai/photo.js');
const { fastest } = await import('../ai/gemini.js');

const [MAIN, OWN, SPEECH] = ['gemini-3.1-flash-lite', 'gemini-robotics-er-2-preview', 'gemini-3.5-flash-lite'];
const real = globalThis.fetch;
after(() => (globalThis.fetch = real));
let asked;
let working;
beforeEach(() => {
  asked = [];
  // No request leaves the machine.
  globalThis.fetch = async (url) => {
    const model = String(url).match(/models\/([^:]+):/)[1];
    asked.push(model);
    if (!working.includes(model)) return Response.json({ error: { message: 'quota' } }, { status: 429 });
    const text = JSON.stringify([{ kind: 'fire', box_2d: [100, 100, 500, 500] }]);
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  };
});
const look = () => findProblems(Buffer.from('jpeg'));

test('while the main model works, no other is asked', async () => {
  working = [MAIN, OWN, SPEECH];
  assert.equal((await look())[0].kind, 'fire');
  assert.deepEqual(asked, [MAIN]);
});

test("the camera's own backup comes before the one for speech", async () => {
  working = [OWN, SPEECH];
  assert.equal((await look()).length, 1);
  assert.deepEqual(asked, [MAIN, OWN]);
});

test('from the backup for speech the camera takes at most 15 looks a day, and speech can still use it', async () => {
  working = [SPEECH];
  for (let i = 0; i < 15; i++) assert.equal((await look()).length, 1);
  asked = [];
  await assert.rejects(look());
  assert.deepEqual(asked, [MAIN, OWN]);
  await fastest([{ text: 'operator' }], {});
  assert.equal(asked.at(-1), SPEECH);
});
