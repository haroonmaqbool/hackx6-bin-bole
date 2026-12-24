// The admin pages against a stand-in for Supabase on this machine: operator accounts, the details of a call,
// and a call still going when the server stops. Nothing leaves this machine.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const desk = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'desk@example.com',
  created_at: '2026-12-01T00:00:00Z',
};
const night = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'night@example.com',
  created_at: '2026-12-02T00:00:00Z',
};
let users = [desk, night];
const added = []; // what the server asked Supabase to create
const saved = []; // call rows the server saved

const supabase = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
  const send = (code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  const { pathname } = new URL(req.url, 'http://x');
  const one = users.find((u) => pathname === `/auth/v1/admin/users/${u.id}`);
  if (req.headers.apikey !== 'sb_secret_test') return send(401, { message: 'Invalid API key' });
  if (pathname === '/rest/v1/calls') return req.method === 'POST' ? (saved.push(body), send(201, {})) : send(200, []);
  if (pathname === '/auth/v1/admin/users' && req.method === 'GET') return send(200, { users });
  if (pathname === '/auth/v1/admin/users' && req.method === 'POST') {
    if (users.some((u) => u.email === body.email))
      return send(422, { msg: 'A user with this email address has already been registered' });
    added.push(body);
    const user = { id: '00000000-0000-4000-8000-000000000003', email: body.email, created_at: '2026-12-25T00:00:00Z' };
    users = [...users, user];
    return send(200, user);
  }
  if (one && req.method === 'GET') return send(200, one);
  if (one && req.method === 'DELETE') return ((users = users.filter((u) => u !== one)), send(200, {}));
  send(404, { msg: 'not found' });
});

let server, address, auth;
before(async () => {
  supabase.listen(0);
  await once(supabase, 'listening');
  const keys = {
    SUPABASE_URL: `http://localhost:${supabase.address().port}`,
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    SUPABASE_SECRET_KEY: 'sb_secret_test',
  };
  Object.assign(process.env, keys); // auth.js signs the passes with the same made-up key as the server
  auth = await import('../auth.js');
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
after(() => (server.kill(), supabase.close()));

const as = (email) => ({ cookie: `op=${auth.pass(email)}` });
const get = (path, headers = {}) => fetch(address + path, { headers });
const post = (path, body, headers = {}) =>
  fetch(address + path, { method: 'POST', body: JSON.stringify(body), headers });

test('a stranger can neither see nor change the operators, nor open a call', async () => {
  assert.equal((await get('/dashboard/operators')).status, 401);
  assert.equal((await post('/dashboard/operators', { email: 'x@example.com', password: 'long enough' })).status, 401);
  assert.equal((await post('/dashboard/operators/remove', { id: night.id })).status, 401);
  assert.equal((await get('/dashboard/call?id=x')).status, 401);
  assert.deepEqual([added.length, users.length], [0, 2]); // nothing was changed
});

test('an operator adds and removes operators, but not their own account', async () => {
  const list = await (await get('/dashboard/operators', as(desk.email))).json();
  assert.deepEqual(
    list.map((p) => p.email),
    [desk.email, night.email],
  );

  const made = await post(
    '/dashboard/operators',
    { email: ' new@example.com ', password: 'long enough' },
    as(desk.email),
  );
  assert.equal(made.status, 200);
  assert.deepEqual(added, [{ email: 'new@example.com', password: 'long enough', email_confirm: true }]); // no invite email
  const twice = await post(
    '/dashboard/operators',
    { email: 'new@example.com', password: 'long enough' },
    as(desk.email),
  );
  assert.equal(twice.status, 400);
  assert.match((await twice.json()).error, /already been registered/);

  const self = await post('/dashboard/operators/remove', { id: desk.id }, as(desk.email));
  assert.equal(self.status, 400);
  assert.match((await self.json()).error, /your own account/);
  assert.ok(users.includes(desk));

  assert.equal((await get('/dashboard/activity', as(night.email))).status, 200);
  const gone = await post('/dashboard/operators/remove', { id: night.id }, as(desk.email));
  assert.deepEqual(await gone.json(), { removed: night.email });
  assert.ok(!users.includes(night));
  // Their pass is good for hours more, but they are signed out at once.
  assert.equal((await get('/dashboard/activity', as(night.email))).status, 401);
});

test('a call opens with its facts and its log; the list holds neither', async () => {
  const phone = { 'x-phone': '11111111-1111-4111-8111-111111111111' };
  await post('/start', { emergency_type: 'medical' }, phone);
  const [listed] = await (await get('/dashboard/activity', as(desk.email))).json();
  assert.equal(listed.type, 'medical');
  assert.equal(listed.facts, undefined);
  assert.equal(listed.log, undefined);
  const call = await (await get(`/dashboard/call?id=${listed.id}`, as(desk.email))).json();
  assert.equal(call.facts.emergency_type, 'medical');
  assert.deepEqual(call.log[0], { who: 'user', text: 'emergency: medical' });
  assert.equal((await get('/dashboard/call?id=nobody', as(desk.email))).status, 404);
});

// Last: it stops the server.
// Windows ends a process without telling it, so there is nothing to test there. Azure runs Linux.
test('a call still going when the server stops is kept, as ended', { skip: process.platform === 'win32' }, async () => {
  const [going] = await (await get('/dashboard/activity', as(desk.email))).json();
  server.kill('SIGTERM');
  const [code] = await once(server, 'exit');
  assert.equal(code, 0);
  const row = saved.find((r) => r.id === going.id);
  assert.equal(row.status, 'ended');
  assert.equal(row.emergency_type, 'medical');
  assert.ok(row.ended_at && row.log.length);
});
