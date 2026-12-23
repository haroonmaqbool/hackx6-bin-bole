// The camera's eyes. On the live picture the AI points out what looks wrong, as boxes. On the photo
// that was sent, it says which picture questions are worth asking.
// Nothing it sees reaches the operator as a fact: only what the user taps does.
import { MARK_KINDS, cleanMarks } from '../agent/index.js';
import { fastest } from './gemini.js';
import { FIND_PROMPT, PHOTO_PROMPT } from './prompts.js';

// Both drew the same boxes on our test scenes. The second is Google's model for finding things in space, but
// its free tier allows only 20 requests a day, so it is asked only if the first is slow or fails.
const MODELS = (process.env.VISION_MODELS || 'gemini-3.1-flash-lite,gemini-robotics-er-2-preview').split(',');
const ASKABLE = ['conscious', 'bleeding', 'injured', 'trapped', 'people_count'];
const MOST = 2; // more would keep someone in an emergency answering pictures

async function look(jpeg, prompt, responseSchema) {
  const image = { inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } };
  return fastest([image, { text: prompt }], { responseMimeType: 'application/json', responseSchema }, MODELS);
}

// Boxes around what looks wrong: [{ kind, x, y, w, h }], from 0 to 1.
export async function findProblems(jpeg) {
  const found = await look(jpeg, FIND_PROMPT, {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: {
        kind: { type: 'STRING', enum: MARK_KINDS },
        box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
      },
      required: ['kind', 'box_2d'],
    },
  });
  if (!Array.isArray(found)) return [];
  return cleanMarks(
    found.map(({ kind, box_2d: box }) => {
      const [top, left, bottom, right] = (box ?? []).map((n) => n / 1000);
      return { kind, x: left, y: top, w: right - left, h: bottom - top };
    }),
  );
}

export async function lookAt(jpeg) {
  const { ask } = await look(jpeg, PHOTO_PROMPT, {
    type: 'OBJECT',
    properties: { ask: { type: 'ARRAY', items: { type: 'STRING', enum: ASKABLE } } },
    required: ['ask'],
  });
  return [...new Set(ask ?? [])].filter((slot) => ASKABLE.includes(slot)).slice(0, MOST);
}
