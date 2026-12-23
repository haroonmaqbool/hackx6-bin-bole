// The outside AI services: understand the operator, and speak Urdu.
// Default is Gemini free tier only. Set BRAIN=claude to use Claude for understanding (paid).
import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { SLOTS } from './agent.js';

const env = process.env;
const TIMEOUT_MS = 8000; // past this, the agent asks the operator to repeat

async function gemini(model, parts, generationConfig, timeout = TIMEOUT_MS) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }], generationConfig }),
    signal: AbortSignal.timeout(timeout),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${model} ${r.status}: ${j.error?.message}`);
  return j.candidates[0].content.parts;
}

const GUIDE = `A Pakistani emergency operator is asking a question, in Urdu (Urdu script or Roman Urdu), often mixed with English.
Pick the slot it asks about:
- emergency_type: what happened, what is the emergency (kya hua hai?)
- floor: which floor or storey (kaunsi manzil par?)
- people_count: how many people (kitne log hain?)
- injured: is anyone hurt or bleeding (koi zakhmi hai?)
- trapped: is anyone stuck, can they get out (koi phansa hua hai?)
- breathing: are they breathing, can they breathe (saans le rahe hain?)
- location: where are they, address, area, landmark (kahan par hain?)
- are_you_ai: is this a robot or AI, who is speaking (aap kaun hain?)
- other: anything else, several questions at once, unclear audio, or if unsure.
When unsure, choose other.`;

const slotOf = (s) => (SLOTS.includes(s) ? s : 'other');

// --- Gemini: audio (or typed text) -> transcript + slot in one call ------------
// The free tier swings from 1 s to 30+ s, so ask two models at once and take the first answer.
const HEDGE_MS = 2500;
const MODELS = (env.GEMINI_MODELS || 'gemini-3.1-flash-lite,gemini-3.5-flash-lite').split(',');

async function geminiUnderstand(input) {
  const parts = input.audio
    ? [{ inlineData: { mimeType: input.mime.split(';')[0], data: input.audio.toString('base64') } },
       { text: GUIDE + '\nTranscribe the audio in Urdu script, then pick the slot.' }]
    : [{ text: `${GUIDE}\nQuestion: ${input.text}` }];
  const config = {
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingLevel: 'minimal' },
    responseSchema: {
      type: 'OBJECT',
      properties: { transcript: { type: 'STRING' }, slot: { type: 'STRING', enum: SLOTS } },
      required: ['transcript', 'slot'],
    },
  };
  // To save free quota, the backup model is only asked if the first hasn't answered in HEDGE_MS.
  let done = false;
  return Promise.any(MODELS.map(async (m, i) => {
    if (i) await new Promise((r) => setTimeout(r, i * HEDGE_MS));
    if (done) throw new Error('not needed');
    const out = JSON.parse((await gemini(m, parts, config)).at(-1).text);
    done = true;
    console.log(`  answered by ${m}`);
    return { transcript: out.transcript ?? input.text ?? '', slot: slotOf(out.slot) };
  }));
}

// --- Claude (optional, paid): needs text, so Gemini's transcriber hears first ---
let claude;
async function claudeUnderstand(input) {
  const text = input.audio
    ? (await gemini('gemini-3.5-transcribe', [{ inlineData: { mimeType: input.mime.split(';')[0], data: input.audio.toString('base64') } }])).map((p) => p.text).join('').trim()
    : input.text;
  claude ??= new Anthropic();
  const model = env.CLAUDE_MODEL || 'claude-opus-5-5';
  const r = await claude.beta.messages.create({
    model,
    max_tokens: 2048,
    // Larger models re-run on another model if they decline; Haiku has no server-side fallback.
    ...(model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
    output_config: {
      effort: 'low',
      format: {
        type: 'json_schema',
        schema: { type: 'object', properties: { slot: { type: 'string', enum: SLOTS } }, required: ['slot'], additionalProperties: false },
      },
    },
    system: GUIDE + '\nReply with the slot only.',
    messages: [{ role: 'user', content: text }],
  }, { timeout: TIMEOUT_MS });
  let slot = 'other';
  if (r.stop_reason !== 'refusal') {
    try { slot = slotOf(JSON.parse(r.content.find((b) => b.type === 'text')?.text ?? '').slot); } catch {}
  }
  return { transcript: text, slot };
}

// input: { audio: Buffer, mime } or { text }. Never throws: failure means "please repeat".
export async function understand(input) {
  const t = Date.now();
  try {
    const out = await (env.BRAIN === 'claude' ? claudeUnderstand(input) : geminiUnderstand(input));
    console.log(`understand ${Date.now() - t}ms: "${out.transcript}" -> ${out.slot}`);
    return out;
  } catch (e) {
    console.error(`understand failed after ${Date.now() - t}ms:`, e.errors?.map((x) => x.message) ?? e.message);
    return { transcript: input.text ?? '', slot: null };
  }
}

// --- Speak: Urdu sentence -> audio URL --------------------------------------
// Azure (if AZURE_SPEECH_KEY is set) speaks any sentence live in about a second, free up to
// 500,000 characters a month. Without it, Gemini's free voice is used, which allows only
// ~10 clips a day, so its clips are kept in voices/ and reused.
export const VOICE_PROVIDERS = [env.AZURE_SPEECH_KEY && 'azure', env.UPLIFTAI_API_KEY && 'uplift', 'gemini'].filter(Boolean);
const SPEAK = { azure: (t) => azure(t), uplift: (t) => uplift(t), gemini: (t) => geminiVoice(t) };
export const tts = (text, provider = VOICE_PROVIDERS[0]) => SPEAK[provider](text);

// Uplift AI (Pakistani voices). The free plan is 10 minutes of audio in total, so every clip is kept.
async function uplift(text) {
  const voiceId = env.UPLIFTAI_VOICE_ID || 'v_8eelc901';
  const id = createHash('sha1').update(voiceId + text).digest('hex');
  const file = new URL(`${id}.mp3`, VOICES);
  if (existsSync(file)) return `/audio/${id}.mp3`;
  const r = await fetch('https://api.upliftai.org/v1/synthesis/text-to-speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.UPLIFTAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ voiceId, text, outputFormat: 'MP3_22050_128' }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`uplift voice ${r.status}: ${await r.text()}`);
  await mkdir(VOICES, { recursive: true });
  await writeFile(file, Buffer.from(await r.arrayBuffer()));
  return `/audio/${id}.mp3`;
}

const AZURE_VOICE = env.AZURE_VOICE || 'ur-PK-AsadNeural';
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function azure(text, tries = 3) {
  const id = createHash('sha1').update(AZURE_VOICE + text).digest('hex');
  const file = new URL(`${id}.mp3`, VOICES);
  if (existsSync(file)) return `/audio/${id}.mp3`; // same sentence again: reuse, no need to re-synthesise
  const r = await fetch(`https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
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
  if (r.status === 429 && tries > 0) { // free tier allows about 20 sentences a minute
    await new Promise((res) => setTimeout(res, 5000));
    return azure(text, tries - 1);
  }
  if (!r.ok) throw new Error(`azure voice ${r.status}: ${await r.text()}`);
  await mkdir(VOICES, { recursive: true });
  await writeFile(file, Buffer.from(await r.arrayBuffer()));
  return `/audio/${id}.mp3`;
}

// Gemini's free voice (fallback).
// Free tier: about 10 clips a day and 3 a minute per voice model. Clips are saved in
// voices/ (committed to git), so each sentence is generated once for the whole team.
const VOICES = new URL('./voices/', import.meta.url);
const VOICE = env.TTS_VOICE || 'Kore';
const TTS_MODELS = (env.TTS_MODELS ||
  'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview,gemini-2.5-flash-preview-tts,gemini-2.5-pro-preview-tts').split(',');

async function geminiVoice(text) {
  const id = createHash('sha1').update(VOICE + text).digest('hex');
  const file = new URL(`${id}.wav`, VOICES);
  if (existsSync(file)) return `/audio/${id}.wav`;
  let parts;
  while (!parts && TTS_MODELS.length) {
    try {
      parts = await gemini(TTS_MODELS[0], [{ text }], {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } },
      }, 60000);
    } catch (e) {
      if (!e.message.includes(' 429:')) throw e;
      if (e.message.includes('per day')) console.log(`${TTS_MODELS.shift()}: free voice quota used up for today`);
      else await new Promise((r) => setTimeout(r, 25000)); // per-minute limit
    }
  }
  if (!parts) throw new Error('all voice models are out of free quota for today');
  const { mimeType, data } = parts[0].inlineData;
  let audio = Buffer.from(data, 'base64');
  if (!mimeType.includes('wav')) audio = wav(audio, Number(mimeType.match(/rate=(\d+)/)?.[1] ?? 24000));
  await mkdir(VOICES, { recursive: true });
  await writeFile(file, audio);
  return `/audio/${id}.wav`;
}

// Some voice models return raw 16-bit mono PCM; give it a WAV header so browsers can play it.
function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
