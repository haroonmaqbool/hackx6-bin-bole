// Operator sign-in: with the Supabase keys set, the desk needs a signed cookie and the phone never does.
// The keys are made up and the address cannot exist, so nothing reaches Supabase.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const keys = {
  SUPABASE_URL: 'https://test.invalid',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
};
Object.assign(process.env, keys); // auth.js reads them when imported
const auth = await import('../auth.js');

let server, address;
before(async () => {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  address = `http://localhost:${port}`;
  const { PATH, SystemRoot } = process.env;
  server = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: {
      PATH,
      SystemRoot,
      PORT: port,
      AZURE_SPEECH_KEY: 'none',
      AZURE_SPEECH_REGION: 'test.invalid',
      VOICE: 'azure',
      ...keys,
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await once(server.stdout, 'data');
  server.stdout.resume();
});
after(() => server.kill());

const get = (path, cookie = '') => fetch(address + path, { redirect: 'manual', headers: { cookie } });
const post = (path, cookie = '') => fetch(address + path, { method: 'POST', body: '{}', headers: { cookie } });

test('the desk sends a stranger to sign in, and the phone stays open', async () => {
  const desk = await get('/operator.html');
  assert.equal(desk.status, 302);
  assert.equal(desk.headers.get('location'), '/login.html?next=%2Foperator.html');
  assert.equal((await get('/login.html')).status, 200);
  for (const path of ['/accept', '/ask', '/decision', '/reset']) assert.equal((await post(path)).status, 401, path);
  assert.equal((await get('/dashboard/activity')).status, 401);
  assert.equal((await get('/events')).status, 401); // the operator's view of the call
  assert.equal((await get('/user.html')).status, 200);
  assert.equal((await post('/start')).status, 400); // reached the route (no emergency given), not refused
  const phone = await get('/events?role=user');
  assert.equal(phone.status, 200);
  await phone.body.cancel();
});

test('a signed cookie opens the desk; a forged or expired one does not', async () => {
  const good = `op=${auth.pass('desk@example.com')}`;
  assert.equal((await get('/operator.html', good)).status, 200);
  assert.equal((await get('/dashboard/activity', good)).status, 200);
  const [body] = auth.pass('desk@example.com').split('.');
  const forged = Buffer.from(JSON.stringify({ email: 'x@example.com', until: Date.now() + 1e9 })).toString('base64url');
  assert.equal((await get('/operator.html', `op=${forged}.${body.slice(0, 43)}`)).status, 302);
  assert.equal(auth.operatorOf(good, Date.now() + (auth.HOURS + 1) * 3600e3), null); // 12 hours later
  assert.equal(auth.operatorOf(good), 'desk@example.com');
});

test('signing out clears the cookie', async () => {
  const out = await get('/logout');
  assert.equal(out.status, 302);
  assert.match(out.headers.get('set-cookie'), /^op=;.*Max-Age=0/);
});
