// The demo PIN: with it set, nothing that costs credits works without the PIN or the code on the host's screen.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

Object.assign(process.env, { DEMO_PIN: '0042', GEMINI_API_KEY: 'none' }); // pin.js reads them when imported
const pin = await import('../pin.js');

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
      DEMO_PIN: '0042',
      GEMINI_API_KEY: 'none',
      AZURE_SPEECH_KEY: 'none',
      AZURE_SPEECH_REGION: 'test.invalid',
      VOICE: 'azure',
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await once(server.stdout, 'data');
  server.stdout.resume();
});
after(() => server.kill());

const ask = (path, { cookie = '', body, from = '10.0.0.1' } = {}) =>
  fetch(address + path, {
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    redirect: 'manual',
    headers: { cookie, 'x-forwarded-for': from },
  });
const cookieOf = (response) => response.headers.get('set-cookie').split(';')[0];

test('a stranger sees the landing page and nothing that costs credits', async () => {
  for (const path of ['/', '/launch.html', '/shared/shared.css', '/pictures/index.json'])
    assert.equal((await ask(path)).status, 200, path);
  for (const path of ['/user.html', '/user/user.html', '/operator.html', '/dashboard/', '/dashboard/admin.html']) {
    const page = await ask(path);
    assert.equal(page.status, 302, path);
    assert.equal(page.headers.get('location'), `/launch.html?next=${encodeURIComponent(path)}`);
  }
  for (const path of ['/start', '/tap', '/look', '/photo', '/talk', '/accept', '/ask'])
    assert.equal((await ask(path, { body: {} })).status, 401, path);
  for (const path of ['/config', '/events', '/events?role=user', '/speech-token', '/dashboard/activity'])
    assert.equal((await ask(path)).status, 401, path);
});

test('the PIN opens everything, and its answer never leads off the site', async () => {
  assert.deepEqual(await (await ask('/launch')).json(), { length: 4, wait: 0 });
  const right = await ask('/pin', { body: { pin: '0042', next: '//evil.example' } });
  assert.equal(right.status, 200);
  assert.deepEqual(await right.json(), { next: '/operator.html' });
  const cookie = cookieOf(right);
  for (const path of ['/operator.html', '/dashboard/admin.html', '/user.html', '/dashboard/activity', '/config'])
    assert.equal((await ask(path, { cookie })).status, 200, path);
});

test('a scanned code opens the caller app only, never the desk', async () => {
  const cookie = cookieOf(await ask('/pin', { body: { pin: '0042' } }));
  // Seen through a public address, as on Azure: fetch does not let a test set Host, so the code comes from /launch
  // only when this laptop has a phone link. The code itself is tested below, and a wrong one here.
  const launch = await (await ask('/launch', { cookie })).json();
  assert.equal(launch.phones, 0);
  const old = await ask('/join/AAAAAAAA');
  assert.equal(old.headers.get('location'), '/launch.html?expired=1');
  assert.equal(old.headers.get('set-cookie'), null);

  const phone = pin.cookie('phone').split(';')[0];
  assert.equal((await ask('/user.html', { cookie: phone })).status, 200);
  assert.equal((await ask('/start', { cookie: phone, body: {} })).status, 400); // reached the route
  assert.equal((await ask('/operator.html', { cookie: phone })).status, 302);
  assert.equal((await ask('/demo.html', { cookie: phone })).status, 200); // its desk half asks for the PIN
  for (const path of ['/accept', '/decision', '/reset'])
    assert.equal((await ask(path, { cookie: phone, body: {} })).status, 401, path);
  assert.equal((await ask('/events', { cookie: phone })).status, 401);
  assert.equal((await ask('/launch', { cookie: phone })).status, 401); // it cannot hand out codes
});

test('a code works for ten minutes at most, and a new one comes every five', () => {
  const now = Date.now();
  const first = pin.joinCode(now);
  assert.equal(pin.joinCode(now + 4 * 60e3), first);
  assert.ok(pin.mayJoin(first, now));
  const second = pin.joinCode(now + 5 * 60e3);
  assert.notEqual(second, first);
  assert.ok(pin.mayJoin(first, now + 6 * 60e3));
  assert.ok(!pin.mayJoin(first, now + 10 * 60e3));
  assert.ok(!pin.mayJoin('', now));
});

test('a cookie cannot be forged, stretched or turned into the host', () => {
  const now = Date.now();
  const phone = pin.cookie('phone', now).split(';')[0];
  assert.equal(pin.roleOf(phone, now), 'phone');
  assert.equal(pin.roleOf(phone.replace('phone-', 'host-'), now), null);
  assert.equal(pin.roleOf(phone.replace(/-\d+/, '-9999999999999'), now), null);
  assert.equal(pin.roleOf(phone, now + 13 * 3600e3), null);
  assert.equal(pin.roleOf(undefined), null);
});

test('guessing gets slower: five tries, then a wait that doubles, for that address only', async () => {
  const from = '10.9.9.9';
  for (let i = 0; i < 4; i++) assert.equal((await (await ask('/pin', { body: { pin: '1' }, from })).json()).wait, 0);
  assert.ok((await (await ask('/pin', { body: { pin: '1' }, from })).json()).wait > 50);
  assert.equal((await ask('/pin', { body: { pin: '0042' }, from })).status, 401); // even the right one waits
  // A made-up address in front does not help: only the last one counts.
  assert.equal((await ask('/pin', { body: { pin: '0042' }, from: `1.2.3.4, ${from}:5050` })).status, 401);
  assert.equal((await ask('/pin', { body: { pin: '0042' }, from: '10.8.8.8' })).status, 200);

  const now = Date.now();
  for (let i = 0; i < 5; i++) pin.check('1', 'x', now);
  assert.equal(pin.waitFor('x', now), 60);
  pin.check('1', 'x', now + 61e3);
  assert.equal(pin.waitFor('x', now + 61e3), 120);
});

test('signing out ends the demo in that browser', async () => {
  const out = await ask('/logout');
  assert.equal(out.headers.get('location'), '/');
  assert.match(out.headers.get('set-cookie'), /demo=;.*Max-Age=0/);
});
