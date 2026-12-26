// Two things at the same moment, a phone with a bad signal, and requests that make no sense.
// Each case has a server of its own, with made-up services (fake-services.js).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import * as agent from '../agent/index.js';
import { roadRoute, withoutTurningBack } from '../road-route.js';
import { callWith, fire } from './helpers.js';

const HOME = { lat: 31.47, lng: 74.41 };

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function withServer(use, env = {}) {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  const clips = mkdtempSync(join(tmpdir(), 'bin-bole-test-'));
  const { PATH, SystemRoot } = process.env;
  const run = () =>
    spawn(process.execPath, ['--import', new URL('fake-services.js', import.meta.url).href, 'server.js'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: {
        ...{ PATH, SystemRoot, PORT: port, VOICE: 'azure', VOICE_CACHE: clips },
        ...{ AZURE_SPEECH_KEY: 'none', AZURE_SPEECH_REGION: 'test.invalid' },
        ...env,
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  let server;
  let stopped;
  const begin = async () => {
    server = run();
    stopped = once(server, 'exit');
    await Promise.race([once(server.stdout, 'data'), stopped.then(() => assert.fail('the server did not start'))]);
    server.stdout.resume();
  };
  const end = () => (server.kill(), stopped);
  try {
    await begin();
    await use(`http://localhost:${port}`, async () => (await end(), begin()));
  } finally {
    await end();
    rmSync(clips, { recursive: true, force: true });
  }
}

const sendTo =
  (address, headers = {}) =>
  (path, body = {}) =>
    fetch(address + path, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });

// Everything a page is sent, in order.
async function open(address, query = '', headers = {}) {
  const stop = new AbortController();
  const { body } = await fetch(`${address}/events${query}`, { signal: stop.signal, headers });
  const events = [];
  const reading = (async () => {
    let text = '';
    for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
      const parts = (text + chunk).split('\n\n');
      text = parts.pop();
      for (const part of parts) {
        const [, name, data] = part.match(/^event: (\w+)\ndata: (.*)$/s);
        events.push({ name, data: JSON.parse(data) });
      }
    }
  })().catch(() => {});
  while (!events.length) await sleep(5);
  return { events, close: () => (stop.abort(), reading) };
}
async function stateOf(address) {
  const page = await open(address);
  await page.close();
  return page.events[0].data;
}

// A call that was picked up: the caller's phone, the desk, and the call as the desk sees it.
async function pickedUp(address, start) {
  const { phone } = await (await fetch(`${address}/config`)).json();
  const caller = sendTo(address, { 'x-phone': phone });
  const desk = sendTo(address);
  await caller('/start', { emergency_type: 'fire', ...HOME, ...start });
  await desk('/accept');
  return { caller, desk, state: () => stateOf(address) };
}

const together = { concurrency: 4 };
describe('at the same moment', together, () => {
  test('an answer counts only for the question that was on the screen', () =>
    withServer(async (address) => {
      const { caller, desk, state } = await pickedUp(address);
      await desk('/ask', { text: 'kya dhuan bhar raha hai?' });
      const [question] = (await state()).message.lines;
      await desk('/ask', { text: 'kya wahan cylinder para hai?' });
      await caller('/reply', { value: 'yes', question });
      const { answers, message } = await state();
      assert.deepEqual(answers, []);
      assert.equal(message.read, false);
      await caller('/reply', { value: 'yes', question: message.lines.at(-1) });
      assert.equal((await state()).answers.length, 1);
    }));

  test('the newest news is heard last, however slow the voice was with the old', () =>
    withServer(
      async (address) => {
        const { caller } = await pickedUp(address);
        const desk = await open(address);
        const old = caller('/tap', { slot: 'breathing', value: 'no' });
        await sleep(100);
        await Promise.all([old, caller('/tap', { slot: 'breathing', value: 'yes' })]);
        await sleep(50);
        await desk.close();
        const heard = desk.events.filter(({ name }) => name === 'say').map(({ data }) => data.text);
        assert.ok(heard.some((text) => text.includes(agent.FACT.breathing.no)));
        assert.ok(heard.at(-1).includes(agent.FACT.breathing.yes), heard.at(-1));
      },
      { SLOW_VOICE: agent.FACT.breathing.no },
    ));

  test('two urgent lines are both heard', () =>
    withServer(
      async (address) => {
        const { caller } = await pickedUp(address);
        const desk = await open(address);
        const first = caller('/tap', { slot: 'breathing', value: 'no' });
        await sleep(100);
        await Promise.all([first, caller('/tap', { slot: 'conscious', value: 'no' })]);
        await sleep(50);
        await desk.close();
        const heard = desk.events.filter(({ name }) => name === 'say').map(({ data }) => data);
        assert.equal(heard.length, 2);
        assert.ok(heard[0].text.includes(agent.FACT.breathing.no) && heard[1].text.includes(agent.FACT.conscious.no));
        assert.ok(heard[0].text.startsWith(agent.URGENT) && !heard[1].text.includes(agent.URGENT)); // "listen now" once
      },
      { SLOW_VOICE: agent.FACT.breathing.no, GREETING_MS: '0' },
    ));

  test('of a line that is no longer all true, the rest is said again, once', () =>
    withServer(async (address) => {
      const { phone } = await (await fetch(`${address}/config`)).json();
      const caller = sendTo(address, { 'x-phone': phone });
      const desk = sendTo(address);
      await caller('/start', { emergency_type: 'accident', ...HOME });
      await caller('/tap', { slot: 'accident_kind', value: 'road' });
      await caller('/tap', { slot: 'conscious', value: 'no' });
      const page = await open(address);
      await desk('/accept');
      const lines = () => page.events.filter(({ name }) => name === 'say').map(({ data }) => data);
      for (let i = 0; i < 100 && lines().length < 3; i++) await sleep(10); // the greeting, what happened, the place
      assert.equal(lines().length, 3);
      const { id, facts, first } = lines()[1];
      assert.deepEqual(facts, { emergency_type: 'accident', conscious: 'no', accident_kind: 'road' });
      assert.ok(first && lines()[0].first && !lines()[2].first);
      await caller('/tap', { slot: 'conscious', value: 'yes' });
      await sleep(50);
      const before = lines().length;
      await Promise.all([desk('/outdated', { id }), desk('/outdated', { id })]); // two desks may be open
      await sleep(50);
      await page.close();
      const again = lines().slice(before);
      assert.equal(again.length, 1);
      assert.equal(again[0].text, `${agent.FACT.emergency_type.accident} ${agent.FACT.accident_kind.road}`);
    }));

  test('a decision for a call that ended does not decide the next one', () =>
    withServer(async (address) => {
      const { desk, state } = await pickedUp(address);
      const { id } = await state();
      await sendTo(address)('/start', { emergency_type: 'violence' });
      await desk('/reset', { id });
      await desk('/accept');
      await desk('/decision', { approve: true, id });
      assert.equal((await desk('/decision', {})).status, 400); // and no choice is not a rejection
      assert.equal((await state()).status, 'active');
    }));
});

// A call where the desk plays every line the moment it comes, as operator.js does.
async function onTheDesk(address, start) {
  const call = await pickedUp(address, start);
  const page = await open(address);
  let next = 0;
  const lines = () => page.events.filter(({ name }) => name === 'say').map(({ data }) => data);
  return {
    ...call,
    page,
    // What came since the last time it was asked.
    hears: async (ms = 60) => {
      await sleep(ms);
      const now = lines().slice(next);
      next += now.length;
      for (const { id } of now) await call.desk('/told', { id });
      return now;
    },
  };
}
const SETTLED = 1500; // a little longer than SETTLE_MS in server.js

describe('a wrong tap', together, () => {
  test('one correction, only for what the operator heard; before that the old answer is simply gone', () =>
    withServer(async (address) => {
      const { caller, state, hears, page } = await onTheDesk(address);
      await caller('/tap', { slot: 'injured', value: 'no' });
      await caller('/tap', { slot: 'injured', value: 'yes', fixed: true }); // not heard yet
      const [, plain] = await hears(SETTLED);
      assert.equal(plain.text, agent.FACT.injured.yes);
      assert.deepEqual((await state()).changed, {});

      await caller('/tap', { slot: 'injured', value: 'no', fixed: true });
      assert.equal((await state()).facts.injured, 'no'); // the screen does not wait
      const heard = await hears(2 * SETTLED);
      assert.equal(heard.length, 1);
      assert.equal(heard[0].text, agent.changeLine(callWith({ injured: 'no' }), 'injured', 'yes'));
      assert.deepEqual([heard[0].corrects, heard[0].reply, heard[0].facts], [true, true, { injured: 'no' }]);
      const { changed, log } = await state();
      assert.deepEqual(changed, { injured: { was: 'yes', late: false } });
      assert.ok(log.some(({ text }) => text === 'injured: no (was yes)'));
      await page.close();
    }));

  test('back and forth ten times: told once, and not at all when it ends where it began', () =>
    withServer(async (address) => {
      const { caller, state, hears, page } = await onTheDesk(address);
      await caller('/tap', { slot: 'injured', value: 'no' });
      await hears();
      const flip = async (times) => {
        for (let i = 0; i < times; i++) {
          const { injured } = (await state()).facts;
          await caller('/tap', { slot: 'injured', value: injured === 'yes' ? 'no' : 'yes', fixed: true });
        }
      };
      await flip(10);
      assert.deepEqual(await hears(5500), []);
      await flip(9);
      assert.equal((await hears(5500)).length, 1);
      assert.equal((await state()).log.filter(({ text }) => text.startsWith('injured')).length, 2);
      await page.close();
    }));

  test('after approval it is urgent, stays on the desk until the operator has seen it, and reaches the crew card', () =>
    withServer(
      async (address) => {
        const { caller, desk, state, hears, page } = await onTheDesk(address);
        await caller('/tap', { slot: 'trapped', value: 'yes' });
        await hears();
        await desk('/decision', { approve: true });
        await caller('/tap', { slot: 'trapped', value: 'no', fixed: true });
        const [{ text, urgent }] = await hears(SETTLED);
        assert.ok(urgent && text.startsWith(`${agent.URGENT} ${agent.AFTER_APPROVAL} ${agent.FACT.trapped.no}`), text);
        assert.deepEqual((await state()).changed.trapped, { was: 'yes', late: true });
        const card = await (await fetch(`${address}/handover`)).json();
        assert.ok(card.warnings[0].startsWith('Changed after help was approved'));
        await desk('/noted', { key: 'trapped' });
        assert.equal((await state()).changed.trapped.noted, true);
        await caller('/tap', { slot: 'trapped', value: 'yes', fixed: true }); // as it was when help was approved
        const [back] = await hears(3000);
        assert.ok(!back.text.includes(agent.AFTER_APPROVAL));
        assert.equal((await state()).changed.trapped.late, false);
        await page.close();
      },
      { GREETING_MS: '0' },
    ));

  test('a line that was never spoken is marked in the log, one whose beginning was heard is not', () =>
    withServer(async (address) => {
      const { caller, desk, state, page } = await onTheDesk(address);
      const line = async (value) => {
        await caller('/tap', { slot: 'people_count', value });
        await sleep(100);
        return page.events.findLast(({ name, data }) => name === 'say' && data.facts?.people_count === value).data.id;
      };
      const logged = async (value) =>
        (await state()).log.findLast(({ text }) =>
          ['', ...agent.NEWS].some((opener) => text === `${opener} ${agent.FACT.people_count[value]}`.trim()),
        );
      const first = await line('2');
      const second = await line('3');
      await desk('/outdated', { id: first });
      assert.equal((await logged('2')).unsaid, true);
      await desk('/told', { id: second }); // begun, then cut off by something urgent
      await line('4');
      await desk('/outdated', { id: second });
      assert.equal((await logged('3')).unsaid, undefined);
      await page.close();
    }));

  test('"unconscious" from someone who said "it is me": told once, with all they heard before, and "me" goes', () =>
    withServer(
      async (address) => {
        const { caller, desk, state, hears, page } = await onTheDesk(address, { emergency_type: 'medical' });
        await caller('/tap', { slot: 'patient', value: 'me' });
        await caller('/tap', { slot: 'conscious', value: 'yes' });
        await hears();
        await desk('/decision', { approve: true });
        await caller('/tap', { slot: 'conscious', value: 'no' }); // the news button: they may have fainted since
        const heard = await hears(SETTLED);
        assert.equal(heard.length, 1);
        const [{ text, urgent, facts }] = heard;
        assert.ok(urgent && text.includes(agent.FACT.conscious.no), text);
        for (const old of [agent.FACT.conscious.yes, agent.FACT.patient.me])
          assert.ok(text.includes(old.replace('۔', '')) && !text.includes(old + ' '), text);
        assert.deepEqual(facts, { conscious: 'no' });
        assert.deepEqual((await state()).facts, { emergency_type: 'medical', conscious: 'no' });

        await caller('/tap', { slot: 'patient', value: 'me' }); // said again: told, and the bad sign stays
        const [again] = await hears(SETTLED);
        assert.ok(again.text.includes(agent.FACT.patient.me), again.text);
        assert.deepEqual((await state()).facts, { emergency_type: 'medical', conscious: 'no' });
        await page.close();
      },
      { GREETING_MS: '0' },
    ));

  test('another emergency: the operator hears it once, with what they heard about the wrong one', () =>
    withServer(async (address) => {
      const { caller, state, hears, page } = await onTheDesk(address, { emergency_type: 'violence' });
      await caller('/tap', { slot: 'weapon', value: 'gun' });
      assert.ok((await hears()).some(({ text }) => text.includes(agent.FACT.weapon.gun)));
      const { id } = await state();
      await caller('/tap', { slot: 'emergency_type', value: 'accident', fixed: true });
      const now = await state();
      assert.deepEqual([now.id, now.facts, now.pending], [id, { emergency_type: 'accident' }, null]);
      assert.equal(now.suggestions[0].slot, 'accident_kind'); // for the operator to ask
      assert.equal(now.silent, true); // it stays dark
      const heard = await hears(SETTLED);
      assert.equal(heard.length, 1);
      assert.ok(heard[0].text.includes(agent.FACT.weapon.gun.replace('۔', '')), heard[0].text);
      await page.close();
    }));

  test('an answer to a question in words: changed for that question only, and told with it', () =>
    withServer(async (address) => {
      const { caller, desk, state, hears, page } = await onTheDesk(address);
      const question = 'kya dhuan bhar raha hai?';
      await desk('/ask', { text: question });
      await caller('/reply', { value: 'yes', question });
      await hears();
      assert.equal((await caller('/reply', { change: 0, value: 'no', question: 'another?' })).status, 400);
      await caller('/reply', { change: 0, value: 'no', question });
      const heard = await hears(SETTLED);
      assert.equal(heard.length, 1);
      assert.ok(heard[0].text.startsWith(agent.CORRECTION) && heard[0].text.includes(question));
      assert.deepEqual(heard[0].facts, { 0: 'نہیں' });
      assert.equal((await state()).answers.length, 1);
      await page.close();
    }));

  test('while they change an answer the open question keeps its time, and the desk sees it', () =>
    withServer(async (address) => {
      const { caller, desk, state } = await pickedUp(address);
      await desk('/ask', { text: 'koi zakhmi hai?' });
      await caller('/here', { changing: true });
      assert.equal((await state()).changing, true);
      await sleep(1300); // the time for one answer is over
      assert.equal((await state()).pending, 'injured');
      await caller('/here', {});
      await sleep(1300);
      assert.equal((await state()).pending, null);
    }));
});

describe('time and place', together, () => {
  test('a question behind a message is not counted as unanswered', () =>
    withServer(async (address) => {
      const { caller, desk, state } = await pickedUp(address);
      await desk('/ask', { text: 'koi zakhmi hai?' });
      await desk('/ask', { text: 'kya dhuan bhar raha hai?' });
      const { lines } = (await state()).message;
      await sleep(1300); // the time for one answer is over
      let now = await state();
      assert.deepEqual([now.missed, now.contact, now.pending], [1, 'here', 'injured']);
      assert.equal(now.message.expired, true);
      // The answer was on its way when the time ran out: it still counts.
      await caller('/reply', { value: 'yes', question: lines.at(-1) });
      now = await state();
      assert.equal(now.answers.length, 1);
    }));

  test('confirming the same spot leaves the ambulance on its way, and a better GPS fix brings it along', () =>
    withServer(async (address) => {
      const { caller, desk, state } = await pickedUp(address, { accuracy: 3000 });
      await desk('/decision', { approve: true });
      await sleep(100);
      const { startedAt } = (await state()).help;
      const better = { lat: 31.49, lng: 74.43 };
      await caller('/location', { ...better, accuracy: 10 });
      await sleep(100);
      const { help } = await state();
      assert.deepEqual(help.route.at(-1), better);
      assert.ok(help.startedAt > startedAt);
      await caller('/location', { ...better, confirmed: true });
      await sleep(100);
      assert.equal((await state()).help.startedAt, help.startedAt);
    }));

  test('requests that make no sense are refused, and change nothing', () =>
    withServer(async (address) => {
      const { caller, state } = await pickedUp(address);
      const before = await state();
      for (const path of ['/start', '/tap', '/location', '/decision', '/reply', '/ask', '/login'])
        for (const body of ['null', '[]', '7', '{'])
          assert.equal((await caller(path, body)).status, 400, `${path} ${body}`);
      assert.equal((await caller('/tap', { slot: 'weapon', value: 'gun' })).status, 400); // in a fire
      assert.equal((await caller('/ask', { text: 'a'.repeat(50000) })).status, 400);
      const { facts, log, status } = await state();
      assert.deepEqual([facts, log.length, status], [before.facts, before.log.length, 'active']);
    }));

  test('a photo without a flag is refused', () =>
    withServer(async (address) => {
      const { state } = await pickedUp(address);
      const phone = (await (await fetch(`${address}/config`)).json()).phone;
      await sendTo(address, { 'x-phone': phone })('/start', { emergency_type: 'accident' });
      const body = Buffer.from('ffd8ff00', 'hex');
      const send = (flag) => fetch(`${address}/photo${flag}`, { method: 'POST', headers: { 'x-phone': phone }, body });
      assert.equal((await send('?x=&y=')).status, 400);
      assert.equal((await send('?x=0&y=0')).status, 200); // a corner is a place
      assert.equal((await state()).photo, null); // it is the other caller's
    }));
});

// Here 30 seconds without a touch pass in 1.5, and the 20 for an answer in 1 (fake-services.js).
describe('staying with them until help is there', together, () => {
  test('the phone asks if they are with us; a touch answers it, and silence is told as urgent, once', () =>
    withServer(async (address) => {
      const { caller, desk, state, hears, page } = await onTheDesk(address);
      await caller('/tap', { slot: 'trapped', value: 'yes' }); // they cannot get out of the fire
      await desk('/decision', { approve: true });
      assert.equal((await state()).stillThere, null);
      await hears(1900);
      let now = await state();
      assert.ok(agent.isPicture(now.stillThere.picture));
      assert.match(now.screen, /ساتھ ہیں/);
      await caller('/alive');
      now = await state();
      assert.deepEqual([now.stillThere, now.missed, now.contact], [null, 0, 'here']);
      assert.match(now.screen, /منظور ہو گئی/);
      assert.deepEqual(await hears(), []); // "I am here" is no news for the operator
      // Now nobody touches the phone: it asks, asks once more, and then the operator hears it.
      await sleep(1500 + 1000 + 1000 + 400);
      now = await state();
      assert.equal(now.contact, 'quiet');
      assert.ok(now.stillThere); // still on their phone, for when they are back
      assert.ok(now.log.some(({ text }) => text === 'phone: not answering, not touched'));
      const heard = await hears();
      assert.equal(heard.length, 1);
      assert.ok(heard[0].urgent);
      assert.ok(heard[0].text.startsWith(agent.URGENT) && heard[0].text.includes(agent.LINES.stillQuiet));
      assert.deepEqual(await hears(1300), []); // said once, however long the silence lasts
      await caller('/alive');
      const back = await hears(200);
      assert.equal(back.length, 1);
      assert.ok(back[0].text.includes(agent.LINES.touching));
      assert.equal((await state()).stillThere, null);
      await page.close();
    }));

  test('someone getting out of a fire is not asked, and their silence is not an alarm', () =>
    withServer(async (address) => {
      const { desk, state, hears, page } = await onTheDesk(address);
      await desk('/decision', { approve: true });
      await hears(200);
      await sleep(1500 + 1000 + 1000 + 400);
      const now = await state();
      assert.deepEqual([now.stillThere, now.stays, now.missed, now.contact], [null, false, 0, 'here']);
      assert.deepEqual(await hears(), []);
      await page.close();
    }));

  test('the operator asks something meanwhile: the question takes its place, and both silences count', () =>
    withServer(async (address) => {
      const { caller, desk, state } = await pickedUp(address);
      await caller('/tap', { slot: 'trapped', value: 'yes' });
      await desk('/decision', { approve: true });
      await sleep(1700);
      assert.ok((await state()).stillThere);
      await desk('/ask', { text: 'koi zakhmi hai?' });
      let now = await state();
      assert.deepEqual([now.pending, now.stillThere], ['injured', null]);
      await sleep(1300); // the time for that answer is over
      now = await state();
      assert.deepEqual([now.pending, now.missed, now.contact], [null, 1, 'here']);
      await sleep(1500 + 1000 + 400); // asked if they are with us, and no answer to that either
      assert.equal((await state()).contact, 'quiet');
    }));

  test('when the call ends, nothing more is asked', () =>
    withServer(async (address) => {
      const { caller, desk, state } = await pickedUp(address);
      await caller('/tap', { slot: 'trapped', value: 'yes' });
      await desk('/decision', { approve: true });
      await desk('/resolve');
      await sleep(1900);
      const now = await state();
      assert.deepEqual([now.status, now.stillThere ?? null], ['idle', null]);
    }));
});

describe('a lost connection', together, () => {
  const says = (page) => page.events.filter(({ name }) => name === 'say').map(({ data }) => data);

  test('a desk that was cut off hears the urgent line it missed, once', () =>
    withServer(
      async (address) => {
        const { caller, desk } = await pickedUp(address);
        await caller('/tap', { slot: 'breathing', value: 'no' }); // no desk is connected
        const back = await open(address);
        await sleep(100);
        const [line, ...more] = says(back);
        assert.ok(line.urgent && line.text.includes(agent.FACT.breathing.no));
        assert.deepEqual(more, []);
        await back.close();
        await desk('/told', { id: line.id });
        const again = await open(address);
        await sleep(100);
        assert.deepEqual(says(again), []);
        await again.close();
      },
      { GREETING_MS: '0' },
    ));

  test('an urgent line that is no longer true is not said to a desk that comes back', () =>
    withServer(
      async (address) => {
        const { caller } = await pickedUp(address);
        await caller('/tap', { slot: 'breathing', value: 'no' });
        await caller('/tap', { slot: 'breathing', value: 'yes', fixed: true });
        const back = await open(address);
        await sleep(100);
        assert.ok(!says(back).some(({ facts }) => facts.breathing === 'no'));
        await back.close();
      },
      { GREETING_MS: '0' },
    ));

  test('Accept answers only the caller it was pressed for', () =>
    withServer(async (address) => {
      const first = await pickedUp(address);
      const { id } = await first.state();
      const { phone } = await (await fetch(`${address}/config`)).json();
      await sendTo(address, { 'x-phone': phone })('/start', { emergency_type: 'fire' });
      await first.desk('/reset', { id });
      await first.desk('/accept', { id });
      const next = await first.state();
      assert.equal(next.status, 'ringing');
      await first.desk('/accept', { id: next.id });
      assert.equal((await first.state()).status, 'active');
    }));

  test('a phone that vanishes right after it called is noticed', () =>
    withServer(async (address) => {
      const { state } = await pickedUp(address);
      assert.equal((await state()).contact, 'here');
      await sleep(16000);
      assert.equal((await state()).contact, 'lost');
    }));

  test('a server that started again says so, and one that ended a call does not', () =>
    withServer(async (address, restart) => {
      const { desk, state } = await pickedUp(address);
      const before = await state();
      await desk('/reset', { id: before.id });
      assert.equal((await state()).server, before.server);
      await restart();
      const after = await state();
      assert.equal(after.status, 'idle');
      assert.notEqual(after.server, before.server);
    }));
});

test('a tick counts only for the instructions that were on the screen', () => {
  const state = callWith({ ...fire });
  agent.passOn(state, 'one');
  agent.passOn(state, 'two');
  assert.deepEqual(agent.readMessage(state, ['one']), []);
  assert.deepEqual([state.message.lines, state.message.read], [['two'], false]);
  assert.deepEqual(agent.readMessage(state, ['two']), [agent.LINES.messageRead]);
});

test('drowning is not called a road accident', () =>
  assert.equal(
    agent.handover(callWith({ emergency_type: 'accident', accident_kind: 'drowning' }), 0).title,
    'Accident',
  ));

test('a route that ends far from the caller is no route', async (t) => {
  // One fake fetch at a time: a second one on top of the first leaves the first in place after the test.
  const answer = (...ends) => (
    t.mock.restoreAll(),
    t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ routes: [{ distance: 0, geometry: { coordinates: ends } }] }),
    )
  );
  answer([66.5, 25], [66.5, 25]);
  assert.equal(await roadRoute({ lat: 24.01, lng: 66 }, { lat: 24, lng: 66 }), null);
  answer([74.39, 31.48], [74.4103, 31.4702]);
  assert.equal((await roadRoute({ lat: 31.48, lng: 74.39 }, HOME)).length, 2);
});

// The phone's own code, with a signal that comes and goes.
test('what was tapped without a signal arrives when it is back: only the newest, and nothing after the call', async () => {
  let signal = false;
  const arrived = [];
  const page = {
    document: { getElementById: () => null, body: { classList: { add() {}, remove() {} } } },
    setTimeout: (act) => setTimeout(act, 10),
    AbortSignal,
    fetch: async (path, { body }) => {
      if (!signal) throw new TypeError('Failed to fetch');
      arrived.push([path, JSON.parse(body)]);
      return { ok: true };
    },
  };
  vm.createContext(page);
  vm.runInContext(readFileSync(new URL('../public/shared/shared.js', import.meta.url), 'utf8'), page);
  page.deliver('/start', { emergency_type: 'fire' });
  page.deliver('/tap', { value: 'no' }, { key: 'answer breathing' });
  page.deliver('/tap', { value: 'yes' }, { key: 'answer breathing' });
  await sleep(40);
  signal = true;
  await sleep(60);
  assert.deepEqual(arrived.sort(), [
    ['/start', { emergency_type: 'fire' }],
    ['/tap', { value: 'yes' }],
  ]);
  signal = false;
  page.deliver('/tap', { value: 'no' }, { key: 'answer breathing' });
  await sleep(20);
  vm.runInContext('forgetUnsent()', page);
  signal = true;
  await sleep(60);
  assert.equal(arrived.length, 2);
});

describe('a question the AI filed under another emergency', together, () => {
  const plan = { heard: 'are you inside the house right now?', slot: 'safe_place', say: 'none', talk: '', ask: [] };
  test('"are you inside the house?" in a fire reaches the phone as yes or no, without the old facts again', () =>
    withServer(
      async (address) => {
        const { desk, state, hears, page } = await onTheDesk(address);
        await hears(SETTLED); // the greeting, which says the fire and the map
        await desk('/ask', { text: plan.heard });
        const { message } = await state();
        assert.deepEqual([message.lines.at(-1), message.answers], [plan.heard, 'yes_no']);
        const said = (await hears(300)).map(({ text }) => text).join(' ');
        assert.equal(said, agent.LINES.asked);
        await page.close();
      },
      { GEMINI_API_KEY: 'test', FAKE_PLAN: JSON.stringify({ ...plan, facts: ['emergency_type', 'location'] }) },
    ));

  test('"how many are trapped?" gets number buttons, not the yes/no picture question', () =>
    withServer(
      async (address) => {
        const { desk, state, hears, page } = await onTheDesk(address);
        await hears(SETTLED);
        await desk('/ask', { text: 'kitne log phanse hue hain?' });
        const { message, pending } = await state();
        assert.deepEqual(
          [message.lines.at(-1), message.answers, pending],
          ['kitne log phanse hue hain?', 'number', null],
        );
        await page.close();
      },
      {
        GEMINI_API_KEY: 'test',
        FAKE_PLAN: JSON.stringify({
          heard: 'kitne log phanse hue hain?',
          slot: 'trapped',
          say: 'none',
          facts: [],
          talk: '',
          ask: ['trapped'],
        }),
      },
    ));
});

test('the ambulance does not drive away to a U-turn and back', () => {
  const at = (north, east) => ({
    lat: 31.5 + north / 111195,
    lng: 74.3 + east / (111195 * Math.cos((31.5 * Math.PI) / 180)),
  });
  const metresEast = ({ lng }) => (lng - 74.3) * 111195 * Math.cos((31.5 * Math.PI) / 180);
  // North to the road, west to the U-turn, back east on its other side 15 metres away, then south to the person.
  const there = [at(0, 0), at(130, 0), at(130, -400), at(115, -400), at(115, 600), at(-900, 600)];
  const way = withoutTurningBack(there);
  assert.ok(way.every((point) => metresEast(point) > -50), 'it still drives west');
  assert.deepEqual([way[0], way.at(-1)], [there[0], there.at(-1)]);
  const bends = [at(0, 0), at(0, 500), at(-900, 500), at(-900, 900)];
  assert.deepEqual(withoutTurningBack(bends), bends);
});
