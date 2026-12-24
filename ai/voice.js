// Urdu sentence in, audio URL out. Every service returns the same thing, so they can replace each other.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { TIMEOUT_MS, gemini } from './gemini.js';

const { env } = process;

// The services with a key, best voice first. Gemini is the last resort: about 10 clips a day.
export const VOICE_PROVIDERS = [
  env.UPLIFTAI_API_KEY && 'uplift',
  env.AZURE_SPEECH_KEY && 'azure',
  env.ELEVENLABS_API_KEY && 'elevenlabs',
  'gemini',
].filter(Boolean);
const SPEAK = { uplift, azure, elevenlabs, gemini: geminiVoice };

// The chosen voice first; if it fails (e.g. Uplift's free minutes run out), the next one speaks.
// Returns null when none works, and the operator's browser then uses its own voice.
export async function tts(text, provider = VOICE_PROVIDERS[0]) {
  for (const name of new Set([provider, ...VOICE_PROVIDERS])) {
    if (!SPEAK[name]) continue; // e.g. 'retell' with no Retell call connected: Retell speaks itself
    try {
      return await SPEAK[name](text);
    } catch (e) {
      console.error(`${name}:`, e.message);
    }
  }
  return null;
}

// Clips made during this run, by id. Kept in memory, never on disk.
// ponytail: unbounded map, fine for a demo call; cap it for long-running use.
export const CLIPS = new Map();
const clipId = (key) => createHash('sha1').update(key).digest('hex');

// The URL of a clip. The service is asked only the first time this voice says this sentence, ever:
// clips are kept in .voice-cache/, so the set sentences play at once and cost nothing after a restart.
const SAVED = new URL('../.voice-cache/', import.meta.url);
async function clip(key, synthesise) {
  const id = clipId(key);
  if (!CLIPS.has(id)) {
    const file = new URL(`${id}.mp3`, SAVED);
    let audio = await readFile(file).catch(() => null);
    if (!audio) {
      audio = await synthesise();
      mkdir(SAVED, { recursive: true })
        .then(() => writeFile(file, audio))
        .catch(() => {}); // a host without a disk still speaks
    }
    CLIPS.set(id, audio);
  }
  return `/audio/${id}.mp3`;
}

async function audioOf(response, name) {
  if (!response.ok) throw new Error(`${name} voice ${response.status}: ${await response.text()}`);
  return Buffer.from(await response.arrayBuffer());
}

// --- Uplift AI: Pakistani voices. The free plan is 10 minutes of audio in total.
function uplift(text) {
  const voiceId = env.UPLIFTAI_VOICE_ID || 'v_8eelc901';
  return clip(voiceId + text, async () =>
    audioOf(
      await fetch('https://api.upliftai.org/v1/synthesis/text-to-speech', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.UPLIFTAI_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ voiceId, text, outputFormat: 'MP3_22050_128' }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
      'uplift',
    ),
  );
}

// --- ElevenLabs: the same voices Retell uses, without paying Retell by the minute.
// Urdu needs the eleven_v3 model: about 1 credit a character, and about 1 second per 20 characters.
// ponytail: long lines are made as two halves at once (plans allow 2+ requests at a time); more if lines grow.
const ELEVENLABS_VOICE = env.ELEVENLABS_VOICE_ID || 'nPczCjzI2devNBz1zQrb'; // Brian, built in. Library voices need a paid plan

const askElevenlabs = async (text) =>
  audioOf(
    await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ text, model_id: env.ELEVENLABS_MODEL || 'eleven_v3' }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
    'elevenlabs',
  );

// Azure also listens, free (5 hours a month): the operator's clip becomes text in about half a second, so a
// spoken question takes the same fast path as a typed one (ai/quick.js, then Claude).
// '' means nobody spoke; null means it could not listen, and Gemini listens instead.
export async function hear({ audio, mime }) {
  if (!env.AZURE_SPEECH_KEY) return null;
  const form = new FormData();
  form.set('audio', new Blob([audio], { type: mime.split(';')[0] }), 'clip');
  form.set('definition', JSON.stringify({ locales: ['ur-IN'] })); // Azure hears Urdu as ur-IN only; ur-PK is a voice
  try {
    const r = await fetch(
      `https://${env.AZURE_SPEECH_REGION || 'eastus'}.api.cognitive.microsoft.com/speechtotext/transcriptions:transcribe?api-version=2024-11-15`,
      {
        method: 'POST',
        headers: { 'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY },
        body: form,
        signal: AbortSignal.timeout(4000), // leaves Gemini time to listen instead
      },
    );
    if (!r.ok) throw new Error(`${r.status}: ${await r.text()}`);
    return (await r.json()).combinedPhrases
      .map((phrase) => phrase.text)
      .join(' ')
      .trim();
  } catch (e) {
    console.error('azure hearing:', e.message);
    return null;
  }
}

// Two halves at a sentence end, as even as possible: "a۔ b۔ c۔" -> ["a۔ b۔", "c۔"].
export function halves(text) {
  const sentences = text.split(/(?<=[۔؟!?.])\s+/);
  if (text.length < 80 || sentences.length < 2) return [text];
  let best = 1;
  for (let i = 1; i < sentences.length; i++) {
    const gap = (i) => Math.abs(text.length - 2 * sentences.slice(0, i).join(' ').length);
    if (gap(i) < gap(best)) best = i;
  }
  return [sentences.slice(0, best).join(' '), sentences.slice(best).join(' ')];
}

function elevenlabs(text) {
  // MP3 files joined end to end play as one.
  return clip(ELEVENLABS_VOICE + text, async () => Buffer.concat(await Promise.all(halves(text).map(askElevenlabs))));
}

// --- Azure: any sentence in about a second, free up to 500,000 characters a month.
const AZURE_VOICE = env.AZURE_VOICE || 'ur-PK-AsadNeural';
const AZURE_TRIES = 3; // the free tier allows about 20 sentences a minute
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const askAzure = (text) =>
  fetch(`https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'bin-bole',
    },
    body: `<speak version="1.0" xml:lang="ur-PK"><voice name="${AZURE_VOICE}">${xml(text)}</voice></speak>`,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

function azure(text) {
  return clip(AZURE_VOICE + text, async () => {
    let response = await askAzure(text);
    for (let tries = 1; response.status === 429 && tries < AZURE_TRIES; tries++) {
      await sleep(1000);
      response = await askAzure(text);
    }
    return audioOf(response, 'azure');
  });
}

// --- Gemini's free voice (last resort).
// Free tier: about 10 clips a day and 3 a minute per voice model. Clips are saved in
// voices/ (committed to git), so each sentence is generated once for the whole team.
const SAVED_CLIPS = new URL('../voices/', import.meta.url);
const GEMINI_VOICE = env.TTS_VOICE || 'Kore';
const TTS_MODELS = (
  env.TTS_MODELS ||
  'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview,gemini-2.5-flash-preview-tts,gemini-2.5-pro-preview-tts'
).split(',');

async function geminiVoice(text) {
  const id = clipId(GEMINI_VOICE + text);
  const file = new URL(`${id}.wav`, SAVED_CLIPS);
  if (existsSync(file)) return `/audio/${id}.wav`;
  let parts;
  while (!parts && TTS_MODELS.length) {
    try {
      parts = await gemini(
        TTS_MODELS[0],
        [{ text }],
        {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_VOICE } } },
        },
        60000,
      );
    } catch (e) {
      if (!e.message.includes(' 429:')) throw e;
      if (e.message.includes('per day')) console.log(`${TTS_MODELS.shift()}: free voice quota used up for today`);
      else await sleep(25000); // per-minute limit
    }
  }
  if (!parts) throw new Error('all voice models are out of free quota for today');
  const { mimeType, data } = parts[0].inlineData;
  let audio = Buffer.from(data, 'base64');
  if (!mimeType.includes('wav')) audio = wav(audio, Number(mimeType.match(/rate=(\d+)/)?.[1] ?? 24000));
  await mkdir(SAVED_CLIPS, { recursive: true });
  await writeFile(file, audio);
  return `/audio/${id}.wav`;
}

// Some voice models return raw 16-bit mono PCM; give it a WAV header so browsers can play it.
function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
