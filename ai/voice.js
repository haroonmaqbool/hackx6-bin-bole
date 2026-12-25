// Urdu sentence in, audio URL out. Every service returns the same thing, so they can replace each other.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { problem } from '../log.js';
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

// Only the chosen voice speaks: no other service steps in when it fails.
// Returns null then, and the operator's browser uses its own voice so the line is not lost.
// moodOf: the feeling of a sentence (agent/manner.js), for a voice that can act it.
export async function tts(text, provider = VOICE_PROVIDERS[0], moodOf = () => null) {
  const name = SPEAK[provider] ? provider : VOICE_PROVIDERS[0]; // 'retell' with no Retell call connected
  try {
    return await SPEAK[name](text, moodOf);
  } catch (e) {
    console.error(`${name}:`, problem(e));
    return null;
  }
}

// Clips ready to play, by id.
// ponytail: unbounded map, fine for a demo call; cap it for long-running use.
export const CLIPS = new Map();
const clipId = (key) => createHash('sha1').update(key).digest('hex');

// The service is asked only the first time this voice says these words, ever: clips are kept in
// .voice-cache/, so the set sentences play at once and cost nothing after a restart.
const SAVED = env.VOICE_CACHE ? pathToFileURL(`${env.VOICE_CACHE}/`) : new URL('../.voice-cache/', import.meta.url);
const saved = new Set(await readdir(SAVED).catch(() => []));
const recorded = (key) => CLIPS.has(clipId(key)) || saved.has(`${clipId(key)}.mp3`);
const MAKING = new Map(); // words asked for twice at the same moment are made once

// Always a promise, also for a clip made a moment ago: two set lines with the same words stopped the server.
async function audio(key, synthesise) {
  const id = clipId(key);
  if (CLIPS.has(id)) return CLIPS.get(id);
  if (!MAKING.has(id)) {
    const make = async () => {
      const file = new URL(`${id}.mp3`, SAVED);
      let made = await readFile(file).catch(() => null);
      if (!made) {
        made = await synthesise();
        mkdir(SAVED, { recursive: true })
          .then(() => writeFile(file, made))
          .catch(() => {}); // a host without a disk still speaks
      }
      CLIPS.set(id, made);
      return made;
    };
    MAKING.set(
      id,
      make().finally(() => MAKING.delete(id)),
    );
  }
  return MAKING.get(id);
}
const clip = async (key, synthesise) => (await audio(key, synthesise), `/audio/${clipId(key)}.mp3`);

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
// Urdu needs eleven_v3 or eleven_v4: about half a credit a character, and about 2 seconds for a short line.
// Two models, measured on the team's voice. v4 acts: an urgent line is spoken at 206 Hz and a calm one at 155. But it
// blurs some words in every take: طبی was heard as تبھی, and مقام (place) as مکان (house). v3 says them clearly
// and acts little. So v4 speaks only the lines with a feeling that hold no such words, and v3 all others (CLEAR).
// That is too slow to wait for in a call, so a reply is built from recordings (pieces, below).
const ELEVENLABS_VOICE = env.ELEVENLABS_VOICE_ID || 'nPczCjzI2devNBz1zQrb'; // Brian, built in. Library voices need a paid plan

// The plan allows three requests at once, and one more fails. So they take turns: what the operator is waiting
// for goes first, and recording ahead gets what is left.
const MOST_AT_ONCE = 3;
let busy = 0;
const queue = [];
async function inTurn(ask, soon) {
  if (busy >= MOST_AT_ONCE) await new Promise((go) => (soon ? queue.unshift(go) : queue.push(go)));
  else busy++;
  try {
    return await ask();
  } finally {
    if (queue.length) queue.shift()();
    else busy--;
  }
}

const PLAIN_MODEL = env.ELEVENLABS_MODEL || 'eleven_v3';
const ACTING_MODEL = 'eleven_v4';
// How a line is acted: v4 reads words in brackets as a direction and does not say them.
const DIRECTION = {
  urgent: '[urgent]', // about 210 Hz
  firm: '[serious, firm]', // 130
  pleading: '[pleading, voice rising]', // 232
  worried: '[worried]',
  warm: '[gentle, caring]',
  relieved: '[relieved]',
  grave: '[concerned, serious]', // 115, from 142 without it
  gentle: '[gentle, caring]',
};
// These are facts and questions, so every word must be clear: v3 says them, and still sounds concerned or kind.
const CLEAR = new Set(['grave', 'gentle']);
// What is asked of the service for these words, and the key its recording is kept under. reply: all that is said with them.
function takeOf(words, moodOf, reply) {
  const mood = moodOf(words, reply);
  const direction = DIRECTION[mood];
  if (!direction) return { key: ELEVENLABS_VOICE + words, text: words, model_id: PLAIN_MODEL };
  const text = `${direction} ${words}`;
  const model = CLEAR.has(mood) ? PLAIN_MODEL : ACTING_MODEL;
  const key = `${ELEVENLABS_VOICE} ${model} ${text}`;
  return { key, text, model_id: model, voice_settings: { stability: 0.5 } };
}

const askElevenlabs = (take, soon = true) => inTurn(() => requestElevenlabs(take), soon);
const requestElevenlabs = async ({ key, ...body }) =>
  audioOf(
    await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': env.ELEVENLABS_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(body),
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
    console.error('azure hearing:', problem(e));
    return null;
  }
}

// A reply cut into the longest runs of sentences that are already recorded; a sentence never said
// before is a piece of its own. So the set lines play at once and keep their flow, and only new words
// wait for the service: with known = "a۔ b۔" and "d۔", "a۔ b۔ c۔ d۔" -> ["a۔ b۔", "c۔", "d۔"].
export function pieces(text, known) {
  const sentences = text.split(/(?<=[۔؟!?.])\s+/);
  const found = [];
  for (let from = 0, to; from < sentences.length; from = to) {
    to = sentences.length;
    while (to > from + 1 && !known(sentences.slice(from, to).join(' '))) to--;
    found.push(sentences.slice(from, to).join(' '));
  }
  return found;
}

// The set lines are recorded whole before the first call, so each keeps its flow. One at a time, so a
// call in progress is not held up. Recordings are kept: this costs credits once and is instant after that.
// replies: sentences that sound different when they are said together, such as urgent news.
export async function record(lines, moodOf = () => null, replies = []) {
  let ready = 0;
  const takes = [
    ...lines.map((line) => takeOf(line, moodOf)),
    ...replies.flatMap((reply) => pieces(reply, moodOf).map((words) => takeOf(words, moodOf, reply))),
  ];
  const each = [...new Map(takes.map((take) => [take.key, take])).values()];
  for (const take of each) {
    await audio(take.key, () => askElevenlabs(take, false)).then(
      () => ready++,
      (e) => console.error('elevenlabs:', problem(e)),
    );
  }
  console.log(`voice: ${ready} of ${each.length} set lines recorded`);
}

function elevenlabs(text, moodOf) {
  // Each run of sentences with a feeling of its own is a piece, and so is each run already recorded.
  const known = (words) => moodOf(words, text) || recorded(takeOf(words, moodOf, text).key);
  const takes = pieces(text, known).map((words) => takeOf(words, moodOf, text));
  return clip(takes.map(({ key }) => key).join(' '), async () => {
    if (takes.length < 2) return askElevenlabs(takes[0]);
    // New pieces are made at the same moment. MP3 files joined end to end play as one.
    return Buffer.concat(await Promise.all(takes.map((take) => audio(take.key, () => askElevenlabs(take)))));
  });
}

// --- Azure: any sentence in about a second, free up to 500,000 characters a month.
const AZURE_VOICE = env.AZURE_VOICE || 'ur-PK-AsadNeural';
const AZURE_TRIES = 3; // the free tier allows about 20 sentences a minute
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Azure's Urdu voice has no acted styles, so the feeling is in the pace, pitch and loudness of each sentence.
// All in one request, so the reply is still one even clip.
const PROSODY = {
  // No rate here: the operator's page plays urgent news faster, whatever the voice (paceOf).
  urgent: 'pitch="+7%" volume="+15%"',
  firm: 'pitch="-6%" volume="+10%"',
  pleading: 'pitch="+12%" volume="+15%"',
  worried: 'rate="+4%" pitch="+4%"',
  warm: 'rate="-3%" pitch="+2%"',
  relieved: 'rate="-2%" pitch="+4%"',
  grave: 'rate="-3%" pitch="-5%"',
  gentle: 'rate="-3%" pitch="+3%"',
};
// A set line may be more than one sentence, so the longest run with a feeling of its own is taken first.
const acted = (text, moodOf) =>
  pieces(text, moodOf)
    .map((words) => {
      const style = PROSODY[moodOf(words, text)];
      return style ? `<prosody ${style}>${xml(words)}</prosody>` : xml(words);
    })
    .join(' ');

const askAzure = (ssml) =>
  fetch(`https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'bin-bole',
    },
    body: `<speak version="1.0" xml:lang="ur-PK"><voice name="${AZURE_VOICE}">${ssml}</voice></speak>`,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

function azure(text, moodOf) {
  const ssml = acted(text, moodOf);
  return clip(AZURE_VOICE + ssml, async () => {
    let response = await askAzure(ssml);
    for (let tries = 1; response.status === 429 && tries < AZURE_TRIES; tries++) {
      await sleep(1000);
      response = await askAzure(ssml);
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
      else throw e; // per-minute limit: the browser reads this line, and the lines behind it are not held up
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
