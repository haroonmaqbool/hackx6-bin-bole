// Claude (optional, paid) for understanding in fixed mode. It needs text, so Gemini transcribes first.
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { QUESTIONS, SLOTS, toSlot } from '../agent/index.js';
import { TIMEOUT_MS, audioPart, gemini } from './gemini.js';
import { GUIDE, ROLE, turnContext } from './prompts.js';

export const claudeReady = () => Boolean(process.env.ANTHROPIC_API_KEY);

// Live mode: the same plan the Gemini planner returns (ai/live-mode.js), from the operator's words as text.
// Claude takes no audio, so a spoken clip still goes to Gemini.
// One fixed schema and a fixed system prompt, so both are prepared once and reused on every turn.
const text = { type: 'string' };
const PLAN = jsonSchemaOutputFormat({
  type: 'object',
  properties: {
    heard: text,
    slot: { type: 'string', enum: SLOTS },
    facts: {
      type: 'array',
      items: { type: 'string', enum: ['emergency_type', ...Object.keys(QUESTIONS), 'location'] },
    },
    talk: text,
    ask: { type: 'string', enum: ['none', ...Object.keys(QUESTIONS)] },
    also: {
      type: 'array',
      items: { type: 'string', enum: ['emergency_type', 'location', ...Object.keys(QUESTIONS)] },
    },
    recheck: { type: 'boolean' },
    show: {
      type: 'object',
      properties: {
        icons: { type: 'array', items: text },
        answers: { type: 'string', enum: ['none', 'yes_no', 'number', 'choice'] },
        options: {
          type: 'array',
          items: {
            type: 'object',
            properties: { icon: text, label: text },
            required: ['icon', 'label'],
            additionalProperties: false,
          },
        },
      },
      required: ['icons', 'answers', 'options'],
      additionalProperties: false,
    },
  },
  required: ['heard', 'slot', 'facts', 'talk', 'ask', 'also', 'recheck', 'show'],
  additionalProperties: false,
});

export async function claudePlan(state, event) {
  claude ??= new Anthropic();
  const r = await claude.messages.parse(
    {
      // Haiku: the fastest and cheapest model, and this is a small sorting job.
      model: process.env.CLAUDE_MODEL || 'claude-haiku-5-5',
      max_tokens: 1024,
      thinking: { type: 'disabled' }, // every second counts on a live call
      output_config: { effort: 'low', format: PLAN },
      system: [{ type: 'text', text: ROLE, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: turnContext(state, event) }],
    },
    { timeout: TIMEOUT_MS, maxRetries: 0 }, // a slow or failed answer is covered by the other model, not a retry
  );
  if (r.stop_reason !== 'end_turn' || !r.parsed_output) throw new Error(`claude stopped: ${r.stop_reason}`);
  const { input_tokens, output_tokens, cache_read_input_tokens } = r.usage;
  console.log(
    `  answered by ${r.model} (${input_tokens} in, ${cache_read_input_tokens ?? 0} cached, ${output_tokens} out)`,
  );
  return r.parsed_output;
}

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
