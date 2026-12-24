// The server itself: it is started on a free port, with no real keys, and called the way the pages call it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

let server, address;

async function freePort() {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

before(async () => {
  const port = await freePort();
  address = `http://localhost:${port}`;
  // A made-up voice address that cannot exist, so nothing is sent to a real service or paid for.
  const keys = {
    AZURE_SPEECH_KEY: 'none',
    AZURE_SPEECH_REGION: 'test.invalid',
    VOICE: 'azure',
    PLACE_SERVICE: 'https://test.invalid',
  };
  const { PATH, SystemRoot } = process.env;
  server = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { PATH, SystemRoot, PORT: port, ...keys },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await once(server.stdout, 'data'); // it says so once it is listening
  server.stdout.resume();
});
after(() => server.kill());

const post = async (path, body = {}, headers = {}) =>
  (await fetch(address + path, { method: 'POST', body: JSON.stringify(body), headers })).json();

// The call as a page sees it: the first message on /events is the whole state. With no role, the operator's desk.
async function call(query = '', headers = {}) {
  const stop = new AbortController();
  const { body } = await fetch(`${address}/events${query}`, { signal: stop.signal, headers });
  let text = '';
  for await (const chunk of body) {
    text += Buffer.from(chunk).toString();
    if (text.includes('\n\n')) break;
  }
  stop.abort();
  return JSON.parse(text.split('\n\n')[0].split('data: ')[1]);
}

// One caller's phone. Like a browser, it keeps the cookie it is given.
async function newPhone() {
  const response = await fetch(`${address}/config`);
  const headers = { cookie: (response.headers.get('set-cookie') ?? '').split(';')[0] };
  return {
    headers,
    post: (path, body) => post(path, body, headers),
    sees: () => call('?role=user', headers),
  };
}

// End every call, the waiting ones too.
async function clearDesk() {
  for (let i = 0; i < 20 && (await call()).status !== 'idle'; i++) await post('/reset');
}

const startFire = () => post('/start', { emergency_type: 'fire', lat: 31.47, lng: 74.41, confirmed: true });

test('words heard when there is no call are not answered, and nothing reaches the phone', async () => {
  await clearDesk();
  const { error } = await post('/ask', { text: 'kitne log hain?' });
  assert.ok(error, 'the operator is told why nothing happened');
  const { pending, log } = await call();
  assert.equal(pending, null);
  assert.deepEqual(log, []);
});

test('words heard while the call still rings are not answered', async () => {
  await clearDesk();
  await startFire();
  await post('/ask', { text: 'kitne log hain?' });
  const { status, pending, log } = await call();
  assert.equal(status, 'ringing');
  assert.equal(pending, null);
  assert.ok(!log.some(({ who }) => who === 'ai' || who === 'operator'));
});

test('once the operator picks up, the same words are asked', async () => {
  await clearDesk();
  await startFire();
  await post('/accept');
  await post('/ask', { text: 'kitne log hain?' });
  assert.equal((await call()).pending, 'people_count');
});

// Two callers at once: a fire the operator has picked up, and a road accident that comes in during it.
async function twoCallers() {
  await clearDesk();
  const [first, second] = [await newPhone(), await newPhone()];
  await first.post('/start', { emergency_type: 'fire', lat: 31.47, lng: 74.41, confirmed: true });
  await post('/accept');
  await second.post('/start', { emergency_type: 'accident', lat: 31.52, lng: 74.35, confirmed: true });
  return { first, second };
}

test('a second caller does not end the first call: they wait, and the operator sees that', async () => {
  const { first, second } = await twoCallers();
  const desk = await call();
  assert.equal(desk.status, 'active');
  assert.equal(desk.facts.emergency_type, 'fire');
  assert.deepEqual(
    desk.waiting.map(({ type }) => type),
    ['accident'],
  );
  assert.equal((await first.sees()).facts.emergency_type, 'fire');
  assert.equal((await second.sees()).facts.emergency_type, 'accident');
});

test('the operator sees every caller with their place, and chooses whom to take until one is picked up', async () => {
  await clearDesk();
  const [first, second] = [await newPhone(), await newPhone()];
  await first.post('/start', { emergency_type: 'fire', lat: 31.47, lng: 74.41, confirmed: true });
  await second.post('/start', { emergency_type: 'violence', lat: 31.52, lng: 74.35, confirmed: true });
  let desk = await call();
  assert.equal(desk.facts.emergency_type, 'fire'); // whoever called first is on the desk
  assert.deepEqual(
    desk.incoming.map(({ type, location }) => [type, location.lat]),
    [
      ['fire', 31.47],
      ['violence', 31.52],
    ],
  );
  assert.equal(desk.canPick, true);
  await post('/pick', { id: desk.incoming[1].id });
  desk = await call();
  assert.equal(desk.facts.emergency_type, 'violence');
  assert.deepEqual(
    desk.waiting.map(({ type }) => type),
    ['fire'],
  );
  // Once picked up, the other caller waits until this call ends.
  await post('/accept');
  await post('/pick', { id: desk.incoming[0].id });
  desk = await call();
  assert.equal(desk.facts.emergency_type, 'violence');
  assert.equal(desk.canPick, false);
  assert.equal((await first.sees()).incoming, undefined); // a phone is never shown the other callers
});

test('what a waiting caller taps goes into their own call only', async () => {
  const { first, second } = await twoCallers();
  await second.post('/tap', { slot: 'people_count', value: '3' });
  assert.equal((await second.sees()).facts.people_count, '3');
  assert.equal((await first.sees()).facts.people_count, undefined);
  assert.equal((await call()).facts.people_count, undefined);
});

test('a phone is shown nothing about anyone else, and one without a call cannot change one', async () => {
  const { first } = await twoCallers();
  assert.equal((await first.sees()).waiting, undefined);
  const visitor = await newPhone();
  const seen = await visitor.sees();
  assert.equal(seen.status, 'idle');
  assert.deepEqual([seen.facts, seen.location, seen.log], [{}, null, []]);
  await visitor.post('/tap', { slot: 'injured', value: 'yes' });
  await visitor.post('/location', { lat: 1, lng: 1, confirmed: true });
  const desk = await call();
  assert.equal(desk.facts.injured, undefined);
  assert.equal(desk.location.lat, 31.47);
});

test('when a call ends, the caller who waited longest rings next, with what they already answered', async () => {
  const { first, second } = await twoCallers();
  const third = await newPhone();
  await third.post('/start', { emergency_type: 'violence' });
  await second.post('/tap', { slot: 'people_count', value: '3' });
  await post('/reset', { id: (await call()).id });
  assert.equal((await first.sees()).status, 'idle');
  const desk = await call();
  assert.equal(desk.facts.emergency_type, 'accident');
  assert.equal(desk.facts.people_count, '3');
  assert.deepEqual(
    desk.waiting.map(({ type }) => type),
    ['violence'],
  );
});

test('pressing End call twice does not end the next call', async () => {
  const { second } = await twoCallers();
  const { id } = await call();
  await post('/reset', { id });
  await post('/reset', { id });
  assert.equal((await call()).facts.emergency_type, 'accident');
  assert.notEqual((await second.sees()).status, 'idle');
});

test('the same phone starting again keeps the call it has', async () => {
  const { first } = await twoCallers();
  const { id } = await call();
  await first.post('/start', { emergency_type: 'medical' });
  assert.equal((await call()).id, id);
  assert.equal((await first.sees()).id, id);
});

test('a phone that goes away is noticed while another phone is still there', async () => {
  const { first, second } = await twoCallers();
  const stop = new AbortController();
  const other = await fetch(`${address}/events?role=user`, { signal: stop.signal, headers: second.headers });
  await first.sees(); // opens the page, then closes it
  await new Promise((done) => setTimeout(done, 100));
  assert.ok((await call()).goneAt, 'the first phone is gone');
  assert.equal((await call()).waiting.length, 1);
  stop.abort();
  await other.body.cancel().catch(() => {});
});

test('the city view counts the waiting calls too', async () => {
  await twoCallers();
  const rows = await (await fetch(`${address}/dashboard/activity`)).json();
  const open = rows.filter(({ status }) => ['preparing', 'ringing', 'active'].includes(status));
  assert.deepEqual(open.map(({ type }) => type).sort(), ['accident', 'fire']);
});
