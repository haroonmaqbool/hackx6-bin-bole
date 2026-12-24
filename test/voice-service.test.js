// The voice when its service is busy or down: no line is lost.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const cache = await mkdtemp(join(tmpdir(), 'voice-'));
Object.assign(process.env, {
  VOICE_CACHE: cache,
  ELEVENLABS_API_KEY: 'x',
  AZURE_SPEECH_KEY: 'x',
  AZURE_SPEECH_REGION: 'test',
});
const { CLIPS, tts } = await import('../ai/voice.js');
const real = globalThis.fetch;
after(async () => {
  globalThis.fetch = real;
  await rm(cache, { recursive: true, force: true });
});
const wait = (ms) => new Promise((next) => setTimeout(next, ms));
const isAzure = (url) => String(url).includes('microsoft');
const said = (url) => CLIPS.get(url.match(/([0-9a-f]{40})/)[1]).toString();

test('a long reply never asks for more than three clips at once, and none is lost', async () => {
  let now = 0;
  let most = 0;
  globalThis.fetch = async (url, { body }) => {
    most = Math.max(most, ++now);
    await wait(15);
    now--;
    return new Response(isAzure(url) ? 'azure' : `<${JSON.parse(body).text}>`);
  };
  const sentences = Array.from({ length: 8 }, (_, i) => `بات ${i}۔`);
  const audio = said(await tts(sentences.join(' '), 'elevenlabs'));
  assert.equal(most, 3);
  assert.equal(audio, sentences.map((s) => `<${s}>`).join(''));
});

test('with every voice down, the line is not lost: the browser reads it', async () => {
  globalThis.fetch = async () => new Response('down', { status: 500 });
  assert.equal(await tts('سب بند۔', 'elevenlabs'), null);
});
