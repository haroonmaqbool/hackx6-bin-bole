// The user's photo: the AI looks at it and says which picture questions are worth asking.
// It describes nothing, so nothing it sees can reach the operator as a fact.
import { fastest } from './gemini.js';
import { PHOTO_PROMPT } from './prompts.js';

const ASKABLE = ['conscious', 'bleeding', 'injured', 'trapped', 'people_count'];
const MOST = 2; // more would keep someone in an emergency answering pictures

export async function lookAt(jpeg) {
  const image = { inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } };
  const out = await fastest([image, { text: PHOTO_PROMPT }], {
    responseMimeType: 'application/json',
    responseSchema: {
      type: 'OBJECT',
      properties: { ask: { type: 'ARRAY', items: { type: 'STRING', enum: ASKABLE } } },
      required: ['ask'],
    },
  });
  return [...new Set(out.ask ?? [])].filter((slot) => ASKABLE.includes(slot)).slice(0, MOST);
}
