// What the operator hears must be true at that moment, and the caller must be able to tell their answers apart.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as agent from '../agent/index.js';
import { buttonsFor } from '../ai/quick.js';
import { callWith, fire } from './helpers.js';

const { LINES, URGENT, FACT } = agent;
const medical = { emergency_type: 'medical' };
const choice = (...options) => ({ answers: 'choice', options: options.map(([icon, label]) => ({ icon, label })) });
const plan = (slot) => ({ slot, facts: [], ask: [slot], talk: '' });

test('with the phone disconnected, nothing is said to be on its screen or being asked', () => {
  const state = callWith({ ...fire });
  state.contact = 'lost';
  assert.ok(agent.composeReply(state, plan('floor')).say.includes(LINES.offline));
  assert.ok(!agent.composeReply(state, plan('floor')).say.includes('پوچھ رہا'));
  agent.passOn(state, 'bahar aayein');
  assert.equal(agent.messageLine(state), LINES.offline);
  assert.equal(agent.composeReply(state, plan('instruction')).say.split(LINES.offline).length, 2); // once
  state.contact = 'here';
  assert.equal(agent.messageLine(state), LINES.onScreen);
});

test('no two answers share a picture or a word, and only library pictures are shown', () => {
  const show = choice(
    ['🔴', 'سرخ'],
    ['⚪', 'سفید'],
    ['⚪', 'سلور'],
    ['door', 'سرخ'],
    ['📅', 'کل'],
    ['car', 'گاڑی'],
    ['🚗', 'ٹیکسی'],
  );
  assert.deepEqual(agent.cleanShow(show, true).options, [
    { icon: '🔴', label: 'سرخ' },
    { icon: '⚪', label: 'سفید' },
    { icon: 'car', label: 'گاڑی' }, // and the emoji of a car is the same picture
  ]);
});

test('an open question never gets yes and no', () => {
  for (const open of ['gaari ka rang kya hai?', 'کس طرف گئے؟', 'kahan dard hai', 'kitni der se?', 'کون ہے وہ؟'])
    assert.equal(buttonsFor(open), null, open);
  for (const closed of ['kya dhuan bhar raha hai?', 'کیا کسی کو چوٹ لگی ہے؟', 'darwaza band hai?', 'کوئی کھڑکی ہے؟'])
    assert.equal(buttonsFor(closed), 'yes_no', closed);
  assert.equal(buttonsFor('kitne log hain?'), 'number');
  for (const either of ['وہ مرد ہے یا عورت؟', 'aag andar hai ya bahar?'])
    assert.equal(buttonsFor(either), null, either);
});

test('the same question asked again keeps its buttons, and the operator hears its answer or that none came', () => {
  const state = callWith({ ...medical });
  agent.passOn(state, 'rang?', choice(['🔴', 'سرخ'], ['⚫', 'کالا']));
  agent.passOn(state, 'rang?', choice(['⚫', 'کالا'], ['🔴', 'سرخ']));
  assert.equal(agent.canReply(state, 0, 'rang?', 'کالا'), false); // a button from another set
  assert.ok(agent.reply(state, 0, { tapped: true })[0].includes('سرخ'));

  agent.passOn(state, 'q؟', { answers: 'yes_no' });
  agent.passOn(state, 'q؟', { answers: 'yes_no' });
  assert.deepEqual(agent.reply(state, null), [LINES.noAnswer]);
});

test('a question that ran out of time is asked once more when the caller is back; "don\'t know" is not', () => {
  const state = callWith({ ...medical }, 'ringing'); // asks medical_kind, then patient
  agent.nextQuestion(state);
  agent.skip(state, true);
  agent.skip(state); // tapped
  assert.equal(state.pending, 'conscious');
  state.contact = 'quiet';
  agent.checkContact(state, 0);
  assert.deepEqual(state.skipped, ['patient']);
});

test('a photo without a marked place never claims that one was shown', () => {
  const state = callWith({ ...medical });
  assert.deepEqual(agent.addPhoto(state, { id: 'a' }).slice(1), [LINES.photoPlain]);
  assert.throws(() => agent.addPhoto(state, { id: 'b', x: 0.5 }));
});

test('the open camera is covered only by what the operator asked', () => {
  const state = callWith({ ...medical }, 'ringing');
  agent.nextQuestion(state);
  assert.ok(!agent.heldBack(state));
  state.aiming = true;
  assert.ok(agent.heldBack(state)); // the set pictures
  agent.askUser(state, 'people_count');
  assert.equal(state.pending, 'people_count'); // not behind the one held back
  assert.ok(!agent.heldBack(state));
  state.message = { lines: ['q؟'], read: false, answers: 'yes_no' };
  assert.ok(!agent.heldBack(state)); // a question in words is always the operator's
});

test('a place the camera marked by itself is told as a guess, a tapped one as theirs', () => {
  const state = callWith({ ...medical });
  const region = { x: 0.2, y: 0.2, w: 0.4, h: 0.4, box: true, side: 1 };
  const spot = { x: 0.4, y: 0.4 };
  assert.deepEqual(agent.addPhoto(state, { id: 'a', ...spot, region }).slice(1), [LINES.photoAuto, LINES.photoGuess]);
  const tapped = agent.addPhoto(state, { id: 'b', ...spot, region: { ...region, manual: true } });
  assert.deepEqual(tapped.slice(1), [LINES.photo]);
});

test('one plea after deadly news, never twice, never once help is approved, and other words the next time', () => {
  const state = callWith({ ...medical, breathing: 'no' });
  const news = `${URGENT} ${FACT.breathing.no}`;
  const first = agent.natural(state, news);
  assert.ok(first.length > news.length);
  state.log.push({ who: 'ai', text: first });
  assert.equal(agent.natural(state, news), news);
  assert.equal(agent.natural(callWith({ ...medical, breathing: 'no' }, 'approved'), news), news);
  assert.equal(agent.natural(callWith({ ...medical, breathing: 'no' }), FACT.breathing.no), FACT.breathing.no);
  const asked = agent.natural(state, LINES.asked);
  state.log.push({ who: 'ai', text: asked });
  assert.notEqual(agent.natural(state, LINES.asked), asked);
});

// The desk's sound, with made-up clips.
function desk() {
  const played = [];
  class Audio {
    constructor(name) {
      this.name = name;
    }
    play() {
      played.push(this.name);
      return Promise.resolve();
    }
    pause() {}
  }
  const page = vm.createContext({ Audio, performance, speechSynthesis: { cancel() {} } });
  const source = readFileSync(new URL('../public/operator/operator-audio.js', import.meta.url), 'utf8');
  vm.runInContext(`${source}; Object.assign(globalThis, { speaker, isEcho });`, page);
  return { speaker: page.speaker, isEcho: page.isEcho, played };
}
const line = (audio, extra) => ({ text: audio, audio, ...extra });

test('urgent news is spoken faster, and ordinary news hurries only when much is waiting', () => {
  const { speaker } = desk();
  const pace = () => speaker.playing.playbackRate;
  speaker.say(line('fact'));
  assert.equal(pace(), 1);
  speaker.say(line('danger', { urgent: true }));
  const urgent = pace();
  assert.ok(urgent > 1.05 && urgent < 1.2); // faster than that blurs
  for (const name of ['b', 'c', 'd', 'e']) speaker.say(line(name));
  assert.equal(pace(), urgent);
  speaker.playing.onended();
  assert.ok(pace() > 1 && pace() < urgent);
  for (let i = 0; i < 4; i++) speaker.playing.onended();
  assert.equal(pace(), 1);
});

test('a noise only pauses the voice; real words end that line and the next is still heard', () => {
  const { speaker, played } = desk();
  speaker.say(line('a'));
  speaker.say(line('b'));
  speaker.hold();
  speaker.release();
  assert.deepEqual(played, ['a', 'a']);
  speaker.hold();
  speaker.interrupted();
  assert.deepEqual(played, ['a', 'a', 'b']);
});

test('what urgent news cut off is heard after it, unless it is no longer true', () => {
  const { speaker, played } = desk();
  speaker.say(line('breathing well', { facts: { breathing: 'yes' } }));
  speaker.stillTrue = ({ facts }) => facts.breathing !== 'yes'; // corrected while it is being said
  speaker.say(line('floor 2', { facts: { floor: '2' } }));
  speaker.say(line('not breathing', { urgent: true, facts: { breathing: 'no' } }));
  speaker.playing.onended();
  assert.deepEqual(played, ['breathing well', 'not breathing', 'floor 2']);
  speaker.hold();
  speaker.interrupted();
  assert.equal(speaker.playing, null);
});

test("the AI's own voice from the speaker is known; a real question is not taken for it", () => {
  const { isEcho } = desk();
  assert.ok(isEcho('یار یہ احسان معذرت آواز صاف نہیں آئی یار', LINES.repeat));
  assert.ok(!isEcho('کیا وہاں کوئی زخمی ہے؟', LINES.repeat));
});

test('urgent news waits for the greeting and for other urgent news, and comes before the rest', () => {
  const { speaker, played } = desk();
  speaker.say(line('greeting', { first: true }));
  speaker.say(line('emergency', { first: true }));
  speaker.say(line('place'));
  speaker.say(line('unconscious', { urgent: true }));
  speaker.say(line('not breathing', { urgent: true }));
  speaker.say(line('bleeding', { urgent: true }));
  while (speaker.playing) speaker.playing.onended();
  assert.deepEqual(played, ['greeting', 'emergency', 'unconscious', 'not breathing', 'bleeding', 'place']);
});

test('what the operator asked is answered before news still waiting', () => {
  const { speaker, played } = desk();
  for (const news of ['floor 2', 'three people', 'trapped']) speaker.say(line(news));
  speaker.say(line('answer', { reply: true }));
  while (speaker.playing) speaker.playing.onended();
  assert.deepEqual(played, ['floor 2', 'answer', 'three people', 'trapped']);
});

test('an answer that was corrected before its turn is never said, and the rest of its line is asked for again', () => {
  const { speaker, played } = desk();
  const facts = { injured: 'yes', floor: '2' };
  const outdated = [];
  speaker.stillTrue = (old) => Object.entries(old.facts ?? {}).every(([slot, value]) => facts[slot] === value);
  speaker.onOutdated = ({ id }) => outdated.push(id);
  speaker.say(line('greeting', { first: true }));
  speaker.say(line('nobody injured', { id: 1, facts: { injured: 'no' } }));
  speaker.say(line('nobody injured, floor 2', { id: 2, facts: { injured: 'no', floor: '2' } }));
  speaker.say(line('someone injured', { id: 3, facts: { injured: 'yes' } }));
  while (speaker.playing) speaker.playing.onended();
  assert.deepEqual(played, ['greeting', 'someone injured']);
  assert.deepEqual(outdated, [1, 2]);
});

test('a correction is heard to its end, also when the operator speaks over it', () => {
  const { speaker, played } = desk();
  speaker.say(line('correction', { reply: true, corrects: true }));
  speaker.say(line('news'));
  speaker.hold();
  speaker.interrupted();
  assert.deepEqual(played, ['correction', 'correction']); // it goes on where it was
  speaker.playing.onended();
  assert.deepEqual(played, ['correction', 'correction', 'news']);
});

test('every fact in a flowing sentence of the opening is known to be in it', () => {
  const state = callWith({ ...medical, medical_kind: 'collapse', conscious: 'no' });
  const [, first] = agent.situationParts(state);
  assert.deepEqual(agent.factsIn(state, first).sort(), ['conscious', 'emergency_type', 'medical_kind']);
});

test('what the person taps during the opening is told by what matters, before the operator is given the turn', () => {
  const { speaker, played } = desk();
  const spoken = [];
  speaker.onLine = (now) => spoken.push(now?.text ?? null);
  speaker.say(line('who is calling', { first: true }));
  speaker.say(line('danger', { first: true }));
  speaker.say(line('location'));
  speaker.say(line('ask me', { last: true }));
  speaker.say(line('injured', { facts: { injured: 'yes' } }));
  speaker.say(line('robbery', { facts: { danger_kind: 'robbery' } }));
  speaker.say(line('bleeding', { urgent: true, facts: { bleeding: 'yes' } }));
  const order = ['who is calling', 'danger', 'bleeding', 'robbery', 'location', 'injured', 'ask me'];
  while (speaker.playing) speaker.playing.onended();
  assert.deepEqual(spoken, [...order, null]);
  assert.ok(played.length >= order.length);
});
