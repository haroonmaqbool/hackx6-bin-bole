// The server itself: it is started on a free port, with no real keys, and called the way the pages call it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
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
    RETELL_SOCKET_SECRET: 'test-secret',
    PLACE_SERVICE: 'https://test.invalid',
  };
  const { PATH, SystemRoot } = process.env;
  server = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { PATH, SystemRoot, PORT: port, ...keys },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  // It says so once it is listening. If it stops before that, the tests must fail, not wait.
  const stopped = once(server, 'exit').then(() => assert.fail('the server did not start'));
  await Promise.race([once(server.stdout, 'data'), stopped]);
  stopped.catch(() => {});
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

test('phones that keep no cookies each have their own call', async () => {
  await clearDesk();
  const visit = async () => (await (await fetch(`${address}/config`)).json()).phone;
  const [first, second] = [await visit(), await visit()];
  assert.ok(first && second && first !== second);
  await post('/start', { emergency_type: 'fire', lat: 31.47, lng: 74.41, confirmed: true }, { 'x-phone': first });
  assert.equal((await call(`?role=user&phone=${first}`)).facts.emergency_type, 'fire');
  assert.equal((await call(`?role=user&phone=${second}`)).status, 'idle');
  // A page with no id at all still places its call, and nobody else is shown it.
  await post('/start', { emergency_type: 'medical' });
  assert.equal((await call('?role=user')).status, 'idle');
  assert.equal((await call()).incoming.length, 2);
  await clearDesk();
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

test('the most urgent caller rings next, not the oldest, and the operator sees why', async () => {
  const { second } = await twoCallers();
  const third = await newPhone();
  await third.post('/start', { emergency_type: 'medical' });
  await third.post('/tap', { slot: 'breathing', value: 'no' });
  const during = await call();
  assert.equal(during.facts.emergency_type, 'fire'); // the call in progress is never taken away
  assert.deepEqual(
    during.incoming.map(({ type, level, why }) => [type, level, why]),
    [
      ['medical', 'critical', ['Not breathing normally']],
      ['fire', 'urgent', []],
      ['accident', 'urgent', []],
    ],
  );
  await post('/reset', { id: during.id });
  assert.equal((await call()).facts.emergency_type, 'medical');
  assert.equal((await second.sees()).level, undefined); // a phone is never told its place in the line
  await clearDesk();
});

test('a more urgent call does not slip under the Accept button', async () => {
  await clearDesk();
  const [first, second] = [await newPhone(), await newPhone()];
  await first.post('/start', { emergency_type: 'accident' });
  await second.post('/start', { emergency_type: 'medical' });
  await second.post('/tap', { slot: 'breathing', value: 'no' });
  const desk = await call();
  assert.equal(desk.facts.emergency_type, 'accident');
  assert.equal(desk.incoming[0].type, 'medical'); // first in the list, for the operator to pick
  await clearDesk();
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

test('approved help can be marked as resolved, and only approved help', async () => {
  await clearDesk();
  const phone = await newPhone();
  await phone.post('/start', { emergency_type: 'fire', lat: 31.47, lng: 74.41, confirmed: true });
  await post('/accept');
  const desk = await call();

  await post('/resolve', { id: desk.id });
  assert.equal((await call()).status, 'active'); // only approved help can have arrived
  await post('/decision', { approve: true });
  await post('/resolve', { id: desk.id });
  assert.equal((await call()).status, 'idle');
  const [latest] = await (await fetch(`${address}/dashboard/activity`)).json();
  assert.equal(latest.status, 'resolved');
});

test('an address that is not one gets an error, and the server goes on', async () => {
  const { port } = new URL(address);
  const socket = connect(port, 'localhost');
  socket.end('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  let answer = '';
  for await (const chunk of socket) answer += chunk;
  assert.match(answer, /^HTTP\/1.1 400/);
  assert.equal((await fetch(`${address}/config`)).status, 200);
});

test('the address Retell uses is secret, and strange messages there do not stop the server', async () => {
  const socketAt = (path) => new WebSocket(`${address.replace('http', 'ws')}${path}`);
  const stranger = socketAt('/llm-websocket/any');
  assert.equal(
    await new Promise((done) => ((stranger.onerror = () => done('refused')), (stranger.onopen = () => done('open')))),
    'refused',
  );
  const line = socketAt('/llm-websocket/test-secret/any');
  await new Promise((open) => (line.onopen = open));
  for (const text of [
    'null',
    '7',
    '{"interaction_type":"response_required","transcript":7}',
    '{"interaction_type":"response_required","transcript":[null]}',
  ])
    line.send(text);
  await new Promise((next) => setTimeout(next, 100));
  line.close();
  assert.equal((await fetch(`${address}/config`)).status, 200);
});

// A hard fall (public/user/fall.js): the phone calls by itself when nobody touches it, and says only what it felt.
test('a call the phone placed after a fall asks what happened, and the desk does not call it medical', async () => {
  await clearDesk();
  const phone = await newPhone();
  await phone.post('/start', { emergency_type: 'medical', fall: 'auto', lat: 31.52, lng: 74.35 });
  const seen = await phone.sees();
  assert.equal(seen.pending, 'emergency_type');
  assert.deepEqual([seen.fall.auto, seen.fall.tapped], [true, false]);
  const desk = await call();
  assert.equal(desk.incoming[0].type, 'fall');
  assert.ok(desk.log.some(({ text }) => text.includes('placed the call itself after a hard fall')));
  await phone.post('/tap', { slot: 'emergency_type', value: 'accident' });
  assert.equal((await call()).incoming[0].type, 'accident');
  assert.equal((await phone.sees()).fall.tapped, true);
});

test('a fall felt during a call is in the log once, and one felt just before is told with the call', async () => {
  await clearDesk();
  const phone = await newPhone();
  await phone.post('/start', { emergency_type: 'fire', lat: 31.47, lng: 74.41, confirmed: true });
  await phone.post('/fell');
  await phone.post('/fell');
  const felt = (await call()).log.filter(({ text }) => text.includes('felt a hard fall'));
  assert.equal(felt.length, 1);
  await clearDesk();
  const other = await newPhone();
  await other.post('/start', { emergency_type: 'medical', fall: true, lat: 31.47, lng: 74.41, confirmed: true });
  const desk = await call();
  assert.equal(desk.incoming[0].type, 'medical'); // they tapped it themselves
  assert.ok(desk.log.some(({ text }) => text.includes('felt a hard fall')));
});
