// Fixed mode: what did the operator say, and which slot is it about?
// Gemini's free tier by default. Set BRAIN=claude to use Claude instead (paid).
import { SLOTS, toSlot } from '../agent/index.js';
import { SOUNDS, audioPart, fastest } from './gemini.js';
import { GUIDE, LISTEN } from './prompts.js';

async function geminiUnderstand(input) {
  const parts = input.audio
    ? [
        audioPart(input),
        { text: `${GUIDE}\n${LISTEN}\nIf it is speech, transcribe it in Urdu script, then pick the slot.` },
      ]
    : [{ text: `${GUIDE}\nQuestion: ${input.text}` }];
  const out = await fastest(parts, {
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingLevel: 'minimal' },
    responseSchema: {
      type: 'OBJECT',
      properties: {
        ...(input.audio && { sound: { type: 'STRING', enum: SOUNDS } }),
        transcript: { type: 'STRING' },
        slot: { type: 'STRING', enum: SLOTS },
      },
      required: [...(input.audio ? ['sound'] : []), 'transcript', 'slot'],
      ...(input.audio && { propertyOrdering: ['sound', 'transcript', 'slot'] }),
    },
  });
  if (input.audio && out.sound !== 'speech') return { transcript: '', slot: null, sound: out.sound };
  return { transcript: out.transcript ?? input.text ?? '', slot: toSlot(out.slot) };
}

// Loaded only if it is used.
const claudeUnderstand = async (input) => (await import('./claude.js')).claudeUnderstand(input);

// input: { audio: Buffer, mime } or { text }. Never throws: failure means "please repeat".
export async function understand(input) {
  const started = Date.now();
  try {
    const out = await (process.env.BRAIN === 'claude' ? claudeUnderstand(input) : geminiUnderstand(input));
    console.log(`understand ${Date.now() - started}ms: "${out.transcript}" -> ${out.slot}`);
    return out;
  } catch (e) {
    console.error(`understand failed after ${Date.now() - started}ms:`, e.errors?.map((x) => x.message) ?? e.message);
    return { transcript: input.text ?? '', slot: null };
  }
}
