// Claude (optional, paid) for understanding in fixed mode. It needs text, so Gemini transcribes first.
import Anthropic from '@anthropic-ai/sdk';
import { SLOTS, toSlot } from '../agent/index.js';
import { TIMEOUT_MS, audioPart, gemini } from './gemini.js';
import { GUIDE } from './prompts.js';

let claude;
export async function claudeUnderstand(input) {
  const text = input.audio
    ? (await gemini('gemini-3.5-transcribe', [audioPart(input)]))
        .map((p) => p.text)
        .join('')
        .trim()
    : input.text;
  claude ??= new Anthropic();
  const model = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
  const r = await claude.beta.messages.create(
    {
      model,
      max_tokens: 2048,
      // Larger models re-run on another model if they decline; Haiku has no server-side fallback.
      ...(model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
      output_config: {
        effort: 'low',
        format: {
          type: 'json_schema',
          schema: {
            type: 'object',
            properties: { slot: { type: 'string', enum: SLOTS } },
            required: ['slot'],
            additionalProperties: false,
          },
        },
      },
      system: GUIDE + '\nReply with the slot only.',
      messages: [{ role: 'user', content: text }],
    },
    { timeout: TIMEOUT_MS },
  );
  let slot = 'other';
  if (r.stop_reason !== 'refusal') {
    try {
      slot = toSlot(JSON.parse(r.content.find((b) => b.type === 'text')?.text ?? '').slot);
    } catch {}
  }
  return { transcript: text, slot };
}
