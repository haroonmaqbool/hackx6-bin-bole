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
  return Promise.any(MODELS.map(async (m) => {
    const out = JSON.parse((await gemini(m, parts, config)).at(-1).text);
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

// --- Speak: Urdu sentence -> recorded wav URL (Gemini TTS, free tier) ---------
// Free tier: about 10 clips a day and 3 a minute per voice model. Clips are saved in
// voices/ (committed to git), so each sentence is generated once for the whole team.
const VOICES = new URL('./voices/', import.meta.url);
const VOICE = env.TTS_VOICE || 'Kore';
const TTS_MODELS = (env.TTS_MODELS ||
  'gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview,gemini-2.5-flash-preview-tts,gemini-2.5-pro-preview-tts').split(',');

export async function tts(text) {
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
