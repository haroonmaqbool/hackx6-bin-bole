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
const { CLIPS, record, tts } = await import('../ai/voice.js');
const { ASKING, FACT, LINES, SAY, SOURCE, URGENT, composeReply, moodOf, natural, newState, setLines, urgentNews } =
  await import('../agent/index.js');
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

test('each sentence is acted with its own feeling, and the direction is never part of a plain line', async () => {
  globalThis.fetch = async (url, { body }) => new Response(`<${JSON.parse(body).text}>`);
  const urgent = `${URGENT} ${FACT.breathing.no}`;
  const audio = said(await tts(`${urgent} ${FACT.floor[2]}`, 'elevenlabs', moodOf));
  assert.equal(audio, `<[urgent] ${URGENT}><[serious, firm] ${FACT.breathing.no}><${FACT.floor[2]}>`);
  await record([LINES.thanks], moodOf); // recorded ahead: the same take is played, not made again
  globalThis.fetch = async () => new Response('down', { status: 500 });
  assert.equal(said(await tts(LINES.thanks, 'elevenlabs', moodOf)), `<[gentle, caring] ${LINES.thanks}>`);
});

test('a fact is said by the clear voice; only a line with a feeling is acted', async () => {
  const models = [];
  globalThis.fetch = async (url, { body }) => {
    models.push(JSON.parse(body).model_id);
    return new Response('clip');
  };
  await tts(FACT.emergency_type.medical, 'elevenlabs', moodOf);
  await tts(LINES.location, 'elevenlabs', moodOf);
  await tts(FACT.weapon.knife, 'elevenlabs', moodOf);
  await tts(FACT.breathing.yes, 'elevenlabs', moodOf);
  assert.deepEqual(models, ['eleven_v3', 'eleven_v3', 'eleven_v3', 'eleven_v4']);
});

test('every kind of line has its feeling: heavy news is grave, a question gentle, talk warm, and a number stays plain', () => {
  const grave = [
    ...['emergency_type', 'medical_kind', 'accident_kind', 'danger_kind'].flatMap((slot) => Object.values(FACT[slot])),
    ...[FACT.trapped.yes, FACT.injured.yes, FACT.safe_place.no],
    ...[FACT.weapon.knife, FACT.weapon.gun, FACT.weapon.other],
  ];
  for (const line of grave) assert.equal(moodOf(line), 'grave', line);
  const s = { ...newState(), status: 'active', facts: { emergency_type: 'fire' } };
  const asking = composeReply(s, { slot: 'floor', facts: [], ask: ['floor'], talk: '' }).say;
  assert.equal(moodOf(asking), 'gentle', asking);
  // With an answer before it, the two are said apart, each with its own feeling.
  assert.equal(moodOf(`${asking} ${FACT.trapped.yes}`), null);
  for (const line of [
    ...Object.values(SAY),
    ...Object.values(SOURCE),
    LINES.ai,
    LINES.aiAgain,
    LINES.wait,
    LINES.messageRead,
  ])
    assert.ok(moodOf(line), line);
  // A number must only be clear, and a guess must not sound like news.
  for (const line of [...Object.values(FACT.floor), ...Object.values(FACT.people_count), LINES.photoGuess, LINES.alarm])
    assert.equal(moodOf(line), null, line);
});

test('grave and gentle lines keep the clear voice: the acting one blurs words such as "medical"', async () => {
  const asked = [];
  globalThis.fetch = async (url, { body }) => {
    asked.push(JSON.parse(body));
    return new Response('clip');
  };
  await tts(FACT.medical_kind.chest, 'elevenlabs', moodOf);
  await tts(`ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ ${ASKING.medical_kind}۔`, 'elevenlabs', moodOf);
  await tts(LINES.other, 'elevenlabs', moodOf);
  await tts(SOURCE.tapped, 'elevenlabs', moodOf);
  assert.deepEqual(
    asked.map(({ model_id }) => model_id),
    ['eleven_v3', 'eleven_v3', 'eleven_v3', 'eleven_v4'],
  );
  assert.ok(asked.every(({ text }) => text.startsWith('[')));
});

test('urgent news goes high, low, highest; a fact without "listen now" stays urgent; all of it is recorded ahead', async () => {
  globalThis.fetch = async (url, { body }) => new Response(`<${JSON.parse(body).text}>`);
  const fact = FACT.conscious.no;
  const news = natural({ log: [], facts: { conscious: 'no' }, status: 'active' }, `${URGENT} ${fact}`);
  const plea = news.slice(`${URGENT} ${fact} `.length);
  assert.ok(plea);
  await record(setLines(), moodOf, urgentNews());
  globalThis.fetch = async () => new Response('down', { status: 500 }); // nothing is left to wait for
  assert.equal(
    said(await tts(news, 'elevenlabs', moodOf)),
    `<[urgent] ${URGENT}><[serious, firm] ${fact}><[pleading, voice rising] ${plea}>`,
  );
  assert.equal(said(await tts(fact, 'elevenlabs', moodOf)), `<[urgent] ${fact}>`);
});
