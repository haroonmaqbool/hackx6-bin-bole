// The outside AI services: understand the operator, and speak Urdu.
// Default is Gemini free tier only. Set BRAIN=claude to use Claude for understanding (paid).
import Anthropic from '@anthropic-ai/sdk';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { SLOTS, QUESTIONS, confirmed } from './agent.js';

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
- injured: is anyone hurt (koi zakhmi hai?)
- bleeding: is there heavy bleeding (khoon beh raha hai?)
- conscious: is the person awake, conscious, responding (hosh mein hai? behosh hai?)
- patient: who needs help, the caller or someone else (mareez kaun hai? aap ko kya hua ya kisi aur ko?)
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

// To save free quota, the backup model is only asked if the first hasn't answered in HEDGE_MS.
function fastest(parts, config) {
  let done = false;
  return Promise.any(MODELS.map(async (m, i) => {
    if (i) await new Promise((r) => setTimeout(r, i * HEDGE_MS));
    if (done) throw new Error('not needed');
    const out = JSON.parse((await gemini(m, parts, config)).at(-1).text);
    done = true;
    console.log(`  answered by ${m}`);
    return out;
  }));
}

const audioPart = (input) => ({ inlineData: { mimeType: input.mime.split(';')[0], data: input.audio.toString('base64') } });

async function geminiUnderstand(input) {
  const parts = input.audio
    ? [audioPart(input), { text: GUIDE + '\nTranscribe the audio in Urdu script, then pick the slot.' }]
    : [{ text: `${GUIDE}\nQuestion: ${input.text}` }];
  const out = await fastest(parts, {
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingLevel: 'minimal' },
    responseSchema: {
      type: 'OBJECT',
      properties: { transcript: { type: 'STRING' }, slot: { type: 'STRING', enum: SLOTS } },
      required: ['transcript', 'slot'],
    },
  });
  return { transcript: out.transcript ?? input.text ?? '', slot: slotOf(out.slot) };
}

// --- Live mode: the AI hears, remembers the call, and plans the reply -----
// One call per turn. It never writes a fact: it names them, and code
// (agent.composeReply) speaks the sentences.
const ROLE = `You are on a live emergency call in Pakistan, speaking on behalf of a deaf person who cannot speak.
You are talking to a human emergency operator. The deaf person answers you only by tapping pictures on their phone.
Your reply has two parts, and code joins them:
- facts: the names of the confirmed facts to say now. Code speaks each one's sentence. Pick only what was asked, not the whole story.
- talk: your own few words around them, like a calm, polite Pakistani person on the phone: simple everyday Urdu, one short sentence, Urdu script. It may be empty when the facts are enough.
What you can ask the person, by name: floor, people_count, trapped, breathing, injured = is anyone hurt, bleeding = heavy bleeding, conscious = awake or unconscious, patient = who needs help, the caller or someone else.
Hard rules:
- talk must never contain a fact, a number, advice, or a yes/no about the emergency. Never say "ہاں" or agree with what the operator suggests. If talk contains anything like that it is thrown away.
- If the operator asks about something you can ask the person (${Object.keys(QUESTIONS).join(', ')}) and it isn't confirmed, set ask to it, and let talk say you are asking them, e.g. "ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ وہاں کتنے لوگ ہیں۔"
- If they ask anything else you can't know, talk says so, e.g. "معذرت، مجھے یہ معلوم نہیں ہے۔"
- Only say you are asking them when ask is set.
- If they only acknowledge, or ask you to hold, talk is e.g. "جی، میں لائن پر ہوں۔"
- If asked who you are, talk says you are an AI, e.g. "جی، میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا۔"`;

const WHO = { ai: 'you', operator: 'operator', user: 'deaf person tapped' };

// event: { intro: true } | { audio, mime } | { text } | { slot, tapped: 'Urdu fact sentence', answersQuestion }
export async function think(state, event) {
  const t = Date.now();
  const history = state.log.filter((l) => WHO[l.who]).slice(-12).map((l) => `${WHO[l.who]}: ${l.text}`).join('\n') || '(call just started)';
  const now = event.intro ? 'The operator just picked up. In talk, greet them and say you are an AI speaking for someone who cannot speak. Code adds the facts.'
    : event.tapped ? `The deaf person just tapped a new answer: "${event.tapped}"${event.answersQuestion ? ' (this answers what the operator asked)' : ''}. Code tells the operator; talk can be empty.`
    : event.audio ? 'The operator just spoke (audio attached). Put what they said in heard, in Urdu script, then reply.'
    : `The operator just said: "${event.text}". Copy it into heard, then reply.`;
  const prompt = `${ROLE}

Confirmed facts (name: the sentence code will speak):
${confirmed(state).map((f) => '- ' + f).join('\n')}
Call status: ${state.status}.
${state.asks.length ? `You are still waiting for the person to answer about: ${state.asks.join(', ')}.` : ''}

Conversation so far:
${history}

Now: ${now}`;
  const out = await fastest(event.audio ? [audioPart(event), { text: prompt }] : [{ text: prompt }], {
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingLevel: 'low' },
    responseSchema: {
      type: 'OBJECT',
      properties: {
        heard: { type: 'STRING' },
        slot: { type: 'STRING', enum: SLOTS, description: 'what the operator asked about' },
        facts: { type: 'ARRAY', items: { type: 'STRING', enum: [...Object.keys(state.facts), 'location'] } },
        talk: { type: 'STRING' },
        ask: { type: 'STRING', enum: ['none', ...Object.keys(QUESTIONS)] },
      },
      required: ['heard', 'slot', 'facts', 'talk', 'ask'],
    },
  });
  console.log(`think ${Date.now() - t}ms: "${out.heard}" -> facts [${out.facts}] "${out.talk}" (ask ${out.ask})`);
  return { heard: out.heard || event.text || '', slot: slotOf(out.slot), facts: out.facts ?? [], talk: out.talk?.trim() ?? '', ask: out.ask === 'none' ? null : out.ask };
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
export const VOICE_PROVIDERS = [env.UPLIFTAI_API_KEY && 'uplift', env.AZURE_SPEECH_KEY && 'azure', 'gemini'].filter(Boolean);
// Every reply is synthesised fresh when it is said and kept in memory only for this run, never on disk.
// ponytail: unbounded map, fine for a demo call; cap it for long-running use.
export const CLIPS = new Map();
const SPEAK = { azure: (t) => azure(t), uplift: (t) => uplift(t), gemini: (t) => geminiVoice(t) };
// The chosen voice first; if it fails (e.g. Uplift's free minutes run out), the next one speaks.
export async function tts(text, provider = VOICE_PROVIDERS[0]) {
  const order = [provider, ...VOICE_PROVIDERS.filter((p) => p !== provider)];
  for (const p of order) {
    try { return await SPEAK[p](text); } catch (e) { console.error(`${p}:`, e.message); }
  }
  return null;
}

// Uplift AI (Pakistani voices). The free plan is 10 minutes of audio in total, so every clip is kept.
async function uplift(text) {
  const voiceId = env.UPLIFTAI_VOICE_ID || 'v_8eelc901';
  const id = createHash('sha1').update(voiceId + text).digest('hex');
  if (CLIPS.has(id)) return `/audio/${id}.mp3`;
  const r = await fetch('https://api.upliftai.org/v1/synthesis/text-to-speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.UPLIFTAI_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ voiceId, text, outputFormat: 'MP3_22050_128' }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!r.ok) throw new Error(`uplift voice ${r.status}: ${await r.text()}`);
  CLIPS.set(id, Buffer.from(await r.arrayBuffer()));
  return `/audio/${id}.mp3`;
}

const AZURE_VOICE = env.AZURE_VOICE || 'ur-PK-AsadNeural';
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function azure(text, tries = 2) {
  const id = createHash('sha1').update(AZURE_VOICE + text).digest('hex');
  if (CLIPS.has(id)) return `/audio/${id}.mp3`;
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
    await new Promise((res) => setTimeout(res, 1000));
    return azure(text, tries - 1);
  }
  if (!r.ok) throw new Error(`azure voice ${r.status}: ${await r.text()}`);
  CLIPS.set(id, Buffer.from(await r.arrayBuffer()));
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
