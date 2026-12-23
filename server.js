// Connects the two browsers. Pages send taps and voice clips with POST;
// the server pushes state and "say" lines back over Server-Sent Events.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import * as agent from './agent/index.js';
import { think } from './ai/live-mode.js';
import { understand } from './ai/fixed-mode.js';
import { lookAt } from './ai/photo.js';
import { tts, VOICE_PROVIDERS, CLIPS } from './ai/voice.js';

const PORT = process.env.PORT || 3000;
const ANSWER_WAIT_MS = 20000; // how long the user gets to answer a picture question

// ponytail: one global call, since the demo runs one. Key state by call id for real use.
let state = agent.newState();
let waitTimer;
let voice = VOICE_PROVIDERS[0]; // switchable from the operator page, to compare voices
// live: the AI plans every reply; code speaks the facts (agent.composeReply). fixed: only the set sentences.
const MODES = ['live', 'fixed'];
let mode = 'live';
const clients = new Set();
const photos = new WeakMap(); // the photo of each call, by its state: gone from memory when the call is

const send = (event, data) => {
  for (const c of clients) c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};
// elapsed, not a clock time: the phones' clocks may disagree with the server's.
const view = () => {
  const line = state.status === 'idle' ? { icons: [], text: '' } : agent.screenLine(state);
  return { ...state, help: state.help && { ...state.help, elapsed: Date.now() - state.help.startedAt }, screen: line.text, screenIcons: line.icons, camera: agent.mayPhotograph(state) };
};
const publish = () => send('state', view());

async function speak(lines, urgent = false) {
  for (const text of lines) {
    state.log.push({ who: 'ai', text });
    const audio = await tts(text, voice);
    send('say', { text, audio, urgent });
    urgent = false; // only the first line cuts off what is playing
  }
  publish();
}

// The user doesn't know, or ran out of time: tell the operator if they were waiting, and move on.
async function skipQuestion() {
  const say = agent.skip(state);
  armWaitTimer();
  publish();
  if (say.length) await speak(say);
}

// If the user never answers, say so instead of leaving the operator hanging.
function armWaitTimer() {
  clearTimeout(waitTimer);
  const slot = state.pending;
  if (!slot) return;
  waitTimer = setTimeout(() => {
    if (state.pending !== slot) return;
    skipQuestion();
  }, ANSWER_WAIT_MS);
}

// Live mode: the AI plans the reply and agent.composeReply builds what is spoken from it.
// If the AI fails or is slow, fall back to the fixed sentences.
async function live(event, fallback) {
  const call = state;
  try {
    const r = await think(state, event);
    if (state !== call) return {}; // reset while the AI was thinking: this reply is for an old call
    if (r.heard && !event.intro && !event.slot) state.log.push({ who: 'operator', text: r.heard });
    const { say, ask, blocked } = agent.composeReply(state, r, event);
    if (blocked) {
      console.log(`  gate blocked (${blocked})`);
      state.log.push({ who: 'gate', text: `blocked the AI's own words: ${blocked}` });
    }
    if (ask) agent.askUser(state, ask);
    await speak([say]);
    return r;
  } catch (e) {
    console.error('think failed:', e.errors?.map((x) => x.message) ?? e.message);
    if (state === call) await speak(fallback());
    return {};
  }
}

async function handleQuestion(input) {
  if (mode === 'live') {
    const r = await live(input, () => [agent.LINES.repeat]);
    armWaitTimer();
    return { text: r.heard, slot: r.slot };
  }
  const { transcript, slot } = await understand(input);
  state.log.push({ who: 'operator', text: transcript || '(unclear)' });
  // No answer in time, or nothing heard: ask to repeat rather than guess.
  await speak(slot && transcript ? agent.answer(state, slot).say : [agent.LINES.repeat]);
  armWaitTimer();
  return { text: transcript, slot };
}

// The user's photo goes to the operator as it is. The AI looks at it only to choose the next picture question.
async function receivePhoto(jpeg, flag) {
  if (jpeg.toString('hex', 0, 3) !== 'ffd8ff') throw Error('Not a JPEG photo');
  const call = state;
  const say = agent.addPhoto(state, { id: randomUUID(), x: Number(flag.get('x') ?? NaN), y: Number(flag.get('y') ?? NaN) });
  photos.set(state, jpeg);
  state.log.push({ who: 'user', text: 'photo: sent, with a flag' });
  publish();
  lookAt(jpeg).then((slots) => {
    if (state !== call) return;
    const asking = state.pending;
    agent.askAboutPhoto(state, slots);
    if (state.pending !== asking) armWaitTimer();
    publish();
  }).catch((e) => console.error('photo not understood:', e.errors?.map((x) => x.message) ?? e.message));
  if (say.length) await speak(say);
}

const routes = {
  'POST /start': ({ emergency_type, ...location }) => {
    clearTimeout(waitTimer);
    state = agent.newState();
    agent.tap(state, 'emergency_type', emergency_type); // validates the value
    try { agent.setLocation(state, location); } catch {} // no usable location must never stop the call
    state.status = 'ringing';
    agent.nextQuestion(state);
    armWaitTimer();
    state.log.push({ who: 'user', text: `emergency: ${emergency_type}${state.location ? ', location shared' : ''}` });
    publish();
  },
  'POST /accept': () => {
    if (state.status !== 'ringing') return;
    state.status = 'active';
    return mode === 'live' ? live({ intro: true }, () => agent.intro(state)) : speak(agent.intro(state));
  },
  // GPS that arrived after the call started, or the user confirming or correcting their pin.
  'POST /location': async (location) => {
    if (state.status === 'idle') return;
    const say = agent.setLocation(state, location);
    if (location.confirmed) state.log.push({ who: 'user', text: 'location confirmed on the map' });
    agent.sendHelp(state, Date.now());
    publish(); // the map moves at once; the voice follows
    if (say.length) await speak(say);
  },
  'POST /tap': async ({ slot, value }) => {
    const answersQuestion = state.asks.includes(slot);
    const { say, urgent } = agent.tap(state, slot, value);
    state.log.push({ who: 'user', text: `${slot}: ${value}` });
    armWaitTimer(); // clears the timer once the pending question is answered
    if (!say.length) return publish();
    // Only an answer to the operator needs the AI's words. News, and above all urgent news, goes out
    // at once as a fixed sentence.
    publish();
    if (mode === 'live' && answersQuestion && !urgent) await live({ slot, tapped: say.at(-1), answersQuestion }, () => say);
    else await speak(say, urgent);
  },
  'POST /skip': ({ slot }) => { if (slot === state.pending) return skipQuestion(); }, // the user tapped "don't know"
  'POST /ask': ({ text }) => handleQuestion({ text: String(text ?? '').trim() }),
  'POST /decision': ({ approve }) => {
    if (state.status === 'idle') return;
    state.status = approve ? 'approved' : 'rejected';
    if (!approve) state.help = null;
    agent.sendHelp(state, Date.now());
    publish();
  },
  'POST /voice': ({ provider }) => {
    if (VOICE_PROVIDERS.includes(provider)) voice = provider;
    return { voice };
  },
  'POST /mode': ({ mode: m }) => {
    if (MODES.includes(m)) mode = m;
    return { mode };
  },
  'POST /reset': () => {
    clearTimeout(waitTimer);
    state = agent.newState();
    publish();
  },
};

function readBody(req, limit = 5e6) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) reject(new Error('body too large')), req.destroy();
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', wav: 'audio/wav', mp3: 'audio/mpeg' };

createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  const json = (code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data ?? {}));
  try {
    if (pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return res.write(`event: state\ndata: ${JSON.stringify(view())}\n\n`);
    }
    if (pathname === '/config') return json(200, { emergencies: agent.EMERGENCIES, questions: agent.QUESTIONS, voices: VOICE_PROVIDERS, voice, modes: MODES, mode });
    if (req.method === 'POST' && pathname === '/talk') {
      const audio = await readBody(req);
      return json(200, await handleQuestion({ audio, mime: req.headers['content-type'] || 'audio/webm' }));
    }
    if (req.method === 'POST' && pathname === '/photo') return json(200, await receivePhoto(await readBody(req), searchParams));
    if (state.photo && pathname === `/photo/${state.photo.id}.jpg`) {
      return res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }).end(photos.get(state));
    }
    const route = routes[`${req.method} ${pathname}`];
    if (route) return json(200, await route(JSON.parse((await readBody(req, 1e5)).toString() || '{}')));

    const clip = CLIPS.get(pathname.match(/^\/audio\/([0-9a-f]{40})\.mp3$/)?.[1]);
    if (clip) return res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(clip);
    // Static files: pages from public/, Gemini voice clips from voices/.
    const file = pathname === '/' ? 'public/user.html'
      : /^\/audio\/[0-9a-f]{40}\.(wav|mp3)$/.test(pathname) ? `voices/${pathname.slice(7)}`
      : /^\/leaflet\.(js|css)$/.test(pathname) ? `node_modules/leaflet/dist${pathname}`
      : /^\/[\w-]+\.(html|js|css)$/.test(pathname) ? `public${pathname}` : null;
    if (!file) return json(404, { error: 'not found' });
    const body = await readFile(new URL(file, import.meta.url));
    res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] }).end(body);
  } catch (e) {
    console.error(e.message);
    json(e.code === 'ENOENT' ? 404 : 500, { error: e.message });
  }
}).listen(PORT, async () => {
  console.log(`User:     http://localhost:${PORT}/user.html\nOperator: http://localhost:${PORT}/operator.html`);
  console.log(`agent: ${mode}, voice: ${voice} (every reply is spoken fresh, nothing pre-recorded)`);
});
