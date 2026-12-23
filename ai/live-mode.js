// Live mode: the AI hears the operator, remembers the call, and plans the reply, in one request.
// It never writes a fact: it names them, and composeReply (agent/safety-gate.js) speaks the sentences.
import { QUESTIONS, SLOTS, toSlot } from '../agent/index.js';
import { audioPart, fastest } from './gemini.js';
import { turnPrompt } from './prompts.js';

// event: { intro: true } | { audio, mime } | { text } | { slot, tapped: 'Urdu fact sentence', answersQuestion }
export async function think(state, event) {
  const started = Date.now();
  const prompt = turnPrompt(state, event);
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
  console.log(`think ${Date.now() - started}ms: "${out.heard}" -> facts [${out.facts}] "${out.talk}" (ask ${out.ask})`);
  return {
    heard: out.heard || event.text || '',
    slot: toSlot(out.slot),
    facts: out.facts ?? [],
    talk: out.talk?.trim() ?? '',
    ask: out.ask === 'none' ? null : out.ask,
  };
}
