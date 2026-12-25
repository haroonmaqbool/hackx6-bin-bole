// Claude (optional, paid) for understanding in fixed mode. It needs text, so Gemini transcribes first.
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { COLOURS, PICTURES, QUESTIONS, SAY, SLOTS, factLine, fits, kindUnknown, toSlot } from '../agent/index.js';
import { TIMEOUT_MS, audioPart, gemini } from './gemini.js';
import { FOLLOW_UP_PROMPT, GUIDE, ROLE, turnContext } from './prompts.js';

export const claudeReady = () => Boolean(process.env.ANTHROPIC_API_KEY);
// CLAUDE_MODEL in .env picks the planner. As little thinking before the answer as the model allows: every second
// counts on a live call. Haiku can switch it off, Sonnet 5.5 calls that 'between_tools', and newer models
// (Sonnet 5.6, Opus) always think, so there the low effort below keeps it short.
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-6';
const thinkingFor = (model) =>
  model.includes('haiku') ? 'disabled' : model.includes('sonnet-5-5') ? 'between_tools' : 'adaptive';
const THINKING = { type: thinkingFor(MODEL) };

// Live mode: the same plan the Gemini planner returns (ai/live-mode.js), from the operator's words as text.
// Claude takes no audio, so a spoken clip still goes to Gemini.
// One fixed schema and a fixed system prompt, so both are prepared once and reused on every turn.
// Claude writes no words of its own here (no talk, no copy of what was heard): it only chooses, so the
// answer is short and comes back sooner.
const text = { type: 'string' };
// Only what the picture library holds, so no unclear sign can reach the phone.
const picture = { type: 'string', enum: [...PICTURES, ...COLOURS] };
const SHOW = {
  icons: { type: 'array', items: picture },
  answers: { type: 'string', enum: ['none', 'yes_no', 'number', 'choice'] },
  options: {
    type: 'array',
    items: {
      type: 'object',
      properties: { icon: picture, label: text },
      required: ['icon', 'label'],
      additionalProperties: false,
    },
  },
};
const PLAN = jsonSchemaOutputFormat({
  type: 'object',
  properties: {
    slot: { type: 'string', enum: SLOTS },
    say: { type: 'string', enum: ['none', 'summary', ...Object.keys(SAY)] },
    facts: {
      type: 'array',
      items: { type: 'string', enum: ['emergency_type', ...Object.keys(QUESTIONS), 'location'] },
    },
    ask: { type: 'array', items: { type: 'string', enum: Object.keys(QUESTIONS) } },
    recall: { type: 'array', items: { type: 'integer' } },
    repeat: { type: 'boolean' },
    show: { type: 'object', properties: SHOW, required: ['icons', 'answers', 'options'], additionalProperties: false },
  },
  required: ['slot', 'say', 'facts', 'ask', 'recall', 'repeat', 'show'],
  additionalProperties: false,
});

export async function claudePlan(state, event) {
  claude ??= new Anthropic();
  const r = await claude.messages.parse(
    {
      model: MODEL,
      max_tokens: 1024,
      thinking: THINKING,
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

// A JPEG's [width, height], from its frame header.
export function jpegSize(jpeg) {
  for (let at = 2; at + 9 <= jpeg.length && jpeg[at] === 0xff; at += 2 + jpeg.readUInt16BE(at + 2)) {
    const marker = jpeg[at + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return [jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)];
  }
  throw new Error('no size in the JPEG');
}

// The prompt asks for places from 0 to 1000, as Gemini wants them. Claude put those boxes beside the thing: it needs
// real pixels (its docs say so too). So it is asked in pixels, and its boxes are turned back into 0 to 1000 here.
export const inPixels = (prompt, [width, height]) =>
  prompt.replace('from 0 to 1000.', `in pixels. This picture is ${width} pixels wide and ${height} pixels high.`);
export const fromPixels = (box, [width, height]) =>
  box.map((n, i) => Math.min(1000, Math.max(0, Math.round((n * 1000) / (i % 2 ? width : height)))));

// The camera's eyes (ai/photo.js).
export async function claudeSees(jpeg, prompt, kinds, slots) {
  const format = jsonSchemaOutputFormat({
    type: 'object',
    properties: {
      boxes: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: { type: 'string', enum: kinds },
            box_2d: { type: 'array', items: { type: 'integer' } },
          },
          required: ['kind', 'box_2d'],
          additionalProperties: false,
        },
      },
      ask: { type: 'array', items: { type: 'string', enum: slots } },
    },
    required: ['boxes', 'ask'],
    additionalProperties: false,
  });
  claude ??= new Anthropic();
  const size = jpegSize(jpeg);
  const source = { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') };
  const r = await claude.messages.parse(
    {
      model: MODEL,
      max_tokens: 1024,
      thinking: THINKING,
      output_config: { effort: 'low', format },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source },
            { type: 'text', text: inPixels(prompt, size) },
          ],
        },
      ],
    },
    { timeout: TIMEOUT_MS, maxRetries: 0 },
  );
  if (r.stop_reason !== 'end_turn' || !r.parsed_output) throw new Error(`claude stopped: ${r.stop_reason}`);
  console.log(`  photo seen by ${r.model}`);
  const { boxes, ask } = r.parsed_output;
  return { boxes: boxes.map((box) => ({ ...box, box_2d: fromPixels(box.box_2d, size) })), ask };
}

// The operator leads the call, and Claude suggests: it reads the call so far and thinks of what a dispatcher would ask
// next in exactly this situation. Ready picture questions by name, and questions of its own with picture answers
// (agent.planQuestions checks them). Without a key, or if it fails, the operator sees only the set questions.
const FOLLOW_UPS = jsonSchemaOutputFormat({
  type: 'object',
  properties: {
    ask: { type: 'array', items: { type: 'string', enum: Object.keys(QUESTIONS) } },
    own: {
      type: 'array',
      items: {
        type: 'object',
        properties: { question: text, ...SHOW },
        required: ['question', 'icons', 'answers', 'options'],
        additionalProperties: false,
      },
    },
  },
  required: ['ask', 'own'],
  additionalProperties: false,
});
const list = (lines) => lines.map((line) => `- ${line}`).join('\n') || '(nothing)';
export async function followUps(state) {
  if (!claudeReady()) return { ask: [], own: [] };
  const kind = kindUnknown(state) ? null : state.facts.emergency_type; // a call the phone placed: not known yet
  const open = Object.keys(QUESTIONS).filter(
    (slot) => fits(slot, kind) && !Object.hasOwn(state.facts, slot) && !state.skipped.includes(slot),
  );
  claude ??= new Anthropic();
  const r = await claude.messages.parse(
    {
      model: MODEL,
      max_tokens: 1024,
      thinking: THINKING,
      output_config: { effort: 'low', format: FOLLOW_UPS },
      system: [{ type: 'text', text: FOLLOW_UP_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [
        {
          role: 'user',
          content: `Confirmed:
${list(Object.entries(state.facts).map(([slot, value]) => `${slot}: ${value} (${factLine(slot, value)})`))}
Already answered on the phone:
${list(state.answers.map((a) => `${a.question} -> ${a.answer}`))}
Already asked, with no answer (never ask these again):
${list([...state.asked.filter((q) => !state.answers.some((a) => a.question === q)), ...state.skipped])}
What the operator asked last:
${list(
  state.log
    .filter((line) => line.who === 'operator')
    .slice(-4)
    .map((line) => line.text),
)}
Ready questions you may choose by name: ${open.join(', ') || 'none left'}.
`,
        },
      ],
    },
    { timeout: TIMEOUT_MS, maxRetries: 0 },
  );
  if (r.stop_reason !== 'end_turn' || !r.parsed_output) throw new Error(`claude stopped: ${r.stop_reason}`);
  const { ask, own } = r.parsed_output;
  console.log(`suggestions: [${ask}] and ${own.length} of its own`);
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
