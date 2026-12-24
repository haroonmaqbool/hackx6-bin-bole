// The voice when its service is busy, broken or slow: the operator still hears a human-sounding line.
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

test('the feeling is a cue for the voice and a change of pace for Azure', async () => {
  const sent = [];
  globalThis.fetch = async (_, { body }) => (sent.push(body), new Response('x'));
  const mood = (line) => (line === 'شکریہ۔' ? 'warm' : null);
  await tts('شکریہ۔', 'elevenlabs', mood);
  assert.equal(JSON.parse(sent.pop()).text, '[warmly] شکریہ۔');
  await tts('یہ بات ہے۔ شکریہ۔', 'azure', mood);
  assert.match(sent.pop(), /">یہ بات ہے۔ <prosody rate="-5%"[^>]*>شکریہ۔<\/prosody><\/voice>/);
});

test('when the chosen voice fails, Azure says the line', async () => {
  globalThis.fetch = async (url) => (isAzure(url) ? new Response('azure') : new Response('busy', { status: 429 }));
  assert.equal(said(await tts('ناکام۔', 'elevenlabs')), 'azure');
});

test('when the chosen voice is slow, Azure says the line, and the late clip is kept for the next time', async () => {
  let asked = 0;
  globalThis.fetch = async (url) => {
    if (isAzure(url)) return new Response('azure');
    asked++;
    await wait(4800);
    return new Response('late');
  };
  const started = Date.now();
  assert.equal(said(await tts('دیر۔', 'elevenlabs')), 'azure');
  assert.ok(Date.now() - started < 4800);
  await wait(500);
  assert.equal(said(await tts('دیر۔', 'elevenlabs')), 'late');
  assert.equal(asked, 1);
});

test('if Azure stalls while it steps in, the chosen voice is used as soon as it is ready', async () => {
  globalThis.fetch = async (url) => {
    await wait(isAzure(url) ? 7000 : 4700);
    return new Response(isAzure(url) ? 'azure' : 'chosen');
  };
  assert.equal(said(await tts('رکا ہوا۔', 'elevenlabs')), 'chosen');
});

test('with every voice down, the line is not lost: the browser reads it', async () => {
  globalThis.fetch = async () => new Response('down', { status: 500 });
  assert.equal(await tts('سب بند۔', 'elevenlabs'), null);
});
