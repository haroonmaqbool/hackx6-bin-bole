// The pages' own scripts, with a made-up page and network: what a person sees when something does not arrive.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../public/${path}`, import.meta.url), 'utf8');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const answer = (status, body = {}) => new Response(JSON.stringify(body), { status });

// Stands for anything on the page that these tests do not look at.
const anything = () =>
  new Proxy(function () {}, {
    get: (_, key) =>
      key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? [][Symbol.iterator] : anything(),
    set: () => true,
    apply: () => anything(),
    construct: () => anything(),
  });
const classes = () => {
  const names = new Set();
  return {
    add: (name) => names.add(name),
    remove: (name) => names.delete(name),
    contains: (name) => names.has(name),
    toggle: (name, on) => (on ? names.add(name) : names.delete(name)),
  };
};
function element() {
  const own = {
    textContent: '',
    hidden: false,
    value: '',
    checked: true,
    dataset: {},
    style: {},
    classList: classes(),
    children: [],
    append: (child) => own.children.push(child),
    replaceChildren: () => (own.children = []),
  };
  return new Proxy(own, { get: (it, key) => (key in it ? it[key] : key === 'then' ? undefined : anything()) });
}

// A page that never stops trying must not keep the tests from ending.
const later = (act, ms) => setTimeout(act, ms).unref();
// scripts: the files, then code of the test's own. Returns what the page shows and the live updates' connections.
function load(scripts, fetch, extra = '') {
  const elements = new Map();
  const $ = (id) => (elements.has(id) || elements.set(id, element()), elements.get(id));
  const body = element();
  const streams = [];
  class EventSource {
    readyState = 1;
    on = {};
    constructor() {
      streams.push(this);
    }
    addEventListener(name, act) {
      this.on[name] = (data) => act({ data: JSON.stringify(data) });
    }
    close() {
      this.closed = true;
    }
  }
  const document = { body, hidden: false, getElementById: $, createElement: element, addEventListener() {} };
  const own = {
    document,
    fetch,
    EventSource,
    AbortSignal,
    Response,
    URL,
    URLSearchParams,
    setTimeout: later,
    clearTimeout,
  };
  const page = {
    ...own,
    console,
    performance,
    navigator: {},
    setInterval() {},
    clearInterval() {},
    happens: {}, // what the page listens to, by name
    addEventListener(name, act) {
      page.happens[name] = act;
    },
  };
  const missing = {
    has: (it, key) => key in it || !(key in globalThis),
    get: (it, key) => (key in it ? it[key] : key === Symbol.unscopables ? undefined : anything()),
  };
  const source = `with (page) { (() => { ${scripts.map(read).join('\n;\n')}\n;${extra} })() }`;
  vm.runInThisContext(`(function (page) { ${source} })`)(new Proxy(page, missing));
  return { $, body, streams, page };
}

const SHARED = ['shared/shared.js'];
test('what the server could not take is sent again, and nonsense is not', async () => {
  for (const [status, times] of [
    [503, 2],
    [401, 2],
    [404, 2],
    [400, 1],
  ]) {
    let asked = 0;
    const { body } = load(SHARED, async () => answer(asked++ ? 200 : status), "deliver('/start');");
    await sleep(50);
    assert.equal(body.classList.contains('offline'), times > 1, `${status}`);
    await sleep(1700);
    assert.equal(asked, times, `${status}`);
  }
});

test('a call the caller no longer wants is not sent again', async () => {
  let asked = 0;
  const extra = "deliver('/start'); setTimeout(forgetUnsent, 100);";
  load(SHARED, async () => (asked++, answer(503)), extra);
  await sleep(1800);
  assert.equal(asked, 1);
});

test('live updates that were refused are asked for again', async () => {
  const { streams } = load(SHARED, async () => answer(200), "connect({}, 'user');");
  streams[0].readyState = 2;
  streams[0].onerror();
  await sleep(3200);
  assert.equal(streams.length, 2);
});

const PHONE = ['shared/shared.js', 'user/user.js'];
const CONFIG = { emergencies: ['fire', 'medical', 'accident', 'violence'], questions: {} };
test('the four signs come even when the first request fails, and an expired pass is named', async () => {
  for (const first of [
    () => Promise.reject(new TypeError('no signal')),
    async () => answer(500),
    async () => answer(401),
  ]) {
    let asked = 0;
    const { $, body } = load(PHONE, async () => (asked++ ? answer(200, CONFIG) : first()));
    await sleep(50);
    assert.equal($('signs').children.length, 0);
    assert.ok(body.classList.contains('offline'));
    await sleep(1700);
    assert.equal($('signs').children.length, 4);
  }
  const { $ } = load(PHONE, async () => answer(401));
  await sleep(50);
  assert.equal($('offlineText').textContent, 'کوڈ دوبارہ سکین کریں');
});

const inCall = {
  status: 'approved',
  server: 'a',
  facts: { emergency_type: 'fire' },
  answers: [],
  log: [],
  screenIcons: [],
};
test('a call lost with the server is never told as a normal end', async () => {
  for (const [server, title] of [
    ['a', 'کال ختم ہو گئی ہے'],
    ['b', 'کال کٹ گئی ہے'],
  ]) {
    const { $, streams } = load(PHONE, async () => answer(200, CONFIG));
    await sleep(50);
    streams[0].on.state(inCall);
    streams[0].on.state({ status: 'idle', server, facts: {}, log: [] });
    assert.equal($('endedTitle').textContent, title);
  }
});

const DESK = ['shared/shared.js', 'operator/operator-audio.js', 'operator/operator.js'];
const press = async (id, fetch) => {
  const desk = load(DESK, async (path, init) =>
    path === '/config' ? answer(200, { modes: [], voices: [] }) : fetch(path, init),
  );
  await sleep(20);
  desk.$(id).onclick({ detail: 1 });
  await sleep(1700);
  return desk.$('hint');
};
test('the desk says what did not arrive, and never that a call was rejected when it was not', async () => {
  for (const down of [async () => answer(502), async () => Promise.reject(new TypeError('no signal'))]) {
    for (const [id, words] of [
      ['approve', 'HELP IS NOT APPROVED'],
      ['reject', 'NOT REJECTED'],
      ['endCall', 'STILL OPEN'],
      ['accept', 'NOT ACCEPTED'],
    ]) {
      const hint = await press(id, down);
      assert.ok(hint.textContent.includes(words), `${id}: ${hint.textContent}`);
      assert.ok(hint.classList.contains('failed'));
    }
  }
});

test('one lost request is sent again without a word, and a rejection is told once it is true', async () => {
  let asked = 0;
  const hint = await press('reject', async () => (asked++ ? answer(200) : answer(502)));
  assert.equal(asked, 2);
  assert.equal(hint.textContent, 'Call rejected and ended');
  assert.ok(!hint.classList.contains('failed'));
});

// The desk as the server shows it: a call with this id and status, and whatever else a test needs.
const shown = (id, status, more = {}) => ({
  ...{ id, status, server: 'a', facts: { emergency_type: 'fire' }, log: [], asks: [], answers: [], changed: {} },
  ...{ waiting: [], incoming: [], team: [], screen: '', ...more },
});
const openDesk = async (fetch = async () => answer(200)) => {
  const desk = load(DESK, async (path, init) =>
    path === '/config' ? answer(200, { modes: [], voices: [] }) : fetch(path, init),
  );
  await sleep(20);
  return { ...desk, show: (call) => desk.streams[0].on.state(call) };
};

test('an operator whose call went to someone else is told who has it', async () => {
  const { $, show } = await openDesk();
  show(shown('one', 'ringing'));
  show(shown('two', 'ringing', { moved: { id: 'one', by: 'sana@example.com' } }));
  assert.equal($('hint').textContent, 'sana@example.com has taken that call.');
  $('hint').textContent = '';
  show(shown('two', 'ringing', { moved: { id: 'one', by: 'sana@example.com' } }));
  assert.equal($('hint').textContent, '', 'told once');
});

test('an operator who was a moment too late is told so', async () => {
  const { $, show } = await openDesk(async (path) => answer(200, path === '/accept' ? { taken: 'Desk 2' } : {}));
  show(shown('one', 'ringing'));
  $('accept').onclick({ detail: 1 });
  await sleep(100);
  assert.equal($('hint').textContent, 'Desk 2 has taken that call.');
});

test('an operator who comes back to a call that went back in the line is told to take it again', async () => {
  const { $, show } = await openDesk();
  show(shown('one', 'active'));
  show(shown('one', 'ringing'));
  assert.match($('hint').textContent, /You were disconnected.*Press Accept/);
});

test('a desk that is left hangs up its live updates at once, and gets them again when the browser brings it back', async () => {
  const { page, streams } = await openDesk();
  page.happens.pagehide();
  assert.ok(streams[0].closed, 'a browser keeps the page frozen, with its connection open');
  page.happens.pageshow({ persisted: true });
  assert.equal(streams.length, 2);
  page.happens.pageshow({ persisted: false });
  assert.equal(streams.length, 2, 'not on a normal load');
});
