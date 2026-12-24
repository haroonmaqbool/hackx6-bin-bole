// Live mode: the AI hears the operator, remembers the call, and plans the reply, in one request.
// It never writes a fact: it names them, and composeReply (agent/safety-gate.js) speaks the sentences.
import { QUESTIONS, SAY, SLOTS, toSlot } from '../agent/index.js';
import { problem } from '../log.js';
import { claudePlan, claudeReady } from './claude.js';
import { SOUNDS, audioPart, fastest } from './gemini.js';
import { turnPrompt } from './prompts.js';

// Gemini's plan. It also hears: a clip from the microphone is transcribed and answered in one request.
function geminiPlan(state, event) {
  const prompt = turnPrompt(state, event);
  return fastest(event.audio ? [audioPart(event), { text: prompt }] : [{ text: prompt }], {
    responseMimeType: 'application/json',
    thinkingConfig: { thinkingLevel: 'low' },
    responseSchema: {
      type: 'OBJECT',
      properties: {
        ...(event.audio && { sound: { type: 'STRING', enum: SOUNDS } }),
        heard: { type: 'STRING' },
        slot: { type: 'STRING', enum: SLOTS, description: 'what the operator asked about' },
        facts: { type: 'ARRAY', items: { type: 'STRING', enum: [...Object.keys(state.facts), 'location'] } },
        talk: { type: 'STRING' },
        say: { type: 'STRING', enum: ['none', 'summary', ...Object.keys(SAY)] },
        ask: { type: 'ARRAY', items: { type: 'STRING', enum: Object.keys(QUESTIONS) } },
        recall: { type: 'ARRAY', items: { type: 'INTEGER' } },
        repeat: { type: 'BOOLEAN' },
        recheck: { type: 'BOOLEAN' },
        show: {
          type: 'OBJECT',
          properties: {
            // Picture names are free text here: Gemini refuses a list this long. cleanShow drops unknown ones.
            icons: { type: 'ARRAY', items: { type: 'STRING' } },
            answers: { type: 'STRING', enum: ['none', 'yes_no', 'number', 'choice'] },
            options: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  icon: { type: 'STRING' },
                  label: { type: 'STRING' },
                },
                required: ['icon', 'label'],
              },
            },
          },
        },
      },
      required: [...(event.audio ? ['sound'] : []), 'heard', 'slot', 'facts', 'talk', 'ask'],
      ...(event.audio && {
        propertyOrdering: [
          'sound',
          'heard',
          'slot',
          'say',
          'facts',
          'talk',
          'ask',
          'recall',
          'repeat',
          'recheck',
          'show',
        ],
      }),
    },
  });
}

// With a Claude key, the operator's words as text go to Claude first. Gemini is asked too if Claude
// fails or is slow, and the first plan wins.
const HEDGE_MS = 2500;
function plan(state, event) {
  if (event.audio || !claudeReady()) return geminiPlan(state, event);
  let answered = false;
  const first = claudePlan(state, event).then((out) => ((answered = true), out));
  first.catch((e) => console.error('  claude:', problem(e)));
  const backup = new Promise((start) => {
    first.catch(start);
    setTimeout(start, HEDGE_MS);
  })
    .then(() => {
      if (answered) throw new Error('not needed');
      return geminiPlan(state, event);
    })
    // "I can't ask that" is the one answer worth waiting for Claude to confirm: it knows the phone's screens best.
    .then((out) => (out.slot === 'other' ? first.catch(() => out) : out));
  return Promise.any([first, backup]);
}

// event: { intro: true } | { audio, mime } | { text } | { slot, tapped: 'Urdu fact sentence', answersQuestion }
export async function think(state, event) {
  const started = Date.now();
  const out = await plan(state, event);
  console.log(
    `think ${Date.now() - started}ms: ${out.sound ?? 'text'} -> ${toSlot(out.slot)}, say ${out.say}, facts [${out.facts}] (ask ${out.ask})`,
  );
  if (event.audio && (out.sound !== 'speech' || !out.heard?.trim()))
    return { sound: out.sound === 'noise' ? 'noise' : 'unclear' };
  return {
    sound: 'speech',
    heard: out.heard || event.text || '',
    slot: toSlot(out.slot),
    facts: out.facts ?? [],
    talk: out.talk?.trim() ?? '',
    say: out.say ?? 'none',
    ask: [out.ask ?? []].flat().filter((slot) => slot && slot !== 'none'),
    recall: out.recall ?? [],
    repeat: out.repeat === true,
    recheck: out.recheck === true,
    show: out.show,
  };
}
