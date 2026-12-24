// The real server, with no keys and a stand-in for Supabase: who may see a call, what is kept of it, what is
// logged, and that strange requests do not stop it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer as createWeb } from 'node:http';
import { connect, createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';

const EMAIL = 'operator@example.com';
const PASSWORD = 'correct horse';
const SECRET = 'socket-secret';
let server;
let supabase;
let signUpOpen = false; // the switch in Supabase
let port;
let logged = '';
let desk; // the signed-in operator's cookie

const url = (path) => `http://127.0.0.1:${port}${path}`;
const ask = (path, { cookie = '', body, from } = {}) =>
  fetch(url(path), {
    method: body === undefined ? 'GET' : 'POST',
    headers: { cookie, ...(from && { 'x-forwarded-for': from }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
const get = async (path, cookie = desk) => (await ask(path, { cookie })).json();
const post = (path, body = {}, cookie = desk) => ask(path, { cookie, body });
const cookieOf = (response) => response.headers.get('set-cookie')?.split(';')[0];
const signIn = (password, from) => ask('/login', { body: { email: EMAIL, password }, from });
const until = async (ready) => {
  while (!(await ready())) await new Promise((next) => setTimeout(next, 20));
};

// Opens the live updates. what.state is always the newest.
async function follow(path, cookie = '') {
  const stop = new AbortController();
  const response = await fetch(url(path), { headers: { cookie }, signal: stop.signal });
  const what = { state: null, all: '', cookie: cookieOf(response), close: () => stop.abort() };
  (async () => {
    let rest = '';
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      what.all += chunk;
      const events = (rest + chunk).split('\n\n');
      rest = events.pop();
      for (const event of events)
        if (event.startsWith('event: state')) what.state = JSON.parse(event.slice(event.indexOf('{')));
    }
    what.ended = true;
  })().catch(() => {});
  await until(() => what.state);
  return what;
}

before(async () => {
  supabase = createWeb(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const answer = (code, data) => res.writeHead(code).end(JSON.stringify(data));
    if (req.headers.apikey !== 'test-key') return answer(401, { message: 'Invalid API key' });
    if (req.url === '/auth/v1/settings') return answer(200, { disable_signup: !signUpOpen });
    const { email, password } = JSON.parse(body);
    if (email === EMAIL && password === PASSWORD) return answer(200, { access_token: 'supabase-token' });
    answer(400, { error_code: 'invalid_credentials' });
  }).listen(0);
  const probe = createServer().listen(0);
  await Promise.all([once(supabase, 'listening'), once(probe, 'listening')]);
  port = probe.address().port;
  probe.close();
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/_KEY$|^VOICE$|^BRAIN$|^PUBLIC_HOST$/.test(name)),
  );
  server = spawn(process.execPath, ['server.js'], {
    cwd: new URL('..', import.meta.url),
    env: {
      ...env,
      PORT: port,
      SUPABASE_URL: `http://127.0.0.1:${supabase.address().port}/`,
      SUPABASE_PUBLISHABLE_KEY: 'test-key',
      RETELL_SOCKET_SECRET: SECRET,
    },
  });
  for (const out of [server.stdout, server.stderr]) out.on('data', (chunk) => (logged += chunk));
  await until(() => logged.includes('login: ready'));
  desk = cookieOf(await signIn(PASSWORD));
});
after(() => {
  server.kill();
  supabase.close();
});

test('only the right password signs in, and guessing is stopped', async () => {
  assert.match(desk, /^desk=[0-9a-f]{64}$/);
  const answer = await signIn(PASSWORD);
  assert.match(answer.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  assert.doesNotMatch(await answer.text(), /supabase-token/);
  for (let i = 0; i < 8; i++) assert.equal((await signIn('wrong', '9.9.9.9:1000')).status, 401);
  assert.equal((await signIn(PASSWORD, '9.9.9.9:2000')).status, 429, 'the same address, from another port');
  assert.equal((await signIn(PASSWORD, '8.8.8.8')).status, 200, 'other operators are not locked out');
});

test('while anyone can sign up in Supabase, no account opens the desk', async () => {
  signUpOpen = true;
  const refused = await signIn(PASSWORD, '7.7.7.7');
  signUpOpen = false;
  assert.equal(refused.status, 503);
  assert.equal(cookieOf(refused), undefined);
  assert.equal((await signIn(PASSWORD, '7.7.7.7')).status, 200);
});

test('without signing in, nothing of the operator opens', async () => {
  const closed = ['/handover', '/dashboard/activity', '/speech-token', '/session', '/events', '/events?role='];
  const forged = `desk=${'0'.repeat(64)}`;
  for (const path of closed)
    for (const cookie of ['', forged]) assert.equal((await ask(path, { cookie })).status, 401, path);
  for (const path of ['/accept', '/ask', '/talk', '/decision', '/resolve', '/reset', '/voice', '/mode'])
    assert.equal((await ask(path, { body: {} })).status, 401, path);
  const pages = [
    '/operator.html',
    '/crew.html',
    '/operator/operator.html',
    '/dashboard/admin.html',
    '/dashboard/operator.html',
  ];
  for (const page of pages) {
    const response = await ask(page);
    assert.equal(response.status, 302, page);
    assert.equal(response.headers.get('location'), `/login.html?next=${page}`);
    assert.equal((await ask(page, { cookie: desk })).status, 200, page);
  }
  for (const page of ['/user.html', '/login.html', '/home', '/demo.html', '/config'])
    assert.equal((await ask(page)).status, 200, page);
  assert.equal((await get('/config', '')).voices, undefined);
});

test('a call is seen by its own phone and the operator, and by nobody else', async () => {
  const phone = await follow('/events?role=user');
  const stranger = await follow('/events?role=user');
  const operator = await follow('/events', desk);
  await post('/start', { emergency_type: 'fire', lat: 31.5204, lng: 74.3587, confirmed: true }, phone.cookie);
  await until(() => phone.state.status === 'ringing' && operator.state.status === 'ringing');
  assert.equal(phone.state.location.lat, 31.5204);
  assert.equal((await post('/tap', { slot: 'trapped', value: 'yes' }, phone.cookie)).status, 200);
  await until(() => operator.state.facts.trapped === 'yes');

  const photo = Buffer.from('ffd8ffe0ffd9', 'hex');
  const sent = await fetch(url('/photo?x=0.5&y=0.5'), {
    method: 'POST',
    headers: { cookie: phone.cookie },
    body: photo,
  });
  assert.equal(sent.status, 200);
  await until(() => operator.state.photo);
  const picture = `/photo/${operator.state.photo.id}.jpg`;

  for (const cookie of ['', stranger.cookie]) {
    for (const path of [
      '/tap',
      '/location',
      '/skip',
      '/read',
      '/reply',
      '/photo',
      '/look',
      '/heard',
      '/scanning',
      '/alive',
      '/flag',
    ])
      assert.equal((await post(path, {}, cookie)).status, 403, path);
    assert.equal((await ask(picture, { cookie })).status, 403);
  }
  for (const cookie of [phone.cookie, desk]) assert.equal((await ask(picture, { cookie })).status, 200);
  assert.equal((await post('/accept', {}, phone.cookie)).status, 401, 'the caller cannot answer their own call');
  assert.equal(stranger.state.status, 'idle');
  assert.doesNotMatch(stranger.all, /31\.52|trapped/);
  assert.ok(!operator.all.includes(phone.cookie.split('=')[1]), "the phone's key is never sent to anyone");

  // Someone else having the page open must not hide that the caller's phone is gone.
  phone.close();
  await until(() => operator.state.contact === 'lost');
  const back = await follow('/events?role=user', phone.cookie);
  assert.equal(back.state.location.lat, 31.5204, 'the same phone finds its call again');
  await until(() => operator.state.contact === 'here');
  for (const page of [back, stranger, operator]) page.close();
  await post('/reset');
});

test('a resolved call is counted, and everything else about it is gone', async () => {
  const phone = await follow('/events?role=user');
  const latest = async () => (await get('/dashboard/activity'))[0];
  await post('/start', { emergency_type: 'fire' }, phone.cookie);
  await post('/resolve');
  assert.equal((await latest()).status, 'ringing', 'only approved help can be resolved');
  post('/accept').catch(() => {}); // answers when the voice is done, which this test does not need
  await until(async () => (await latest()).status === 'active');
  await post('/decision', { approve: true });
  assert.equal((await latest()).status, 'approved');
  await post('/resolve');
  const { status, type } = await latest();
  assert.deepEqual({ status, type }, { status: 'resolved', type: 'fire' });
  const card = await get('/handover');
  assert.deepEqual([card.id, card.kind, card.place, card.confirmed], [null, null, null, []]);
  await until(() => phone.state.status === 'idle');
  await post('/resolve'); // a second press changes nothing
  assert.equal((await get('/dashboard/activity')).filter((call) => call.status === 'resolved').length, 1);
  assert.equal((await post('/tap', { slot: 'trapped', value: 'yes' }, phone.cookie)).status, 403);
  phone.close();
});

test('a whole call without any AI: questions, several at once, follow-ups and suggestions reach the right screen', async () => {
  const phone = await follow('/events?role=user');
  const later = (...request) => void post(...request).catch(() => {}); // answered once the voice is ready
  const seen = (check) => until(() => check(phone.state));
  await post('/start', { emergency_type: 'fire', lat: 31.52, lng: 74.35 }, phone.cookie);
  await seen((s) => s.status === 'ringing');
  later('/accept');
  await seen((s) => s.status === 'active');
  assert.ok(phone.state.suggestions.length);
  assert.equal(phone.state.pending, null); // getting out comes first

  later('/ask', { text: 'kya wo phans gaye hain aur dhuan hai?' });
  await seen((s) => s.pending === 'trapped' && s.asks.includes('smoke'));
  later('/tap', { slot: 'trapped', value: 'yes' }, phone.cookie);
  await seen((s) => s.pending === 'smoke');
  later('/tap', { slot: 'smoke', value: 'yes' }, phone.cookie);
  await seen((s) => s.followUp && s.pending === s.followUp); // trapped: there is time, and more to know
  // A suggestion tapped on the desk goes before the follow-up.
  later('/ask', { slot: 'roof' });
  await seen((s) => s.pending === 'roof');
  assert.equal((await post('/ask', { slot: 'constructor' })).status, 500);
  // Nothing in the book fits and no AI answers: the operator's own words, with yes and no.
  later('/ask', { text: 'kya kutta bandha hua hai?' });
  await seen((s) => s.message?.answers === 'yes_no');
  await post('/reset');
  phone.close();
});

test("nobody's words reach the log", async () => {
  const phone = await follow('/events?role=user');
  const operator = await follow('/events', desk);
  await post('/start', { emergency_type: 'fire' }, phone.cookie);
  await post('/ask', { text: 'Zebunnisa kaunsi manzil par hai?' }); // recognised by its words
  await post('/ask', { text: 'Zebunnisa ka ghar neela hai' }); // goes to the AI, which has no key here
  await fetch(url('/ask'), { method: 'POST', headers: { cookie: desk }, body: 'Zebunnisa' }); // cannot be read
  await until(() => operator.all.includes('Zebunnisa')); // the operator does see it
  assert.match(logged, /quick -> floor/);
  for (const secret of ['Zebunnisa', EMAIL, PASSWORD, 'wrong', desk.slice(5)])
    assert.ok(!logged.includes(secret), secret);
  phone.close();
  operator.close();
  await post('/reset');
});

test('signing out closes the page at once', async () => {
  const cookie = cookieOf(await signIn(PASSWORD));
  const page = await follow('/events', cookie);
  await post('/logout', {}, cookie);
  await until(() => page.ended);
  assert.equal((await ask('/handover', { cookie })).status, 401);
  assert.equal((await ask('/handover', { cookie: desk })).status, 200, 'other operators stay signed in');
});

test('an address that is not one gets an error, and the server goes on', async () => {
  const socket = connect(port, '127.0.0.1');
  socket.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  const [reply] = await once(socket, 'data');
  assert.match(String(reply), /^HTTP\/1\.1 400/);
  assert.equal((await ask('/config')).status, 200);
});

test('only Retell reaches its socket, and strange messages there do not stop the server', async () => {
  const guess = new WebSocket(`ws://127.0.0.1:${port}/llm-websocket/x`);
  await once(guess, 'error');
  const messages = [
    'not json',
    'null',
    '{"interaction_type":"response_required"}',
    '{"interaction_type":"response_required","transcript":[null,{"role":"user","content":5}]}',
  ];
  const address = `ws://127.0.0.1:${port}/llm-websocket/${SECRET}/x`;
  for (const message of messages) {
    const ws = new WebSocket(address);
    await once(ws, 'open');
    ws.send(message);
    ws.close();
    await once(ws, 'close');
  }
  const broken = new WebSocket(address);
  await once(broken, 'open');
  broken._socket.write(Buffer.from([0xff, 0xff, 0xff, 0xff])); // not a WebSocket frame
  await once(broken, 'close');
  assert.equal((await ask('/config')).status, 200);
});
