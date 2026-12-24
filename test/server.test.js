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
  const keys = { AZURE_SPEECH_KEY: 'none', AZURE_SPEECH_REGION: 'test.invalid', VOICE: 'azure' };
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

const post = async (path, body = {}) =>
  (await fetch(address + path, { method: 'POST', body: JSON.stringify(body) })).json();

// The call as a page sees it: the first message on /events is the whole state.
async function call() {
  const stop = new AbortController();
  const { body } = await fetch(`${address}/events`, { signal: stop.signal });
  let text = '';
  for await (const chunk of body) {
    text += Buffer.from(chunk).toString();
    if (text.includes('\n\n')) break;
  }
  stop.abort();
  return JSON.parse(text.split('\n\n')[0].split('data: ')[1]);
}

const startFire = () => post('/start', { emergency_type: 'fire', lat: 31.47, lng: 74.41, confirmed: true });

test('words heard when there is no call are not answered, and nothing reaches the phone', async () => {
  await post('/reset');
  const { error } = await post('/ask', { text: 'kitne log hain?' });
  assert.ok(error, 'the operator is told why nothing happened');
  const { pending, log } = await call();
  assert.equal(pending, null);
  assert.deepEqual(log, []);
});

test('words heard while the call still rings are not answered', async () => {
  await post('/reset');
  await startFire();
  await post('/ask', { text: 'kitne log hain?' });
  const { status, pending, log } = await call();
  assert.equal(status, 'ringing');
  assert.equal(pending, null);
  assert.ok(!log.some(({ who }) => who === 'ai' || who === 'operator'));
});

test('once the operator picks up, the same words are asked', async () => {
  await post('/reset');
  await startFire();
  await post('/accept');
  await post('/ask', { text: 'kitne log hain?' });
  assert.equal((await call()).pending, 'people_count');
});
