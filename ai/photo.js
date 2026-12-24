// The camera's eyes. On the live picture the AI points out what looks wrong, as boxes. On the photo
// that was sent, it says which picture questions are worth asking.
// Nothing it sees reaches the operator as a fact: only what the user taps does.
import { MARK_KINDS, cleanMarks } from '../agent/index.js';
import { MODELS as SPEECH_MODELS, fastest } from './gemini.js';
import { FIND_PROMPT, PHOTO_PROMPT } from './prompts.js';

// All three find the right things on our test pictures. Each next one is asked only if those before it are slow or fail.
// The second is Google's model for finding things in space: 20 free requests a day, but nothing else needs them.
// The third is also the backup that understands the operator, so the camera may use only a few of its requests.
const MODELS = (
  process.env.VISION_MODELS || 'gemini-3.1-flash-lite,gemini-robotics-er-2-preview,gemini-3.5-flash-lite'
).split(',');
const SPEECH_BACKUPS = SPEECH_MODELS.slice(1);
const MOST_BORROWED = 15; // a day, from the backups for speech
const borrowed = { day: '', times: 0 };
function mayAsk(model) {
  if (!SPEECH_BACKUPS.includes(model)) return true;
  const day = new Date().toDateString();
  if (borrowed.day !== day) Object.assign(borrowed, { day, times: 0 });
  return ++borrowed.times <= MOST_BORROWED;
}
const ASKABLE = ['conscious', 'bleeding', 'injured', 'trapped', 'people_count'];
const MOST = 2; // more would keep someone in an emergency answering pictures

async function look(jpeg, prompt, responseSchema) {
  const image = { inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } };
  const config = { responseMimeType: 'application/json', responseSchema };
  return fastest([image, { text: prompt }], config, MODELS, mayAsk);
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
