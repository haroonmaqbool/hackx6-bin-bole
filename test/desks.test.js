// Several operators at once: each has a desk, one call belongs to one desk, and a call is never left without an operator.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const keys = {
  SUPABASE_URL: 'https://test.invalid',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  SUPABASE_SECRET_KEY: 'sb_secret_test',
};
Object.assign(process.env, keys); // auth.js reads them when imported
const auth = await import('../auth.js');

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(what, happened, ms = 6000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (await happened()) return;
  assert.fail(`did not happen: ${what}`);
}

const servers = [];
after(() => servers.forEach((server) => server.kill()));
// Each test has a server of its own, so they can run side by side. No real service is reached (fake-services.js).
async function start(env = {}) {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  const { PATH, SystemRoot } = process.env;
  const server = spawn(process.execPath, ['--import', './test/fake-services.js', 'server.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: {
      PATH,
      SystemRoot,
      PORT: port,
      VOICE: 'azure',
      AZURE_SPEECH_KEY: 'none',
      AZURE_SPEECH_REGION: 'test',
      RETELL_SOCKET_SECRET: 'test-secret',
      DESK_GONE_MS: 300,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  servers.push(server);
  const stopped = once(server, 'exit').then(() => assert.fail('the server did not start'));
  await Promise.race([once(server.stdout, 'data'), stopped]);
  stopped.catch(() => {});
  server.stdout.resume();
  const address = `http://localhost:${port}`;

  // A page with live updates: what it was last shown (now), and every line it was given to say.
  async function open(cookie, query = '') {
    const post = async (path, body = {}) =>
      (await fetch(address + path, { method: 'POST', body: JSON.stringify(body), headers: { cookie } })).json();
    const page = { post, now: null, said: [], close: null, reopen: null };
    page.reopen = async () => {
      const stop = new AbortController();
      const { body } = await fetch(`${address}/events${query}`, { headers: { cookie }, signal: stop.signal });
      page.close = () => stop.abort();
      (async () => {
        let text = '';
        for await (const chunk of body) {
          text += Buffer.from(chunk).toString();
          const parts = text.split('\n\n');
          text = parts.pop();
          for (const part of parts) {
            const [, event, data] = part.match(/^event: (\w+)\ndata: (.*)$/s);
            if (event === 'state') page.now = JSON.parse(data);
            if (event === 'say') page.said.push(JSON.parse(data));
          }
        }
      })().catch(() => {});
      await until('the page is up to date', () => page.now);
    };
    await page.reopen();
    page.accept = () => post('/accept', { id: page.now.id });
    return page;
  }
  const desk = (name) => open(`desk=${name}`);
  const operator = (email) => open(`op=${auth.pass(email)}`);
  let phones = 0;
  async function phone(emergency_type, more = {}) {
    const id = `00000000-0000-4000-8000-${String(++phones).padStart(12, '0')}`;
    const page = await open(`phone=${id}`, '?role=user');
    await page.post('/start', { emergency_type, lat: 31.47, lng: 74.41, confirmed: true, ...more });
    await until('the call is made', () => page.now.id);
    return page;
  }
  return { address, port, desk, operator, phone };
}

const kindOf = (page) => page.now.facts.emergency_type;
const has = (page, words) => page.said.some(({ text }) => text.includes(words));
const FLOOR_3 = { slot: 'floor', value: '3' };

// Two operators, each on a call of their own: a on the fire, b on the danger call.
async function twoCalls(env) {
  const app = await start(env);
  const [a, b] = [await app.desk('a'), await app.desk('b')];
  const fire = await app.phone('fire');
  await until('a is offered the fire', () => a.now.id === fire.now.id);
  await a.accept();
  const danger = await app.phone('violence');
  await until('b is offered the danger call', () => b.now.id === danger.now.id);
  await b.accept();
  await until('both are on a call', () => a.now.status === 'active' && b.now.status === 'active');
  return { app, a, b, fire, danger };
}

// Side by side: most of the time is spent waiting.
describe('several operators', { concurrency: 6 }, () => {
  test('two operators answer two callers at the same time', async () => {
    const { a, b } = await twoCalls();
    assert.equal(kindOf(a), 'fire');
    assert.equal(kindOf(b), 'violence');
    assert.deepEqual(a.now.waiting, [], 'a call with another operator is not waiting');
    assert.deepEqual(b.now.waiting, []);
  });

  test('no operator hears the other one’s caller', async () => {
    const { a, b, fire, danger } = await twoCalls();
    await until('both openings are said', () => a.said.some((l) => l.last) && b.said.some((l) => l.last));
    const [before, after] = [b.said.length, danger.said.length];
    const heard = a.said.length;
    await fire.post('/tap', { slot: 'trapped', value: 'yes' });
    await until('a hears it', () => a.said.length > heard);
    await sleep(300);
    assert.equal(b.said.length, before);
    assert.equal(danger.said.length, after);
    const ids = new Set(a.said.map(({ id }) => id));
    assert.ok(!b.said.some(({ id }) => ids.has(id)), 'no line reached both desks');
  });

  test('what one operator asks, decides and ends stays on their own call', async () => {
    const { a, b, fire, danger } = await twoCalls();
    await a.post('/ask', { text: 'kitne log hain?' });
    await until('the fire caller is asked', () => fire.now.pending === 'people_count');
    assert.notEqual(danger.now.pending, 'people_count');
    await b.post('/decision', { approve: true, id: b.now.id });
    await until('the danger call is approved', () => danger.now.status === 'approved');
    assert.equal(fire.now.status, 'active');
    await b.post('/reset', { id: fire.now.id });
    assert.equal(fire.now.status, 'active', 'another desk cannot end it, even by its id');
    await a.post('/reset', { id: fire.now.id });
    await until('the fire call is over', () => a.now.status === 'idle');
    assert.equal(b.now.status, 'approved');
  });

  test('two ambulances find their way at the same time', async () => {
    const { a, b } = await twoCalls();
    await Promise.all([a, b].map((desk) => desk.post('/decision', { approve: true, id: desk.now.id })));
    await until('both are on the way', () => a.now.help && b.now.help);
  });

  test('two operators press Accept on one call: one gets it, and the other is told who', async () => {
    const app = await start();
    const desks = [await app.desk('a'), await app.desk('b')];
    const fire = await app.phone('fire');
    await until('both are offered it', () => desks.every((desk) => desk.now.id === fire.now.id));
    const answers = await Promise.all(desks.map((desk) => desk.accept()));
    assert.equal(answers.filter(({ taken }) => taken).length, 1);
    const lost = answers.findIndex(({ taken }) => taken);
    assert.equal(answers[lost].taken, ['Desk b', 'Desk a'][lost]);
    await until('the winner is on the call', () => desks[1 - lost].now.status === 'active');
    await until('the other desk is free', () => desks[lost].now.status === 'idle');
    assert.deepEqual(desks[lost].now.moved, { id: fire.now.id, by: answers[lost].taken });
    await until('one opening is said', () => desks[1 - lost].said.some((line) => line.last));
    assert.equal(desks[lost].said.length, 0);
  });

  test('a late Accept never answers the caller who came next', async () => {
    const app = await start();
    const [a, b] = [await app.desk('a'), await app.desk('b')];
    const fire = await app.phone('fire');
    const danger = await app.phone('violence');
    const { id } = fire.now;
    await until('a is offered the fire', () => a.now.id === id);
    await a.post('/accept', { id });
    await until('b is offered the next one', () => b.now.id === danger.now.id);
    assert.equal((await b.post('/accept', { id })).taken, 'Desk a');
    assert.equal(b.now.status, 'ringing');
    assert.equal((await b.post('/pick', { id })).taken, 'Desk a');
    assert.equal(b.now.id, danger.now.id);
  });

  test('the desk shows who else is on duty and what they are on', async () => {
    const { a, b } = await twoCalls();
    await until('a sees b', () => a.now.team.length === 1 && a.now.team[0].type);
    assert.deepEqual(a.now.team, [{ name: 'Desk b', type: 'violence' }]);
    b.close();
    await until('b has left', () => a.now.team.length === 0);
  });

  test(
    'an operator who disappears gives the call back, first in the line, and the next one hears all of it',
    {
      timeout: 60000,
    },
    async () => {
      const app = await start();
      const [a, b] = [await app.desk('a'), await app.desk('b')];
      const fire = await app.phone('fire');
      await until('a is offered it', () => a.now.id === fire.now.id);
      await a.accept();
      await fire.post('/tap', FLOOR_3);
      a.close();
      await until('b is offered it', () => b.now.id === fire.now.id && b.now.status === 'ringing');
      assert.equal(b.now.incoming[0].dropped, true);
      assert.equal(fire.now.status, 'ringing', 'the caller is not told that someone is with them');
      await b.accept();
      await until('b hears the floor', () => b.said.some(({ facts }) => facts.floor === '3') || has(b, 'تیسری'));
      await a.reopen();
      await until('a is told who has it', () => a.now.moved?.by === 'Desk b');
      assert.equal(a.now.status, 'idle');
      assert.ok((await a.post('/ask', { text: 'kitne log hain?' })).error, 'a is not on that call any more');
    },
  );

  test('a dropped call goes before calls nobody has answered yet', async () => {
    const { app, a, b, fire, danger } = await twoCalls();
    await app.phone('accident', {});
    a.close();
    await until('it is back in the line', () => b.now.waiting.some(({ id }) => id === fire.now.id));
    assert.equal(b.now.waiting[0].id, fire.now.id);
    assert.equal(b.now.id, danger.now.id, 'b stays on their own call');
  });

  test('help that was approved stays approved when the call changes hands', async () => {
    const app = await start();
    const [a, b] = [await app.desk('a'), await app.desk('b')];
    const fire = await app.phone('fire');
    await until('a is offered it', () => a.now.id === fire.now.id);
    await a.accept();
    await a.post('/decision', { approve: true, id: fire.now.id });
    a.close();
    await until('b can take it', () => b.now.id === fire.now.id && b.now.status === 'ringing');
    assert.equal(fire.now.status, 'approved');
    assert.ok((await b.post('/ask', { text: 'kitne log hain?' })).error, 'nobody asks before taking it');
    await b.accept();
    await until('b has it, approved', () => b.now.status === 'approved');
    await b.post('/resolve', { id: fire.now.id });
    await until('b closed it', () => b.now.status === 'idle');
  });

  test('an operator who is back in time keeps the call', async () => {
    const app = await start({ DESK_GONE_MS: 1500 });
    const [a, b] = [await app.desk('a'), await app.desk('b')];
    const fire = await app.phone('fire');
    await until('a is offered it', () => a.now.id === fire.now.id);
    await a.accept();
    a.close();
    await sleep(300);
    await a.reopen();
    await sleep(2500);
    assert.equal(a.now.status, 'active');
    assert.equal(b.now.status, 'idle');
  });

  test('with nobody else on duty the call waits for its operator', async () => {
    const app = await start();
    const a = await app.desk('a');
    const fire = await app.phone('fire');
    await until('a is offered it', () => a.now.id === fire.now.id);
    await a.accept();
    a.close();
    await sleep(1500);
    assert.equal(fire.now.status, 'active');
    await a.reopen();
    await a.post('/ask', { text: 'kitne log hain?' });
    await until('the call goes on', () => fire.now.pending === 'people_count');
  });

  test('a laptop that froze with its connection open is noticed', async () => {
    const app = await start({ DESK_SILENT_MS: 700 });
    const [a, b] = [await app.desk('a'), await app.desk('b')];
    const fire = await app.phone('fire');
    await until('a is offered it', () => a.now.id === fire.now.id);
    await a.accept();
    await a.post('/beat'); // and then never again
    await until('b is offered it', () => b.now.id === fire.now.id && b.now.status === 'ringing');
  });

  test('a caller is told that operators are busy only when they are', async () => {
    const { app, b } = await twoCalls();
    const third = await app.phone('violence');
    await until('they wait', () => third.now.screen.includes('دوسری کال'));
    await b.post('/reset', { id: b.now.id });
    await until('b is offered them', () => b.now.id === third.now.id);
    await until('they are being called', () => !third.now.screen.includes('دوسری کال'));
  });

  test('operators with accounts have a desk each, and two pages of one operator share it', async () => {
    const app = await start(keys);
    const [ali, sana] = [await app.operator('ali@example.com'), await app.operator('sana@example.com')];
    const fire = await app.phone('fire');
    await until('both are offered it', () => ali.now.id && sana.now.id);
    await ali.accept();
    await until('sana is free', () => sana.now.status === 'idle');
    assert.equal(sana.now.moved.by, 'ali@example.com');
    const second = await app.operator('ali@example.com');
    assert.equal(second.now.id, fire.now.id);
    assert.equal(second.now.status, 'active');
    const forged = await fetch(`${app.address}/accept`, { method: 'POST', body: '{}', headers: { cookie: 'desk=x' } });
    assert.equal(forged.status, 401, 'a desk name is no sign-in');
  });

  test('the name of a second desk survives the PIN page, and opens nothing by itself', async () => {
    const app = await start({ DEMO_PIN: '0000' });
    const get = (path, cookie = '') => fetch(app.address + path, { redirect: 'manual', headers: { cookie } });
    const named = await get('/operator.html?desk=2');
    assert.match(named.headers.get('set-cookie') ?? '', /^desk=2;/);
    const door = await get(named.headers.get('location'), 'desk=2');
    assert.equal(door.headers.get('location'), '/launch.html?next=%2Foperator.html');
    assert.equal((await get('/events', 'desk=2')).status, 401);
  });

  test('the caller’s phone never learns who the operators are', async () => {
    const { fire } = await twoCalls();
    const seen = JSON.stringify(fire.now);
    assert.ok(!seen.includes('Desk ') && !('team' in fire.now) && !('incoming' in fire.now) && !('moved' in fire.now));
  });

  test('a Retell call answers the desk that asked for it, and only one desk has it at a time', async () => {
    const app = await start();
    const [a, b] = [await app.desk('a'), await app.desk('b')];
    const fire = await app.phone('fire');
    const danger = await app.phone('violence');
    await until('the fire is offered', () => b.now.id === fire.now.id);
    await b.post('/pick', { id: danger.now.id });
    assert.deepEqual(await b.post('/retell', { id: danger.now.id }), {});
    assert.equal((await a.post('/retell', { id: fire.now.id })).busy, true);
    const line = new WebSocket(`ws://localhost:${app.port}/llm-websocket/test-secret/call`);
    const heard = [];
    line.on('message', (raw) => heard.push(JSON.parse(raw)));
    await until('b is on the danger call', () => b.now.status === 'active' && b.now.id === danger.now.id);
    assert.equal(a.now.status, 'ringing');
    await until('Retell got the opening', () => heard.some(({ content }) => content));
    const lines = heard.length;
    await a.accept(); // the built-in voice, at the same time
    await until('a hears their caller', () => a.said.some((l) => l.last));
    assert.equal(heard.length, lines, 'the Retell line never says what belongs to another desk');
    line.close();
  });

  test('a Retell call that connects after its caller was taken answers nobody else', async () => {
    const app = await start();
    const [a, b] = [await app.desk('a'), await app.desk('b')];
    const fire = await app.phone('fire');
    const danger = await app.phone('violence');
    await until('the fire is offered', () => a.now.id === fire.now.id && b.now.id === fire.now.id);
    await b.post('/retell', { id: fire.now.id });
    await a.accept();
    await until('b is offered the next', () => b.now.id === danger.now.id);
    const line = new WebSocket(`ws://localhost:${app.port}/llm-websocket/test-secret/call`);
    await once(line, 'open');
    await sleep(400);
    assert.equal(b.now.status, 'ringing');
    line.close();
  });
});
