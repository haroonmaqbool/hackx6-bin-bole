// The real server, with no keys: strange requests must not stop it, and a resolved call leaves only its summary.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { connect, createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { WebSocket } from 'ws';

let server;
let port;
const url = (path) => `http://127.0.0.1:${port}${path}`;
const get = async (path) => (await fetch(url(path))).json();
const post = (path, body = {}) => fetch(url(path), { method: 'POST', body: JSON.stringify(body) });

before(async () => {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  port = probe.address().port;
  probe.close();
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/_KEY$|^VOICE$|^BRAIN$|^PUBLIC_HOST$/.test(name)),
  );
  server = spawn(process.execPath, ['server.js'], {
    cwd: new URL('..', import.meta.url),
    env: { ...env, PORT: port },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await once(server.stdout, 'data');
});
after(() => server.kill());

test('an address that is not one gets an error, and the server goes on', async () => {
  const socket = connect(port, '127.0.0.1');
  socket.write('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  const [reply] = await once(socket, 'data');
  assert.match(String(reply), /^HTTP\/1\.1 400/);
  assert.ok((await get('/config')).emergencies);
});

test('strange messages on the Retell socket do not stop the server', async () => {
  const messages = [
    'not json',
    'null',
    '{"interaction_type":"response_required"}',
    '{"interaction_type":"response_required","transcript":[null,{"role":"user","content":5}]}',
  ];
  for (const message of messages) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/llm-websocket/x`);
    await once(ws, 'open');
    ws.send(message);
    ws.close();
    await once(ws, 'close');
  }
  const broken = new WebSocket(`ws://127.0.0.1:${port}/llm-websocket/x`);
  await once(broken, 'open');
  broken._socket.write(Buffer.from([0xff, 0xff, 0xff, 0xff])); // not a WebSocket frame
  await once(broken, 'close');
  assert.ok((await get('/config')).emergencies);
});

test('a resolved call is counted, and everything else about it is gone', async () => {
  const latest = async () => (await get('/dashboard/activity'))[0];
  await post('/start', { emergency_type: 'fire' });
  await post('/resolve');
  assert.equal((await latest()).status, 'ringing', 'only approved help can be resolved');
  post('/accept').catch(() => {}); // answers when the voice is done, which this test does not need
  while ((await latest()).status !== 'active') await new Promise((next) => setTimeout(next, 20));
  await post('/decision', { approve: true });
  assert.equal((await latest()).status, 'approved');
  await post('/resolve');
  const { status, type } = await latest();
  assert.deepEqual({ status, type }, { status: 'resolved', type: 'fire' });
  const card = await get('/handover');
  assert.deepEqual([card.id, card.kind, card.place, card.confirmed], [null, null, null, []]);
  await post('/resolve'); // a second press changes nothing
  assert.equal((await get('/dashboard/activity')).filter((call) => call.status === 'resolved').length, 1);
});
