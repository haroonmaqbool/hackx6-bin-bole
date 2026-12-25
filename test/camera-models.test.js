// The camera's models: one that works is found, and the quota for understanding the operator is left alone.
import assert from 'node:assert/strict';
import { after, beforeEach, mock, test } from 'node:test';

process.env.GEMINI_API_KEY = 'x';
delete process.env.VISION_MODELS;
delete process.env.GEMINI_MODELS;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.CAMERA_PER_MINUTE;
const { liveRest, lookAtSent, lookLive } = await import('../ai/photo.js');
const { fastest } = await import('../ai/gemini.js');

const [MAIN, OWN, SPEECH] = ['gemini-3.1-flash-lite', 'gemini-robotics-er-2-preview', 'gemini-3.5-flash-lite'];
const real = globalThis.fetch;
after(() => ((globalThis.fetch = real), mock.timers.reset()));
mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, 1, 12) });
const later = (seconds) => mock.timers.tick(seconds * 1000);
let asked;
let working;
let claudeDown = false;
let toldClaude;
beforeEach(() => {
  later(3600); // every test starts with a rested camera
  asked = [];
  // No request leaves the machine.
  globalThis.fetch = async (url, options) => {
    if (String(url.url ?? url).includes('anthropic')) {
      asked.push('claude');
      toldClaude = String(options.body);
      if (claudeDown)
        return Response.json({ type: 'error', error: { type: 'api_error', message: 'down' } }, { status: 500 });
      const text = JSON.stringify({ boxes: [{ kind: 'blood', box_2d: [200, 100, 600, 300] }], ask: ['bleeding'] });
      return Response.json({
        id: 'm',
        type: 'message',
        role: 'assistant',
        model: 'claude',
        content: [{ type: 'text', text }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 1 },
      });
    }
    const model = String(url).match(/models\/([^:]+):/)[1];
    asked.push(model);
    if (!working.includes(model)) return Response.json({ error: { message: 'quota' } }, { status: 429 });
    const text = JSON.stringify({
      boxes: [{ kind: 'fire', box_2d: [100, 100, 500, 500] }],
      ask: ['trapped', 'trapped', 'floor'],
    });
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  };
});
// Only the header of a JPEG, 400 wide and 800 high.
const jpeg = Buffer.from('ffd8ffe000040000ffc0000b080320019001011100', 'hex');
const look = async () => (await lookAtSent(jpeg)).marks;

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
  for (let i = 0; i < 15; i++, later(60)) assert.equal((await look()).length, 1);
  asked = [];
  await assert.rejects(look());
  assert.deepEqual(asked, [MAIN, OWN]);
  await fastest([{ text: 'operator' }], {});
  assert.equal(asked.at(-1), SPEECH);
});

test('one request gives the boxes and the questions', async () => {
  working = [MAIN];
  const { marks, ask } = await lookLive(jpeg);
  assert.deepEqual([marks[0].kind, ask], ['fire', ['trapped']]);
  assert.equal(asked.length, 1);
});

test('the camera stays under its own limit, and keeps the last requests of a minute for photos that were sent', async () => {
  working = [MAIN];
  for (let i = 0; i < 7; i++, later(1)) {
    assert.equal(liveRest(), 0);
    await lookLive(jpeg);
  }
  assert.equal(liveRest(), 53000); // until the first of them is a minute old
  for (let i = 0; i < 3; i++) await lookAtSent(jpeg);
  assert.equal(asked.filter((model) => model === MAIN).length, 10);
  await assert.rejects(lookAtSent(jpeg)); // nobody else can look here
  assert.equal(asked.filter((model) => model === MAIN).length, 10);
  later(60); // sent photos count too
  assert.equal(liveRest(), 0);
});

test('a model that is out of quota is not asked again for a while', async () => {
  working = [OWN];
  await lookAtSent(jpeg);
  assert.equal(liveRest(), 30000);
  asked = [];
  await lookAtSent(jpeg);
  assert.deepEqual(asked, [OWN]);
  later(31);
  assert.equal(liveRest(), 0);
});

test('with a Claude key Claude looks first, and Gemini only when Claude fails', async () => {
  working = [MAIN];
  process.env.ANTHROPIC_API_KEY = 'x';
  try {
    // Claude is asked in pixels: from 0 to 1000 it puts the box beside the thing.
    await lookLive(jpeg);
    assert.match(toldClaude, /in pixels\. This picture is 400 pixels wide and 800 pixels high/);
    assert.doesNotMatch(toldClaude, /0 to 1000/);
    asked = [];
    assert.deepEqual((await lookLive(jpeg)).marks, [{ kind: 'blood', x: 0.25, y: 0.25, w: 0.5, h: 0.5 }]);
    assert.deepEqual([(await lookAtSent(jpeg)).ask, liveRest()], [['bleeding'], 0]);
    assert.deepEqual(asked, ['claude', 'claude']);

    asked = [];
    claudeDown = true;
    assert.equal((await lookLive(jpeg)).marks[0].kind, 'fire');
    assert.equal((await lookLive(jpeg)).marks[0].kind, 'fire');
    assert.deepEqual(asked, ['claude', MAIN, MAIN], 'after a failure Claude rests');

    asked = [];
    claudeDown = false;
    working = [];
    assert.equal((await lookAtSent(jpeg)).marks[0].kind, 'blood'); // nobody else can: it is asked all the same
    later(31);
    asked = [];
    await lookLive(jpeg);
    assert.deepEqual(asked, ['claude']);
  } finally {
    claudeDown = false;
    delete process.env.ANTHROPIC_API_KEY;
  }
});
