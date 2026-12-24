// Connects the two browsers. Pages send taps and voice clips with POST;
// the server pushes state and "say" lines back over Server-Sent Events.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import * as agent from './agent/index.js';
import { think } from './ai/live-mode.js';
import { understand } from './ai/fixed-mode.js';
import { fallbackPlan, isYesOrNo, quickPlan } from './ai/quick.js';
import { findProblems, lookAt } from './ai/photo.js';
import { tts, hear, record, VOICE_PROVIDERS, CLIPS } from './ai/voice.js';
import { roadRoute } from './road-route.js';
import { retellReady, setupRetell, attachRetell } from './retell.js';
import * as login from './login.js';
import { problem } from './log.js';

const PORT = process.env.PORT || 3000;

// ponytail: one global call, since the demo runs one. Key state by call id for real use.
let state = agent.newState();
let waitTimer;
// 'retell': Retell carries the call's audio (retell.js); the others: we make each clip and the browser plays it.
const VOICES = retellReady() ? ['retell', ...VOICE_PROVIDERS] : VOICE_PROVIDERS;
// VOICE in .env picks the starting voice (e.g. azure for testing, to save Retell credits).
let voice = VOICES.includes(process.env.VOICE) ? process.env.VOICE : VOICES[0]; // switchable from the operator page
let retell = null; // the live Retell call: { line, turn } while connected
let retellAgent = null; // filled in once the tunnel and agent are ready
// live: the AI plans every reply; code speaks the facts (agent.composeReply). fixed: only the set sentences.
const MODES = ['live', 'fixed'];
let mode = 'live';
const clients = new Map(); // each open page: { phone } for a caller's phone, { session } for an operator
let caller = null; // the key of the phone that started this call: only it may see and change the call
const photos = new WeakMap(); // the photo of each call, by its state: gone from memory when the call is

// One shared demo call. Keep only summaries, never transcripts, in the city view.
const history = [];
function summary(call) {
  const { id, startedAt, answeredAt, status, facts, location, flags } = call;
  const coarse = (n) => Math.round(n * 100) / 100;
  return {
    id,
    startedAt,
    answeredAt,
    status,
    type: facts.emergency_type,
    point: location ? [coarse(location.lat), coarse(location.lng)] : null,
    flags: flags.length,
  };
}
function archive(outcome) {
  if (!state.id) return;
  const item = summary(state);
  if (outcome) item.status = outcome;
  else if (['active', 'ringing', 'preparing'].includes(item.status)) item.status = 'ended';
  history.unshift({ ...item, endedAt: Date.now() });
  history.length = Math.min(history.length, 100);
}

// The call goes to the phone that made it and to signed-in operators. Any other phone sees no call.
const isCaller = (phone) => Boolean(phone) && phone === caller;
const mayFollow = ({ phone, session }) => (session ? login.signedIn(session) : isCaller(phone));
const sendTo = (page, event, data) => page.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const send = (event, data) => {
  for (const [page, who] of clients) {
    if (mayFollow(who)) sendTo(page, event, data);
    else if (who.session)
      page.end(); // signed out
    else if (event === 'state') sendTo(page, event, view(agent.newState()));
  }
};
// elapsed, not a clock time: the phones' clocks may disagree with the server's.
const view = (state) => {
  const line = state.status === 'idle' ? { icons: [], text: '' } : agent.screenLine(state);
  return {
    ...state,
    help: state.help && { ...state.help, elapsed: Date.now() - state.help.startedAt },
    screen: line.text,
    screenIcons: line.icons,
    camera: agent.mayPhotograph(state),
    suggestions: agent.suggestions(state),
  };
};
// Every change passes through here, so this is where a prepared call starts to ring.
const publish = () => {
  if (agent.readyToCall(state, Date.now() - state.startedAt)) state.status = 'ringing';
  // Nothing on their screen and nobody waiting: ask what the answers so far have raised.
  if (agent.followUp(state)) armWaitTimer();
  // The opening is recorded while the phone rings, so it starts the moment the operator accepts.
  if (state.status === 'ringing' && voice === 'elevenlabs') tts(agent.situation(state), voice);
  send('state', view(state));
};

async function speak(lines, urgent = false) {
  // One clip per reply, so the voice carries on through the sentences instead of stopping after each.
  // Gemini's free voice keeps one saved clip per sentence (about 10 new ones a day).
  if (voice !== 'gemini' && !retell) lines = [lines.join(' ')];
  if (retell) {
    // Retell speaks it. During the operator's turn the words are the answer to that turn;
    // otherwise (a tap, a timeout, urgent news) the agent cuts in at once.
    for (const text of lines) state.log.push({ who: 'ai', text });
    const text = lines.join(' ');
    if (retell.turn && !urgent) retell.turn.push(text);
    else retell.line.interrupt(text);
    return publish();
  }
  const call = state;
  for (const text of lines) {
    state.log.push({ who: 'ai', text });
    const audio = await tts(text, voice);
    if (state !== call) return;
    send('say', { text, audio, urgent });
    urgent = false; // only the first line cuts off what is playing
  }
  publish();
}

// The user doesn't know, or ran out of time: tell the operator if they were waiting, and move on.
async function skipQuestion(timedOut = false) {
  if (timedOut) agent.missed(state);
  const say = agent.skip(state);
  armWaitTimer();
  publish();
  if (say.length) await speak(say);
  if (timedOut) await tellContact();
}

// The caller went quiet, their phone went away, or they are back: the operator hears it at once.
async function tellContact() {
  const before = state.contact;
  const { say, urgent } = agent.checkContact(state, Date.now());
  if (state.contact === before) return;
  const words = { quiet: 'not answering, not touched', lost: 'disconnected', here: 'in contact again' };
  state.log.push({ who: 'user', text: `phone: ${words[state.contact]}` });
  publish();
  if (say.length) await speak(say, urgent);
}
setInterval(tellContact, 3000).unref(); // a phone that went away is noticed without anyone tapping

// A question in the operator's own words gets the same time as a picture question, then counts as unanswered.
let replyTimer;
function armReplyTimer() {
  clearTimeout(replyTimer);
  const message = state.message;
  if (!message?.answers || message.read) return;
  replyTimer = setTimeout(async () => {
    if (state.message !== message || message.read) return;
    agent.missed(state);
    const say = agent.reply(state, null);
    state.log.push({ who: 'user', text: 'answer: none in time' });
    publish();
    if (say.length) await speak(say);
    await tellContact();
  }, agent.answerWait(state));
}

// If the user never answers, say so instead of leaving the operator hanging.
// The operator's own words cover the picture question, so it gets its time again once they are gone.
function armWaitTimer() {
  clearTimeout(waitTimer);
  const slot = state.pending;
  if (!slot) return;
  const covered = state.message && !state.message.read;
  waitTimer = setTimeout(
    () => {
      if (state.pending !== slot) return;
      skipQuestion(true);
    },
    agent.answerWait(state) * (covered ? 2 : 1),
  );
}

// Live mode: the AI plans the reply and agent.composeReply builds what is spoken from it.
// Returns no sound if the AI fails or is too slow.
async function live(event) {
  const call = state;
  try {
    const r = await think(state, event);
    if (state !== call) return {}; // reset while the AI was thinking: this reply is for an old call
    if (r.sound === 'noise') return r; // nobody spoke: say nothing
    if (r.sound === 'unclear') {
      await speak([agent.LINES.repeat]);
      return r;
    }
    if (r.heard && !event.intro && !event.slot) state.log.push({ who: 'operator', text: r.heard });
    // A yes-or-no question is never refused: the person can always tap one of the two.
    if (r.slot === 'other' && !r.ask && isYesOrNo(r.heard)) Object.assign(r, { slot: 'custom', also: [] });
    if (['instruction', 'custom'].includes(r.slot) && !event.intro && !event.slot) {
      agent.passOn(state, r.heard, agent.cleanShow(r.show, r.slot === 'custom'));
      armReplyTimer();
      publish(); // the user reads it at once; the voice follows
    }
    if (event.intro || event.slot) r.also = [];
    const { say, asks, blocked } = agent.composeReply(state, r, event);
    if (blocked) {
      console.log("  gate blocked the AI's own words");
      state.log.push({ who: 'gate', text: `blocked the AI's own words: ${blocked}` });
    }
    for (const slot of asks) agent.askUser(state, slot);
    armWaitTimer();
    publish(); // the picture reaches the phone now; the voice follows when its clip is ready
    await speak([say]);
    return r;
  } catch (e) {
    console.error('think failed:', problem(e));
    return {}; // handleQuestion does its best without the AI
  }
}

// Carry out a plan made without the AI: { slot, also, recheck }, or nothing if the words were not understood.
async function follow(plan, text) {
  state.log.push({ who: 'operator', text: text || '(unclear)' });
  if (!plan) {
    publish();
    await speak([agent.LINES.repeat]);
    return { text, slot: null };
  }
  console.log(`quick -> ${[plan.slot, ...(plan.also ?? [])].join(', ')}`);
  // In a fire, "is there a fire?" is already answered.
  if (plan.slot === 'fire_here' && state.facts.emergency_type === 'fire') plan = { ...plan, slot: 'emergency_type' };
  if (['instruction', 'custom'].includes(plan.slot)) {
    agent.passOn(state, text, agent.cleanShow(null, plan.slot === 'custom'));
    armReplyTimer();
  }
  const { say, asks } = agent.composeReply(state, { talk: '', facts: [], ask: null, ...plan });
  for (const slot of asks) agent.askUser(state, slot);
  armWaitTimer();
  publish();
  await speak([say]);
  return { text, slot: plan.slot };
}

async function handleQuestion(input) {
  if (input.audio) {
    const text = await hear(input); // Azure, with its key: then the clip is handled as typed words
    if (text === '') return { sound: 'noise' };
    if (text) input = { text };
  }
  // The questions operators ask need no AI: recognised by their words, answered or asked at once.
  const quick = input.text && quickPlan(input.text);
  if (quick) return follow(quick, input.text);
  if (mode === 'live') {
    const call = state;
    const r = await live(input);
    // The AI could not be reached: do the best without it.
    if (!r.sound && state === call) return follow(input.text && fallbackPlan(input.text), input.text);
    armWaitTimer();
    return { text: r.heard, slot: r.slot, sound: r.sound };
  }
  const { transcript, slot, sound } = await understand(input);
  if (sound === 'noise') return { sound };
  state.log.push({ who: 'operator', text: transcript || '(unclear)' });
  if (slot === 'instruction') agent.passOn(state, transcript);
  if (slot === 'custom') agent.passOn(state, transcript, agent.cleanShow(null, true)); // no AI pictures here: yes or no
  armReplyTimer();
  publish();
  // No answer in time, or nothing heard: ask to repeat rather than guess.
  await speak(slot && transcript ? agent.answer(state, slot).say : [agent.LINES.repeat]);
  armWaitTimer();
  return { text: transcript, slot };
}

// The live camera asks what the AI sees. The picture is looked at and forgotten: not kept, not shown to anyone.
const MOST_LOOKS = 20; // per call, to protect the free quota
const looks = new WeakMap();
let looking = false;
async function lookForProblems(jpeg) {
  if (jpeg.toString('hex', 0, 3) !== 'ffd8ff') throw Error('Not a JPEG photo');
  const used = looks.get(state) ?? 0;
  if (looking || used >= MOST_LOOKS || !agent.mayPhotograph(state)) return [];
  looks.set(state, used + 1);
  looking = true;
  try {
    return await findProblems(jpeg);
  } catch (e) {
    console.error('camera not understood:', problem(e));
    return []; // the camera works without the AI
  } finally {
    looking = false;
  }
}

function readMarks(text) {
  try {
    return JSON.parse(text);
  } catch {
    return [];
  }
}

// Once help is approved and the place is known, find the way by road and let the ambulance set off.
let routing = false;
async function dispatchHelp() {
  if (routing || !agent.canSendHelp(state)) return;
  const call = state;
  const place = state.location;
  routing = true;
  const route = await roadRoute(agent.ambulanceStart(state), place);
  routing = false;
  if (state !== call || state.location !== place) return dispatchHelp(); // it changed meanwhile: look again
  agent.sendHelp(state, Date.now(), route);
  publish();
}

// The user's photo goes to the operator as it is. The AI looks at it only to choose the next picture question.
async function receivePhoto(jpeg, flag) {
  if (jpeg.toString('hex', 0, 3) !== 'ffd8ff') throw Error('Not a JPEG photo');
  const call = state;
  const say = agent.addPhoto(state, {
    id: randomUUID(),
    x: Number(flag.get('x') ?? NaN),
    y: Number(flag.get('y') ?? NaN),
    marks: readMarks(flag.get('marks')),
  });
  photos.set(state, jpeg);
  state.log.push({ who: 'user', text: 'photo: sent, with a flag' });
  publish();
  lookAt(jpeg)
    .then((slots) => {
      if (state !== call) return;
      const asking = state.pending;
      agent.askAboutPhoto(state, slots);
      if (state.pending !== asking) armWaitTimer();
      publish();
    })
    .catch((e) => console.error('photo not understood:', problem(e)));
  if (say.length) await speak(say);
}

function answerCall() {
  state.status = 'active';
  state.answeredAt = Date.now();
  publish();
  return speak([agent.situation(state)]); // fixed words: no AI to wait for, and always the same greeting
}

// The call is over. Only its summary is kept: the exact place, photo, answers and conversation go with the state.
function closeCall(outcome) {
  archive(outcome);
  clearTimeout(waitTimer);
  clearTimeout(replyTimer);
  state = agent.newState();
  caller = null;
  publish();
}

// One turn of a Retell call: run the operator's words through the same agent, collect what it says,
// and send that back as this turn's reply (empty if it stays quiet).
async function retellTurn(line, id, run) {
  const turn = [];
  retell = { line, turn };
  try {
    await run();
  } catch (e) {
    console.error('retell turn:', problem(e));
  }
  if (retell?.turn === turn) retell.turn = null;
  line.respond(id, turn.join(' '));
}

const routes = {
  'POST /start': ({ emergency_type, scanning, ...location }, phone) => {
    if (!agent.EMERGENCIES.includes(emergency_type)) throw Error('Unknown emergency');
    archive();
    clearTimeout(waitTimer);
    state = agent.newState();
    caller = phone;
    Object.assign(state, { id: randomUUID(), startedAt: Date.now(), flags: [], nextFlag: 1 });
    state.scanning = scanning === true; // set before the first question, so it gets the longer time
    agent.tap(state, 'emergency_type', emergency_type); // validates the value
    try {
      agent.setLocation(state, location);
    } catch {} // no usable location must never stop the call
    state.status = 'preparing';
    agent.nextQuestion(state);
    const call = state;
    setTimeout(() => state === call && publish(), agent.PREPARE_MS); // ring by then, answered or not
    armWaitTimer();
    state.log.push({ who: 'user', text: `emergency: ${emergency_type}${state.location ? ', location shared' : ''}` });
    publish();
  },
  'POST /accept': () => {
    if (state.status !== 'ringing') return;
    return answerCall();
  },
  // A caller can mark other people without changing the dispatch location.
  'POST /flag': ({ session, id, remove, lat, lng }) => {
    if (!session || state.id !== session || state.status === 'rejected') throw Error('Session closed');
    const flag = state.flags.find((f) => f.id === id);
    if (id != null && !flag) throw Error('Flag no longer exists');
    if (remove) {
      if (!flag) throw Error('Select a flag');
      state.flags = state.flags.filter((f) => f !== flag);
    } else {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
        throw Error('Invalid point');
      if (!flag && state.flags.length >= 20) throw Error('Flag limit reached');
      if (flag) Object.assign(flag, { lat, lng });
      else state.flags.push({ id: state.nextFlag++, lat, lng });
    }
    state.log.push({
      who: 'user',
      text: `Person ${id ?? state.nextFlag - 1} · ${remove ? 'flag removed' : flag ? 'flag moved' : 'flag added'}`,
    });
    publish();
  },
  'POST /location': async (location) => {
    if (location.session && location.session !== state.id) throw Error('Session closed');
    if (state.status === 'idle') return;
    const say = agent.setLocation(state, location);
    if (location.confirmed) agent.touched(state); // a pin set by hand; GPS alone is not a touch
    if (location.confirmed) state.log.push({ who: 'user', text: 'location confirmed on the map' });
    if (say.length) state.help = null; // the place moved: find a new way there
    dispatchHelp();
    publish(); // the map moves at once; the voice follows
    if (say.length) await speak(say);
  },
  'POST /tap': async ({ slot, value }) => {
    const { say, urgent } = agent.tap(state, slot, value);
    state.log.push({ who: 'user', text: `${slot}: ${value}` });
    armWaitTimer(); // clears the timer once the pending question is answered
    if (!say.length) return publish();
    // A tap is a fixed sentence, so it is spoken at once: the AI has nothing to add to it.
    publish();
    await speak(say, urgent);
  },
  'POST /skip': ({ slot }) => {
    if (slot === state.pending) return skipQuestion();
  }, // the user tapped "don't know"
  'POST /alive': () => {}, // any touch on the phone during a call (see TOUCHES)
  // The phone heard the beeps of an alarm (public/user/alarm.js). Told as heard, never as a fire.
  'POST /heard': async () => {
    const say = agent.heardAlarm(state, Date.now());
    if (!state.alarm || state.alarm.told) return;
    state.alarm.told = true;
    state.log.push({ who: 'user', text: 'phone: hears an alarm (not confirmed)' });
    publish();
    if (say.length) await speak(say);
  },
  // Answers light up one by one, and a blink or one touch picks (public/user/scanning.js).
  'POST /scanning': async ({ on }) => {
    if (state.status === 'idle') return;
    const say = agent.setScanning(state, on);
    state.log.push({ who: 'user', text: `answering: ${on ? 'by blinking or one touch' : 'by tapping'}` });
    armWaitTimer(); // the question on the screen gets the new time
    publish();
    if (say.length) await speak(say);
  },
  // slot: a suggested question, tapped on the desk.
  'POST /ask': ({ text, slot }) => {
    if (slot != null && !Object.hasOwn(agent.QUESTIONS, slot)) throw Error('Unknown question');
    return slot ? follow({ slot }, `${agent.ASKING[slot]}؟`) : handleQuestion({ text: String(text ?? '').trim() });
  },
  'POST /decision': ({ approve }) => {
    if (!agent.canDecide(state)) return;
    state.status = approve ? 'approved' : 'rejected';
    if (!approve) state.help = null;
    dispatchHelp();
    publish();
  },
  // Help arrived.
  'POST /resolve': () => {
    if (agent.canResolve(state)) closeCall('resolved');
  },
  // The user has seen the operator's message.
  'POST /read': async () => {
    if (!state.message || state.message.read) return;
    const say = agent.readMessage(state);
    state.log.push({ who: 'user', text: 'message: seen' });
    armWaitTimer(); // the question behind it gets its full time
    publish();
    if (say.length) await speak(say);
  },
  // The user tapped an answer under the operator's own question (null: they don't know).
  'POST /reply': async ({ value }) => {
    const { message } = state;
    const say = agent.reply(state, value ?? null);
    if (!message?.read) return;
    const tapped =
      value == null
        ? "don't know"
        : (message.options[value]?.label ?? (message.answers === 'number' ? ['1', '2', '3', '4+'][value] : value));
    state.log.push({ who: 'user', text: `answer: ${tapped}` });
    armWaitTimer(); // the question behind it gets its full time
    publish();
    if (say.length) await speak(say);
  },
  'POST /voice': ({ provider }) => {
    if (VOICES.includes(provider)) voice = provider;
    return { voice };
  },
  'POST /mode': ({ mode: m }) => {
    if (MODES.includes(m)) mode = m;
    return { mode };
  },
  'POST /reset': () => closeCall(),
};

function readBody(req, limit = 5e6) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) (reject(new Error('body too large')), req.destroy());
      else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ttf: 'font/ttf',
  svg: 'image/svg+xml',
};

// Short addresses for the pages. Everything else is served from its own folder in public/.
const PAGES = {
  '/': 'user/user.html',
  '/user.html': 'user/user.html',
  '/operator.html': 'operator/operator.html',
  '/demo.html': 'demo.html',
  '/crew.html': 'operator/crew.html',
  '/login.html': 'operator/login.html',
  '/home': 'dashboard/home.html',
  // The landing page and the city view lead to the same two pages: one design for the caller and the operator.
  '/dashboard': 'demo.html',
  '/dashboard/': 'demo.html',
  '/dashboard/index.html': 'demo.html',
  '/dashboard/operator.html': 'operator/operator.html',
};

// The file behind an address, or null. Only these folders and file types can be opened from outside.
function findFile(pathname) {
  if (Object.hasOwn(PAGES, pathname)) return `public/${PAGES[pathname]}`;
  if (/^\/(user|operator|shared|brand|dashboard)\/[\w-]+\.(html|js|css|svg|ttf)$/.test(pathname))
    return `public${pathname}`;
  if (/^\/leaflet\.(js|css)$/.test(pathname)) return `node_modules/leaflet/dist${pathname}`;
  if (pathname === '/speech-sdk.js')
    return 'node_modules/microsoft-cognitiveservices-speech-sdk/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js';
  // Retell's browser SDK, and the one library it needs.
  if (pathname === '/retell-sdk.mjs') return 'node_modules/retell-client-js-sdk/dist/index.modern.mjs';
  if (pathname === '/eventemitter3.mjs') return 'node_modules/eventemitter3/dist/eventemitter3.esm.js';
  if (/^\/audio\/[0-9a-f]{40}\.(wav|mp3)$/.test(pathname)) return `voices/${pathname.slice('/audio/'.length)}`;
  return null;
}

// The question book, as the pages need it: pictures and words, without the rules for recognising a question.
const BOOK = Object.fromEntries(
  Object.entries(agent.SCENARIOS).map(([slot, { label, ask, icon, urgent = [], answers }]) => [
    slot,
    { label, ask, icon, urgent, answers },
  ]),
);

// Who may ask for what. A route that is on neither list is for signed-in operators only.
const ANYONE = new Set(['/start']);
const CALLER_ONLY = new Set([
  ...['/location', '/tap', '/skip', '/alive', '/heard', '/scanning', '/read', '/reply', '/photo', '/look'],
]);
const EITHER = (path) => path === '/flag' || path.startsWith('/photo/');
const DESK = new Set([
  ...['/dashboard/activity', '/speech-token', '/handover', '/talk', '/session'],
  ...Object.keys(routes)
    .map((name) => name.split(' ')[1])
    .filter((path) => !ANYONE.has(path) && !CALLER_ONLY.has(path) && !EITHER(path)),
]);
const DESK_PAGES = new Set([
  'public/operator/operator.html',
  'public/operator/crew.html',
  'public/dashboard/admin.html',
]);

// What the user does by hand. Each one shows they are still there.
const TOUCHES = new Set(['/tap', '/skip', '/read', '/reply', '/flag', '/alive', '/scanning', '/photo']);

const server = createServer(async (req, res) => {
  const json = (code, data) =>
    res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data ?? {}));
  if (!URL.canParse(req.url, 'http://x')) return json(400, { error: 'bad address' }); // such as "//"
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  try {
    const { session, phone } = login.cookies(req);
    const operator = login.signedIn(session);
    if (DESK.has(pathname) && !operator) return json(401, { error: 'Sign in first' });
    if (CALLER_ONLY.has(pathname) && !isCaller(phone)) return json(403, { error: 'Not the phone that made this call' });
    if (EITHER(pathname) && !operator && !isCaller(phone)) return json(403, { error: 'Not your call' });

    if (pathname === '/session') return json(200);
    if (req.method === 'POST' && pathname === '/login') {
      const { email, password } = JSON.parse((await readBody(req, 1e4)).toString() || '{}');
      const { session: made, status, error } = await login.signIn(email, password, login.addressOf(req));
      if (!made) return json(status, { error });
      res.setHeader('set-cookie', login.sessionCookie(req, made));
      return json(200);
    }
    if (req.method === 'POST' && pathname === '/logout') {
      login.signOut(session);
      for (const [page, who] of clients) if (who.session === session) page.end();
      res.setHeader('set-cookie', login.sessionCookie(req, null));
      return json(200);
    }
    if (pathname === '/dashboard/activity') {
      res.setHeader('Cache-Control', 'no-store');
      return json(200, state.id ? [summary(state), ...history] : history);
    }
    if (pathname === '/events') {
      const asPhone = searchParams.get('role') === 'user';
      if (!asPhone && !operator) return json(401, { error: 'Sign in first' });
      const who = asPhone ? { phone: phone ?? login.newKey() } : { session };
      if (asPhone && !phone) res.setHeader('set-cookie', login.phoneCookie(req, who.phone));
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
      clients.set(res, who);
      if (isCaller(who.phone)) state.goneAt = null;
      req.on('close', () => {
        clients.delete(res);
        const open = [...clients.values()].some((other) => isCaller(other.phone));
        if (isCaller(who.phone) && !open) state.goneAt = Date.now();
      });
      return sendTo(res, 'state', view(mayFollow(who) ? state : agent.newState()));
    }
    if (pathname === '/speech-token') {
      // A ten-minute pass for Azure's live listening (operator-audio.js): the key itself never reaches the browser.
      const region = process.env.AZURE_SPEECH_REGION || 'eastus';
      const pass =
        process.env.AZURE_SPEECH_KEY &&
        (await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
          method: 'POST',
          headers: { 'Ocp-Apim-Subscription-Key': process.env.AZURE_SPEECH_KEY },
          signal: AbortSignal.timeout(5000),
        }).catch(() => null));
      return pass?.ok ? json(200, { token: await pass.text(), region }) : json(404, { error: 'no live listening' });
    }
    if (pathname === '/handover') {
      res.setHeader('Cache-Control', 'no-store');
      return json(200, agent.handover(state, Date.now()));
    }
    if (pathname === '/config')
      return json(200, {
        emergencies: agent.EMERGENCIES,
        questions: agent.QUESTIONS,
        book: BOOK,
        ...(operator && {
          voices: VOICES,
          voice,
          retell: retellAgent && { agentId: retellAgent.agentId, publicKey: process.env.RETELL_PUBLIC_KEY },
          modes: MODES,
          mode,
        }),
      });
    if (req.method === 'POST' && TOUCHES.has(pathname)) {
      agent.touched(state);
      tellContact();
    }
    if (req.method === 'POST' && pathname === '/talk') {
      const audio = await readBody(req);
      return json(200, await handleQuestion({ audio, mime: req.headers['content-type'] || 'audio/webm' }));
    }
    if (req.method === 'POST' && pathname === '/photo')
      return json(200, await receivePhoto(await readBody(req), searchParams));
    if (req.method === 'POST' && pathname === '/look')
      return json(200, await lookForProblems(await readBody(req, 1e6)));
    if (state.photo && pathname === `/photo/${state.photo.id}.jpg`) {
      return res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }).end(photos.get(state));
    }
    const route = routes[`${req.method} ${pathname}`];
    if (route) {
      const body = JSON.parse((await readBody(req, 1e5)).toString() || '{}');
      if (pathname !== '/start') return json(200, await route(body));
      const mine = phone ?? login.newKey();
      if (!phone) res.setHeader('set-cookie', login.phoneCookie(req, mine));
      return json(200, await route(body, mine));
    }

    const clip = CLIPS.get(pathname.match(/^\/audio\/([0-9a-f]{40})\.mp3$/)?.[1]);
    // The same words are always the same clip, so the browser keeps it and never asks twice.
    if (clip)
      return res
        .writeHead(200, { 'content-type': 'audio/mpeg', 'cache-control': 'max-age=31536000, immutable' })
        .end(clip);
    const file = findFile(pathname);
    if (!file) return json(404, { error: 'not found' });
    if (DESK_PAGES.has(file) && !operator)
      return res.writeHead(302, { location: `/login.html?next=${pathname}`, 'cache-control': 'no-store' }).end();
    // Unchanged since the last visit: send nothing. Otherwise text goes out compressed, about a quarter of its size.
    const url = new URL(file, import.meta.url);
    const { mtimeMs, size } = await stat(url);
    const headers = {
      'content-type': TYPES[file.split('.').pop()],
      'cache-control': 'no-cache',
      etag: `"${mtimeMs.toString(36)}-${size.toString(36)}"`,
    };
    if (req.headers['if-none-match'] === headers.etag) return res.writeHead(304, headers).end();
    const body = await readFile(url);
    if (/\.(html|m?js|css|svg|ttf)$/.test(file) && /\bgzip\b/.test(req.headers['accept-encoding'])) {
      return res
        .writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' })
        .end(gzipSync(body));
    }
    res.writeHead(200, headers).end(body);
  } catch (e) {
    console.error(`${pathname}:`, problem(e));
    json(e.code === 'ENOENT' ? 404 : 500, { error: e.message });
  }
});

// Retell connects when the operator starts a Retell call. Picking up answers the ringing call.
attachRetell(server, {
  onOpen: (line) => retellTurn(line, 0, () => (state.status === 'ringing' ? answerCall() : undefined)),
  onTurn: (said, line, id) => retellTurn(line, id, () => (said ? handleQuestion({ text: said }) : undefined)),
  onClose: (line) => {
    if (retell?.line === line) retell = null;
  },
});

server.listen(PORT, async () => {
  login.checkLogin();
  console.log(`User:     http://localhost:${PORT}/user.html\nOperator: http://localhost:${PORT}/operator.html`);
  console.log(`agent: ${mode}, voice: ${voice}`);
  if (voice === 'elevenlabs') record(agent.setLines());
  if (!retellReady()) return;
  try {
    retellAgent = await setupRetell(PORT);
    console.log(`retell: agent ${retellAgent.agentId} reached at https://${retellAgent.host}`);
  } catch (e) {
    console.error('retell not available:', e.message);
    if (voice === 'retell') voice = VOICE_PROVIDERS[0];
  }
});
