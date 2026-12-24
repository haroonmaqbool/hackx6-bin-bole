// The demo PIN where operators have accounts: it opens the desk, but never the city view, the accounts or what was said in a call.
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
  const env = { PATH, SystemRoot, PORT: port, DEMO_PIN: '0000', VOICE: 'azure', AZURE_SPEECH_KEY: 'none' };
  server = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...env, AZURE_SPEECH_REGION: 'test.invalid', ...keys },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await once(server.stdout, 'data');
  server.stdout.resume();
});
after(() => server.kill());

const ask = (path, cookie, body) =>
  fetch(address + path, {
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    redirect: 'manual',
    headers: { cookie },
  });
const host = async () => (await ask('/pin', '', { pin: '0000' })).headers.get('set-cookie').split(';')[0];

test('the PIN opens the desk without an account', async () => {
  const cookie = await host();
  for (const path of ['/operator.html', '/handover']) assert.equal((await ask(path, cookie)).status, 200, path);
});

test('the PIN alone never opens the city view: it asks for an operator to sign in', async () => {
  const cookie = await host();
  const page = await ask('/dashboard/admin.html', cookie);
  assert.equal(page.status, 302);
  assert.equal(page.headers.get('location'), '/login.html?next=%2Fdashboard%2Fadmin.html');
  assert.equal((await ask('/dashboard/activity', cookie)).status, 401);
  const stranger = await ask('/dashboard/admin.html', '');
  assert.equal(stranger.headers.get('location'), '/launch.html?next=%2Fdashboard%2Fadmin.html');
});

test('the PIN alone never reaches the accounts, or what was said in a call', async () => {
  const cookie = await host();
  assert.equal((await ask('/dashboard/operators', cookie)).status, 401);
  assert.equal((await ask('/dashboard/operators', cookie, { email: 'x@example.com', password: 'x' })).status, 401);
  assert.equal((await ask('/dashboard/operators/remove', cookie, { id: 'x' })).status, 401);
  assert.equal((await ask('/dashboard/call?id=x', cookie)).status, 401);
});

test('an operator needs no PIN, and sees every call and who took it', async () => {
  const operator = `op=${auth.pass('desk@example.com')}`;
  for (const path of ['/operator.html', '/dashboard/admin.html', '/dashboard/activity'])
    assert.equal((await ask(path, operator)).status, 200, path);
  assert.equal((await ask('/dashboard/call?id=x', operator)).status, 404); // allowed, and there is no such call
  await ask('/start', `${operator}; phone=11111111-1111-4111-8111-111111111111`, { emergency_type: 'fire' });
  const ringing = async () => (await (await ask('/dashboard/activity', operator)).json())[0].status === 'ringing';
  for (let i = 0; i < 100 && !(await ringing()); i++) await new Promise((next) => setTimeout(next, 100));
  await ask('/accept', operator, {});
  const [call] = await (await ask('/dashboard/activity', operator)).json();
  assert.equal(call.operator, 'desk@example.com');
});
