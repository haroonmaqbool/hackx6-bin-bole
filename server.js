// Connects the two browsers. Pages send taps and voice clips with POST;
// the server pushes state and "say" lines back over Server-Sent Events.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import * as agent from './agent.js';
import { understand, think, tts, VOICE_PROVIDERS, CLIPS } from './speech.js';

const PORT = process.env.PORT || 3000;
const ANSWER_WAIT_MS = 20000; // how long the user gets to answer a picture question

// ponytail: one global call, since the demo runs one. Key state by call id for real use.
let state = agent.newState();
let waitTimer;
let voice = VOICE_PROVIDERS[0]; // switchable from the operator page, to compare voices
// live: the AI writes every reply itself (checked by agent.checkReply). fixed: only the set sentences.
const MODES = ['live', 'fixed'];
let mode = 'live';
const clients = new Set();

const send = (event, data) => {
  for (const c of clients) c.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
};
const publish = () => send('state', state);

async function speak(lines, urgent = false) {
  for (const text of lines) {
    state.log.push({ who: 'ai', text });
    const audio = await tts(text, voice);
    send('say', { text, audio, urgent });
    urgent = false; // only the first line cuts off what is playing
  }
  publish();
}

// If the user never answers, say so instead of leaving the operator hanging.
function armWaitTimer() {
  clearTimeout(waitTimer);
  const slot = state.pending;
  if (!slot) return;
  waitTimer = setTimeout(() => {
    if (state.pending !== slot) return;
    state.pending = null;
    speak([agent.LINES.noAnswer]);
  }, ANSWER_WAIT_MS);
}

// Live mode: let the AI write the reply; if it fails, is slow, or states anything the user
// didn't tap, fall back to the fixed sentences. Returns what the AI heard and its slot.
async function live(event, fallback) {
  try {
    const r = await think(state, event);
    if (r.screen) state.screen = r.screen; // shown on the deaf user's phone
    if (r.heard && !event.intro && !event.tapped) state.log.push({ who: 'operator', text: r.heard });
    const blocked = agent.checkReply(state, r.say, r.ask) ?? (event.intro && !r.say.includes('اے آئی') ? 'intro must say it is an AI' : null);
    if (blocked) {
      console.log(`  gate blocked (${blocked})`);
      state.log.push({ who: 'gate', text: `blocked an AI reply: ${blocked}` });
      await speak(fallback(r.slot));
    } else {
      if (r.ask && !Object.hasOwn(state.facts, r.ask)) state.pending = r.ask;
      await speak([r.say]);
    }
    return r;
  } catch (e) {
    console.error('think failed:', e.errors?.map((x) => x.message) ?? e.message);
    await speak(fallback(null));
    return {};
  }
}

async function handleQuestion(input) {
  if (mode === 'live') {
    const r = await live(input, (slot) => (slot ? agent.answer(state, slot).say : [agent.LINES.repeat]));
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

const routes = {
  'POST /start': ({ emergency_type, lat, lng }) => {
    clearTimeout(waitTimer);
    state = agent.newState();
    agent.tap(state, 'emergency_type', emergency_type); // validates the value
    if (Number.isFinite(lat) && Number.isFinite(lng)) state.location = { lat, lng };
    state.status = 'ringing';
    state.log.push({ who: 'user', text: `emergency: ${emergency_type}${state.location ? ', location shared' : ''}` });
    publish();
  },
  'POST /accept': () => {
    if (state.status !== 'ringing') return;
    state.status = 'active';
    return mode === 'live' ? live({ intro: true }, () => agent.intro(state)) : speak(agent.intro(state));
  },
  'POST /tap': async ({ slot, value }) => {
    const answersQuestion = state.pending === slot;
    const { say, urgent } = agent.tap(state, slot, value);
    state.log.push({ who: 'user', text: `${slot}: ${value}` });
    armWaitTimer(); // clears the timer once the pending question is answered
    if (!say.length) return publish();
    // Urgent taps skip the AI: the fixed, ready-made sentence cuts in instantly.
    if (mode === 'live' && !urgent) await live({ tapped: say.at(-1), answersQuestion }, () => say);
    else await speak(say, urgent);
  },
  'POST /ask': ({ text }) => handleQuestion({ text: String(text ?? '').trim() }),
  'POST /decision': ({ approve }) => {
    state.status = approve ? 'approved' : 'rejected';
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
  const { pathname } = new URL(req.url, 'http://x');
  const json = (code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data ?? {}));
  try {
    if (pathname === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);
    }
    if (pathname === '/config') return json(200, { emergencies: agent.EMERGENCIES, questions: agent.QUESTIONS, voices: VOICE_PROVIDERS, voice, modes: MODES, mode });
    if (req.method === 'POST' && pathname === '/talk') {
      const audio = await readBody(req);
      return json(200, await handleQuestion({ audio, mime: req.headers['content-type'] || 'audio/webm' }));
    }
    const route = routes[`${req.method} ${pathname}`];
    if (route) return json(200, await route(JSON.parse((await readBody(req, 1e5)).toString() || '{}')));

    const clip = CLIPS.get(pathname.match(/^\/audio\/([0-9a-f]{40})\.mp3$/)?.[1]);
    if (clip) return res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(clip);
    // Static files: pages from public/, Gemini voice clips from voices/.
    const file = pathname === '/' ? 'public/user.html'
      : /^\/audio\/[0-9a-f]{40}\.(wav|mp3)$/.test(pathname) ? `voices/${pathname.slice(7)}`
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
