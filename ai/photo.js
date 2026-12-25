// The camera's eyes. In one look the AI points out what looks wrong, as boxes, and says which picture questions are
// worth asking: one request does both.
// Nothing it sees reaches the operator as a fact: only what the user taps does.
import { MARK_KINDS, cleanMarks } from '../agent/index.js';
import { claudeReady, claudeSees } from './claude.js';
import { MODELS as SPEECH_MODELS, fastest, restOf } from './gemini.js';
import { FIND_PROMPT } from './prompts.js';

// With a Claude key, Claude looks first (claudeFirst below) and these are the backup; without one, they do it all.
// All three find the right things on our test pictures. Each next one is asked only if those before it are slow or fail.
// The second is Google's model for finding things in space: 20 free requests a day, but nothing else needs them.
// The third is also the backup that understands the operator, so the camera may use only a few of its requests.
const MODELS = (
  process.env.VISION_MODELS || 'gemini-3.1-flash-lite,gemini-robotics-er-2-preview,gemini-3.5-flash-lite'
).split(',');
const SPEECH_BACKUPS = SPEECH_MODELS.slice(1);
const MOST_BORROWED = 15; // a day, from the backups for speech
const borrowed = { day: '', times: 0 };
function mayBorrow(model) {
  if (!SPEECH_BACKUPS.includes(model)) return true;
  const day = new Date().toDateString();
  if (borrowed.day !== day) Object.assign(borrowed, { day, times: 0 });
  return ++borrowed.times <= MOST_BORROWED;
}

// The camera's own limit, kept below Google's so that Google's is not reached: requests a minute to each model, by all
// phones together. The last few are only for photos that were sent. A paid key allows a larger CAMERA_PER_MINUTE.
const MINUTE = 60e3;
const PER_MINUTE = Math.max(2, Number(process.env.CAMERA_PER_MINUTE) || 10);
const PER_MINUTE_LIVE = Math.max(1, Math.floor(PER_MINUTE * 0.7));
const requests = new Map(); // by model: when it was asked in the last minute
function lately(model) {
  const times = (requests.get(model) ?? []).filter((at) => Date.now() - at < MINUTE);
  requests.set(model, times);
  return times;
}
const mayAsk = (most) => (model) => {
  if (restOf(model) || lately(model).length >= most || !mayBorrow(model)) return false;
  lately(model).push(Date.now());
  return true;
};
// How long the live camera should wait before it asks, in ms. While its main model rests, so does the live camera: the
// backups are kept for photos that were sent. Claude has no such limit: the looks per call are counted in server.js.
export function liveRest() {
  if (claudeAwake()) return 0;
  const times = lately(MODELS[0]);
  const full = times.length >= PER_MINUTE_LIVE ? times.at(-PER_MINUTE_LIVE) + MINUTE - Date.now() : 0;
  return Math.max(restOf(MODELS[0]), full);
}

const ASKABLE = ['conscious', 'bleeding', 'injured', 'trapped', 'people_count'];
const MOST = 2; // more would keep someone in an emergency answering pictures

const SEEN = {
  type: 'OBJECT',
  properties: {
    boxes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          kind: { type: 'STRING', enum: MARK_KINDS },
          box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
        },
        required: ['kind', 'box_2d'],
      },
    },
    ask: { type: 'ARRAY', items: { type: 'STRING', enum: ASKABLE } },
  },
  required: ['boxes', 'ask'],
};

// Boxes around what looks wrong, [{ kind, x, y, w, h }] from 0 to 1, and the slots worth asking about.
function read({ boxes, ask }) {
  const marks = (Array.isArray(boxes) ? boxes : []).map(({ kind, box_2d: box }) => {
    const [top, left, bottom, right] = (box ?? []).map((n) => n / 1000);
    return { kind, x: left, y: top, w: right - left, h: bottom - top };
  });
  const slots = (Array.isArray(ask) ? ask : []).filter((slot) => ASKABLE.includes(slot));
  return { marks: cleanMarks(marks), ask: [...new Set(slots)].slice(0, MOST) };
}

async function look(jpeg, most, models) {
  const image = { inlineData: { mimeType: 'image/jpeg', data: jpeg.toString('base64') } };
  const config = { responseMimeType: 'application/json', responseSchema: SEEN };
  return read(await fastest([image, { text: FIND_PROMPT }], config, models, mayAsk(most)));
}

// Claude looks first: on our pictures it was quicker and steadier than Gemini, which now and then took over 12 s. The
// guide waits for this answer. Gemini joins when Claude is slow or fails, and the first answer counts.
const HEAD_START_MS = 3000;
const CLAUDE_REST_MS = 30000; // after a failure, so that not every look waits for it
let claudeRestsUntil = 0;
const claudeAwake = () => claudeReady() && Date.now() >= claudeRestsUntil;
const askClaude = async (jpeg) => read(await claudeSees(jpeg, FIND_PROMPT, MARK_KINDS, ASKABLE));
async function claudeFirst(jpeg, gemini) {
  let timer;
  let answered = false;
  const claude = askClaude(jpeg).then(
    (seen) => ((answered = true), seen),
    (e) => {
      claudeRestsUntil = Date.now() + CLAUDE_REST_MS;
      throw e;
    },
  );
  const late = new Promise((done) => (timer = setTimeout(done, HEAD_START_MS)));
  const backup = Promise.race([claude.catch(() => {}), late]).then(() => {
    if (answered) throw new Error('not needed');
    return gemini();
  });
  try {
    return await Promise.any([claude, backup]);
  } finally {
    clearTimeout(timer);
  }
}

// One look at the live picture. It never uses the backups for speech: there is a next look.
const LIVE_MODELS = MODELS.filter((model) => !SPEECH_BACKUPS.includes(model));
export function lookLive(jpeg) {
  const gemini = () => look(jpeg, PER_MINUTE_LIVE, LIVE_MODELS.length ? LIVE_MODELS : MODELS);
  return claudeAwake() ? claudeFirst(jpeg, gemini) : gemini();
}

// A photo that was sent matters more: it may use the whole limit, and Claude is asked even while it rests.
export async function lookAtSent(jpeg) {
  const gemini = () => look(jpeg, PER_MINUTE, MODELS);
  if (claudeAwake()) return claudeFirst(jpeg, gemini);
  try {
    return await gemini();
  } catch (e) {
    if (!claudeReady()) throw e;
    return askClaude(jpeg);
  }
}
