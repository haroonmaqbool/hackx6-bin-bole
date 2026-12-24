// A second pair of eyes for the camera. Gemini draws the boxes (ai/photo.js); a vision transformer on this phone then
// looks at each box on its own. Only when both see the same thing may the rescuer plant the flag without a tap.
// What both see on the photo that is sent is told to the operator as a guess, never as a fact (PHOTO_SHOWS in
// agent/facts.js). Without it the camera works as before.

const SURE = 0.6; // from 139 photos set small in a phone picture: 48 of 49 emergencies, 0 of 90 ordinary scenes
const EDGE = 1.05; // look at the box and a little around it
const SLOWEST_MS = 4000; // later than this the user has probably tapped
const SLOW_LINE = 1.5; // megabits a second
const SIGHT_SIDE = 448; // pixels: twice what the model needs
const ALIKE = { smoke: 'fire' }; // a burning house is both, so their scores count together

// kinds: how likely each kind is, from 0 to 1, with "none" for an ordinary scene. Does that confirm this box?
// The score if it does, else 0.
function agrees(kinds, kind) {
  const scores = {};
  for (const [seen, score] of Object.entries(kinds))
    scores[ALIKE[seen] ?? seen] = (scores[ALIKE[seen] ?? seen] ?? 0) + score;
  const [seen, score] = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return seen !== 'none' && score >= SURE && seen === (ALIKE[kind] ?? kind) ? score : 0;
}

// The part of the picture in and just around a box, in pixels. Nothing more: with the street around a small box,
// the model was sure of only 6 of the same 49 emergencies.
function closeUp({ x, y, w, h }, width, height) {
  const part = (middle, length) => {
    const size = Math.min(1, length * EDGE);
    return [Math.max(0, Math.min(1 - size, middle - size / 2)), size];
  };
  const [left, wide] = part(x + w / 2, w);
  const [top, high] = part(y + h / 2, h);
  return { left: left * width, top: top * height, width: wide * width, height: high * height };
}

function makeSight() {
  let worker;
  let ready = false;
  let asked = 0;
  const waiting = new Map(); // question number: who wants the answer

  function giveUp() {
    ready = false;
    worker?.terminate();
    for (const answer of waiting.values()) answer(null);
    waiting.clear();
  }

  // About 90 MB the first time; the browser then keeps it. Not on a connection that is slow or saving data: the call
  // itself needs it. Judged by speed, not by the browser's "3g": that also means good Wi-Fi with far-away servers.
  // (An iPhone does not tell.)
  function load() {
    if (worker) return;
    const line = navigator.connection;
    if (line?.saveData || /2g/.test(line?.effectiveType ?? '') || line?.downlink < SLOW_LINE) return;
    try {
      worker = new Worker('/user/sight-worker.js', { type: 'module' });
    } catch {
      worker = { terminate() {} }; // too old a browser: do not try again
      return;
    }
    worker.onerror = giveUp;
    worker.onmessage = ({ data }) => {
      if (data.type === 'ready') ready = true;
      if (data.type === 'error') giveUp();
      if (data.type !== 'result') return;
      waiting.get(data.id)?.(data.kinds);
      waiting.delete(data.id);
    };
  }

  // What the model sees around one box, or null if it can't tell in time.
  function look(picture, box, ms) {
    const { left, top, width, height } = closeUp(box, picture.width, picture.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIGHT_SIDE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(picture, left, top, width, height, 0, 0, SIGHT_SIDE, SIGHT_SIDE);
    const { data } = context.getImageData(0, 0, SIGHT_SIDE, SIGHT_SIDE);
    const id = ++asked;
    return new Promise((resolve) => {
      waiting.set(id, resolve);
      setTimeout(() => waiting.delete(id) && resolve(null), ms);
      worker.postMessage({ id, data, width: SIGHT_SIDE, height: SIGHT_SIDE }, [data.buffer]);
    });
  }

  // The box that the model is most sure of, with its score. No box if it is unsure, slow or not loaded.
  async function confirm(picture, boxes) {
    if (!ready) {
      load(); // the connection may be better by now
      return { looked: false };
    }
    const until = performance.now() + SLOWEST_MS;
    let best = { looked: true };
    for (const box of boxes) {
      if (!ready || performance.now() >= until) break;
      const kinds = await look(picture, box, until - performance.now());
      const score = kinds ? agrees(kinds, box.kind) : 0;
      if (score > (best.score ?? 0)) best = { looked: true, box, score };
    }
    return best;
  }

  return { load, confirm };
}
