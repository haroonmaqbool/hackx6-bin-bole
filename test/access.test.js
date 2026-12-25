// Who may open what: every address is tried as a stranger, a caller's phone, the demo's host and an operator.
// The keys are made up and the address cannot exist, so nothing reaches Supabase.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { levelOf, mayOpen, ROUTES } from '../access.js';
import { addressOf, guessGuard } from '../guesses.js';

const accounts = {
  SUPABASE_URL: 'https://test.invalid',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
};
Object.assign(process.env, accounts, { DEMO_PIN: '0042' }); // auth.js and pin.js read them when imported
const auth = await import('../auth.js');
const pin = await import('../pin.js');

const servers = [];
async function boot(extra) {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  const { PATH, SystemRoot } = process.env;
  const env = { PATH, SystemRoot, PORT: port, DEMO_PIN: '0042', VOICE: 'azure', AZURE_SPEECH_KEY: 'none' };
  const server = spawn(process.execPath, ['server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...env, AZURE_SPEECH_REGION: 'test.invalid', ...extra },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  servers.push(server);
  await once(server.stdout, 'data');
  server.stdout.resume();
  return `http://localhost:${port}`;
}
let locked, pinOnly; // with operator accounts, and without
before(async () => ([locked, pinOnly] = await Promise.all([boot(accounts), boot({})])));
after(() => servers.forEach((server) => server.kill()));

const ask = (site, method, path, { cookie = '', body = '{}', headers } = {}) =>
  fetch(site + path, {
    method,
    body: method === 'POST' ? body : undefined,
    redirect: 'manual',
    headers: { cookie, ...headers },
  });
const cookies = {
  stranger: '',
  phone: pin.cookie('phone').split(';')[0],
  host: pin.cookie('host').split(';')[0],
  operator: `op=${auth.pass('desk@example.com')}`,
};
const MAY = {
  stranger: ['anyone'],
  phone: ['anyone', 'caller'],
  host: ['anyone', 'caller', 'staff'],
  operator: ['anyone', 'caller', 'staff', 'account'],
};

test('every route refuses everyone it is not for', async () => {
  for (const [who, levels] of Object.entries(MAY))
    for (const [route, level] of Object.entries(ROUTES)) {
      if (levels.includes(level)) continue;
      const [method, path] = route.split(' ');
      assert.equal((await ask(locked, method, path, { cookie: cookies[who] })).status, 401, `${who} ${route}`);
    }
  assert.equal((await ask(locked, 'GET', '/events', { cookie: cookies.phone })).status, 401); // the desk's view
  assert.equal((await ask(locked, 'GET', `/photo/${randomUUID()}.jpg`)).status, 401);
});

test('each kind of visitor may do what it is for', () => {
  const locks = { pin: true, accounts: true };
  const people = { stranger: {}, phone: { role: 'phone' }, host: { role: 'host' }, operator: { operator: 'a@b.c' } };
  for (const [who, levels] of Object.entries(MAY))
    for (const level of ['anyone', 'caller', 'staff', 'account'])
      assert.equal(mayOpen(level, people[who], locks), levels.includes(level), `${who} ${level}`);
  // No accounts here: the PIN opens the city view too. No locks at all: a laptop, where everything is open.
  assert.ok(mayOpen('account', people.host, { pin: true, accounts: false }));
  assert.ok(!mayOpen('account', people.phone, { pin: true, accounts: false }));
  assert.ok(mayOpen('account', people.stranger, { pin: false, accounts: false }));
  // Accounts but no PIN: someone in an emergency still never signs in.
  assert.ok(mayOpen('caller', people.stranger, { pin: false, accounts: true }));
  assert.ok(!mayOpen('staff', people.stranger, { pin: false, accounts: true }));
});

test('an address that is not listed does not exist, not even for an operator', async () => {
  const { operator: cookie } = cookies;
  for (const [method, path] of [
    ['GET', '/start'],
    ['POST', '/config'],
    ['PUT', '/start'],
    ['DELETE', '/dashboard/operators'],
    ['POST', '/operator.html'],
    ['POST', '/ACCEPT'],
    ['POST', '/accept/'],
    ['POST', '/%61ccept'],
    ['GET', '/server.js'],
    ['GET', '/.env'],
    ['GET', '/shared/..%2f..%2f.env'],
    ['GET', '/constructor'],
    ['GET', '/__proto__'],
  ])
    assert.equal((await ask(locked, method, path, { cookie })).status, 404, `${method} ${path}`);
});

test('a page nobody listed is closed to all but an operator', async () => {
  assert.equal(levelOf('GET', '/x', { file: 'public/dashboard/new.html' }), 'account');
  const open = [];
  for (const name of await readdir(new URL('../public', import.meta.url), { recursive: true })) {
    const file = `public/${name.replaceAll('\\', '/')}`;
    if (file.endsWith('.html') && levelOf('GET', '/x', { file }) === 'anyone') open.push(file);
  }
  assert.deepEqual(open.sort(), [
    'public/dashboard/home.html',
    'public/dashboard/launch.html',
    'public/operator/login.html',
  ]);
});

test("a crew link shows its own call's card and opens nothing else", async () => {
  const cookie = `${cookies.host}; phone=${randomUUID()}`;
  await ask(locked, 'POST', '/start', { cookie, body: '{"emergency_type":"accident"}' });
  const desk = await ask(locked, 'GET', '/events', { cookie });
  const reader = desk.body.getReader();
  let text = '';
  while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  const { crewLink, id } = JSON.parse(text.match(/data: (.*)/)[1]);
  const key = crewLink.slice('/crew/'.length);

  // Someone with the link and nothing else.
  assert.equal((await ask(locked, 'GET', crewLink)).status, 200);
  const card = await (await ask(locked, 'GET', `/handover?key=${key}`)).json();
  assert.equal(card.title, 'Accident');
  for (const path of ['/dashboard/activity', '/events', '/config', '/speech-token', `/dashboard/call`])
    assert.equal((await ask(locked, 'GET', `${path}?key=${key}`)).status, 401, path);
  assert.equal((await ask(locked, 'GET', `/operator.html?key=${key}`)).status, 302);
  assert.equal((await ask(locked, 'POST', `/reset?key=${key}`)).status, 401);
  assert.equal((await ask(locked, 'GET', `/photo/${randomUUID()}.jpg?key=${key}`)).status, 401);
  for (const wrong of [randomUUID(), '', '__proto__', id])
    assert.equal((await ask(locked, 'GET', `/handover?key=${wrong}`)).status, 404, wrong);

  await ask(locked, 'POST', '/reset', { cookie, body: JSON.stringify({ id }) });
  const closed = await (await ask(locked, 'GET', `/handover?key=${key}`)).json();
  assert.equal(closed.closed, true);
  assert.equal(closed.photo, null);
});

// Opens a call with a marked photo, as far as the operator's approval, and returns what the crew's link needs.
async function approvedCall(site) {
  const cookie = `phone=${randomUUID()}`;
  await ask(site, 'POST', '/start', { cookie, body: '{"emergency_type":"accident"}' });
  const region = JSON.stringify({ x: 0.2, y: 0.3, w: 0.4, h: 0.4, box: true, side: 1, manual: false });
  const flag = new URLSearchParams({ x: 0.4, y: 0.5, marks: '[]', region });
  const jpeg = Buffer.from('ffd8ffe000104a464946', 'hex');
  assert.equal((await ask(site, 'POST', `/photo?${flag}`, { cookie, body: jpeg })).status, 200);
  const reader = (await ask(site, 'GET', '/events', { cookie })).body.getReader();
  let text = '';
  while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  const { crewLink, id, photo } = JSON.parse(text.match(/data: (.*)/)[1]);
  const key = crewLink.slice('/crew/'.length);
  const press = (path, fields) => ask(site, 'POST', path, { cookie, body: JSON.stringify({ id, ...fields }) });
  return {
    jpeg,
    press,
    card: async () => (await ask(site, 'GET', `/handover?key=${key}`)).json(),
    picture: (k = key) => ask(site, 'GET', `/photo/${photo.id}.jpg?key=${k}`),
    async approve(approve = true) {
      assert.equal((await press('/skip')).status, 200);
      await press('/accept');
      await press('/decision', { approve });
    },
  };
}

test('the crew keeps the photo and its mark after the call, for a limited time only', async () => {
  const site = await boot({ DEMO_PIN: '', CREW_PHOTO_MS: '1500' });
  const call = await approvedCall(site);
  await call.approve();
  assert.equal((await call.card()).status, 'approved');
  await call.press('/reset');
  const closed = await call.card();
  assert.ok(closed.closed && closed.photo);
  assert.deepEqual([closed.photoMark.x, closed.photoMark.region.manual], [0.4, false]);
  assert.deepEqual(Buffer.from(await (await call.picture()).arrayBuffer()), call.jpeg);
  assert.equal((await call.picture(randomUUID())).status, 404); // another key does not open it
  await new Promise((done) => setTimeout(done, 1800));
  const later = await call.card();
  assert.deepEqual([later.closed, later.photo, later.photoMark], [true, null, null]);
  assert.equal((await call.picture()).status, 404);
});

test('the photo goes at once when help arrived or was not approved', async () => {
  const site = await boot({ DEMO_PIN: '' });
  for (const end of [
    async (call) => (await call.approve(), call.press('/resolve')),
    (call) => call.approve(false),
    (call) => call.press('/reset'), // ended before anyone decided
  ]) {
    const call = await approvedCall(site);
    assert.equal((await call.picture()).status, 200);
    await end(call);
    const card = await call.card();
    assert.deepEqual([card.closed, card.photo, card.photoMark], [true, null, null]);
    assert.equal((await call.picture()).status, 404);
  }
});

test('without operator accounts, a made-up operator pass opens nothing', async () => {
  const body = Buffer.from(JSON.stringify({ email: 'x@example.com', until: Date.now() + 1e9 })).toString('base64url');
  const cookie = `op=${body}.${createHmac('sha256', '').update(body).digest('base64url')}`; // signed with no key
  assert.equal((await ask(pinOnly, 'GET', '/operator.html', { cookie })).status, 302);
  assert.equal((await ask(pinOnly, 'GET', '/dashboard/activity', { cookie })).status, 401);
  assert.equal((await ask(pinOnly, 'POST', '/reset', { cookie })).status, 401);
});

test('another website cannot press a button here, or frame a page', async () => {
  const { host: cookie } = cookies;
  const from = (site) => ({ cookie, headers: { 'sec-fetch-site': site } });
  assert.equal((await ask(locked, 'POST', '/reset', from('cross-site'))).status, 403);
  assert.equal((await ask(locked, 'POST', '/reset', from('same-site'))).status, 403);
  assert.equal((await ask(locked, 'GET', '/logout', from('cross-site'))).status, 403);
  assert.equal((await ask(locked, 'POST', '/reset', from('same-origin'))).status, 200);
  const page = await ask(locked, 'GET', '/operator.html', from('none'));
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
});

test('guessing a password gets slow, and what went wrong inside is not told', async () => {
  const guess = (from) =>
    ask(locked, 'POST', '/login', {
      body: JSON.stringify({ email: 'desk@example.com', password: 'guess' }),
      headers: { 'x-forwarded-for': from },
    });
  const answers = await Promise.all(Array.from({ length: 12 }, () => guess('10.1.1.1')));
  assert.equal(answers.filter(({ status }) => status === 429).length, 7); // five were tried, even all at once
  const failed = answers.find(({ status }) => status === 500);
  assert.deepEqual(await failed.json(), { error: 'Something went wrong. Try again.' });
  assert.equal((await guess('10.1.1.2')).status, 500); // someone else is not held up
});

test('each address is counted on its own, whatever its port', () => {
  const from = (header) => addressOf({ headers: { 'x-forwarded-for': header }, socket: {} });
  assert.equal(from('1.2.3.4, 9.8.7.6:5050'), '9.8.7.6');
  assert.equal(from('[2001:db8::1]:5000'), '2001:db8:0:0');
  assert.equal(from('2001:0db8:0:0:ffff::2'), '2001:db8:0:0'); // the same home, with another address of its own
  assert.equal(from('::ffff:9.8.7.6'), '9.8.7.6');
  assert.equal(addressOf({ headers: {}, socket: { remoteAddress: '::1' } }), '0:0:0:0');

  const { waitFor, failed } = guessGuard();
  for (let i = 0; i < 5; i++) failed('x', 0);
  assert.equal(waitFor('x', 0), 60);
  failed('x', 3 * 3600e3); // hours later: it starts again
  assert.equal(waitFor('x', 3 * 3600e3), 0);
});

test('a flood of calls nobody is behind makes room for a real one', async () => {
  const call = (cookie) =>
    ask(pinOnly, 'POST', '/start', {
      cookie: `${cookies.pinPhone}; ${cookie}`,
      body: JSON.stringify({ emergency_type: 'medical' }),
    });
  const entered = await ask(pinOnly, 'POST', '/pin', { body: JSON.stringify({ pin: '0042' }) });
  const host = (cookies.pinPhone = entered.headers.get('set-cookie').split(';')[0]);
  const real = `phone=${randomUUID()}`;
  const page = await ask(pinOnly, 'GET', '/events?role=user', { cookie: `${host}; ${real}` });
  await call(`phone=${randomUUID()}`); // on the desk
  await call(real);
  for (let i = 0; i < 90; i++) assert.equal((await call(`phone=${randomUUID()}`)).status, 200);
  const open = await (await ask(pinOnly, 'GET', '/dashboard/activity', { cookie: host })).json();
  assert.equal(open.length, 60);
  const { value } = await page.body.getReader().read();
  assert.match(new TextDecoder().decode(value), /event: state/);
  // The real caller is still in.
  const tapped = await ask(pinOnly, 'POST', '/tap', {
    cookie: `${host}; ${real}`,
    body: JSON.stringify({ slot: 'conscious', value: 'yes' }),
  });
  assert.equal(tapped.status, 200); // without a call this is refused
});

test('odd input is refused, never a crash', async () => {
  const cookie = `${cookies.phone}; phone=${randomUUID()}`;
  await ask(locked, 'POST', '/start', { cookie, body: '{"emergency_type":"medical"}' });
  for (const [path, body] of [
    ['/tap', '{"slot":"__proto__","value":"x"}'],
    ['/tap', '{"slot":"constructor","value":"name"}'],
    ['/tap', '[]'],
    ['/tap', '{'],
    ['/start', '{"emergency_type":["fire"]}'],
    ['/location', '{"lat":"x","lng":{}}'],
    ['/photo', 'not a picture'],
    ['/look', 'not a picture'],
  ])
    assert.equal((await ask(locked, 'POST', path, { cookie, body })).status, 400, `${path} ${body}`);
  assert.equal((await ask(locked, 'POST', '/pin', { body: '{"pin":{"toString":1}}' })).status, 401);
});

test('a family link shows how far help is, opens nothing else, and tells the caller that it was opened', async () => {
  const phone = `${cookies.phone}; phone=${randomUUID()}`;
  const see = async (query, cookie) => {
    const live = await ask(locked, 'GET', `/events${query}`, { cookie });
    const reader = live.body.getReader();
    let text = '';
    while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
    await reader.cancel();
    return JSON.parse(text.match(/data: (.*)/)[1]);
  };
  const caller = () => see('?role=user', phone);
  const desk = (path, body = {}) => ask(locked, 'POST', path, { cookie: cookies.host, body: JSON.stringify(body) });
  // The tests before this one leave their calls on the desk.
  for (let i = 0; i < 70 && (await see('', cookies.host)).status !== 'idle'; i++) await desk('/reset');
  await ask(locked, 'POST', '/start', { cookie: phone, body: '{"emergency_type":"fire"}' });
  await desk('/accept');
  assert.equal((await caller()).family, null); // not before a human approved help
  await desk('/decision', { approve: true });
  const { family } = await caller();
  assert.equal(family.opened, false);
  assert.equal((await see('', cookies.host)).family, undefined); // the desk is not given the link
  const key = family.link.slice('/family/'.length);
  const status = (cookie) => ask(locked, 'GET', `/family-status?key=${key}`, { cookie });

  await status(phone); // the caller trying their own link is not family
  assert.equal((await ask(locked, 'GET', family.link)).status, 200); // a chat app fetching a preview is not family either
  assert.equal((await caller()).family.opened, false);
  assert.deepEqual(await (await status()).json(), { step: 'approved' }); // someone with the link and nothing else
  assert.equal((await caller()).family.opened, true);

  for (const path of ['/handover', '/family-status'])
    // a family key is no crew key, and a made-up one is nothing
    assert.equal(
      (await ask(locked, 'GET', `${path}?key=${path === '/handover' ? key : randomUUID()}`)).status,
      404,
      path,
    );
  for (const path of ['/events', '/config', '/dashboard/activity'])
    assert.equal((await ask(locked, 'GET', `${path}?key=${key}`)).status, 401, path);
  await desk('/resolve', { id: (await see('', cookies.host)).id });
  assert.deepEqual(await (await status()).json(), { step: 'arrived' }); // and it stays so after the call
});

test('the Proof opens with the PIN or a sign-in, follows a call, and keeps it until the next one', async () => {
  for (const who of ['stranger', 'phone']) {
    assert.equal((await ask(locked, 'GET', '/proof', { cookie: cookies[who] })).status, 302, who);
    assert.equal((await ask(locked, 'GET', '/events?role=proof', { cookie: cookies[who] })).status, 401, who);
  }
  for (const who of ['host', 'operator'])
    assert.equal((await ask(locked, 'GET', '/proof', { cookie: cookies[who] })).status, 200, who);

  const site = await boot({ DEMO_PIN: '' });
  const shown = async () => {
    const reader = (await ask(site, 'GET', '/events?role=proof')).body.getReader();
    let text = '';
    while (!text.includes('\n\n')) text += new TextDecoder().decode((await reader.read()).value);
    await reader.cancel();
    assert.match(text, /^event: proof\n/); // never the desk's own view
    return JSON.parse(text.match(/data: (.*)/)[1]);
  };
  assert.equal((await shown()).id, null);
  const caller = `phone=${randomUUID()}`;
  await ask(site, 'POST', '/start', { cookie: caller, body: '{"emergency_type":"accident"}' });
  await ask(site, 'POST', '/accept', { cookie: caller });
  assert.equal((await shown()).kind, 'accident');
  const { id } = await shown();
  await ask(site, 'POST', '/reset', { cookie: caller });
  assert.deepEqual([(await shown()).id, (await shown()).over], [id, true]);
  // A phone confirms its place before it calls, and sends both together: that is a tap too.
  const cookie = `phone=${randomUUID()}`;
  const place = { lat: 31.5, lng: 74.3, confirmed: true };
  await ask(site, 'POST', '/start', { cookie, body: JSON.stringify({ emergency_type: 'fire', ...place }) });
  assert.equal((await shown()).id, id); // nobody has picked it up yet
  await ask(site, 'POST', '/accept', { cookie });
  let where;
  for (let i = 0; i < 40 && !where; i++) {
    where = (await shown()).rows.flatMap((row) => row.facts ?? []).find(({ slot }) => slot === 'location');
    if (!where) await new Promise((done) => setTimeout(done, 100));
  }
  assert.deepEqual([where.gps, where.traced], [false, true]);
});
