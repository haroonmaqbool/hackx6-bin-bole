// What the phone measures about the caller: silence, a lost page, an alarm, slow answers.
// All of it is told as a measurement, and none of it by the AI.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ANSWER_WAIT_MS,
  LINES,
  UPDATE,
  URGENT,
  answerWait,
  checkContact,
  heardAlarm,
  isPicture,
  missed,
  passOn,
  messageLine,
  reply,
  screenLine,
  seen,
  setScanning,
  situation,
  stayOn,
  stayScreen,
  tap,
  touched,
} from '../agent/index.js';
import { callWith, fire } from './helpers.js';

const medical = { emergency_type: 'medical' };

test('two questions in a row without an answer or a touch: the operator is told at once', () => {
  const s = callWith(medical);
  missed(s);
  assert.deepEqual(checkContact(s, 0).say, []); // one slow answer is nothing
  missed(s);
  assert.deepEqual(checkContact(s, 0), { say: [URGENT, LINES.quiet], urgent: true });
  assert.deepEqual(checkContact(s, 0).say, []); // said once
  touched(s);
  assert.deepEqual(checkContact(s, 0).say, [UPDATE, LINES.touching]);
});

test('a phone that goes away is reported, but not for a short gap in the signal', () => {
  const s = callWith(medical);
  s.goneAt = 1000;
  assert.deepEqual(checkContact(s, 5000).say, []);
  assert.deepEqual(checkContact(s, 20000).say, [URGENT, LINES.phoneLost]);
  s.goneAt = null;
  assert.deepEqual(checkContact(s, 21000).say, [UPDATE, LINES.phoneBack]);
});

test('a phone that stops checking in is lost, even when its connection never closed', () => {
  const s = callWith(medical);
  assert.deepEqual(checkContact(s, 90000).say, []); // an older page never checks in: nothing to conclude
  seen(s, 1000);
  assert.deepEqual(checkContact(s, 9000).say, []);
  assert.deepEqual(checkContact(s, 20000).say, [URGENT, LINES.phoneLost]);
  seen(s, 21000);
  assert.deepEqual(checkContact(s, 21000).say, [UPDATE, LINES.phoneBack]);
  seen(s, 30000, true); // behind another app the browser slows the page down: that is not a lost phone
  assert.deepEqual(checkContact(s, 80000).say, []);
  assert.deepEqual(checkContact(s, 130000).say, [URGENT, LINES.phoneLost]);
});

test('silence before the operator picks up is told in the opening', () => {
  const s = callWith(medical, 'ringing');
  missed(s);
  missed(s);
  assert.deepEqual(checkContact(s, 0).say, []);
  assert.ok(situation(s).includes(LINES.quiet));
  assert.ok(!situation(callWith(medical, 'ringing')).includes(LINES.quiet));
});

test('an alarm the phone hears is said once, and as unconfirmed', () => {
  const s = callWith(medical);
  assert.deepEqual(heardAlarm(s, 5), [UPDATE, LINES.alarm]);
  assert.deepEqual(heardAlarm(s, 9), []);
  assert.match(LINES.alarm, /تصدیق نہیں/);
  assert.deepEqual(heardAlarm(callWith({}, 'idle'), 5), []);
});

test('answering by blinking gives more time, and the operator knows why', () => {
  const s = callWith(medical);
  assert.equal(answerWait(s), ANSWER_WAIT_MS);
  assert.deepEqual(setScanning(s, true), [UPDATE, LINES.scanning]);
  assert.deepEqual(setScanning(s, true), []);
  assert.ok(answerWait(s) > ANSWER_WAIT_MS);
});

test('a rejection is not the end: the phone shows what to do, and news still reaches the operator', () => {
  const s = callWith(medical, 'rejected');
  assert.ok(screenLine(s).icons.includes('tap'));
  assert.equal(tap(s, 'breathing', 'no').urgent, true);
});

const yesNo = { answers: 'yes_no' };
test('a question does not wipe out an instruction not read yet', () => {
  const s = callWith(medical);
  passOn(s, 'باہر آئیں');
  passOn(s, 'کیا دروازہ کھلا ہے؟', yesNo);
  assert.deepEqual(s.message.lines, ['باہر آئیں', 'کیا دروازہ کھلا ہے؟']);
  assert.equal(messageLine(s), LINES.asked);
});

test('an instruction does not wipe out a question still waiting for its answer', () => {
  const s = callWith(medical);
  passOn(s, 'کیا دروازہ کھلا ہے؟', yesNo);
  passOn(s, 'باہر آئیں');
  assert.deepEqual(s.message.lines, ['باہر آئیں', 'کیا دروازہ کھلا ہے؟']);
  assert.equal(messageLine(s), LINES.onScreen);
  assert.equal(reply(s, 'yes').length, 1); // the buttons still answer the question
});

test('a second question replaces the first, and the operator hears the first went unanswered', () => {
  const s = callWith(medical);
  passOn(s, 'کیا دروازہ کھلا ہے؟', yesNo);
  passOn(s, 'کیا بجلی بند ہے؟', yesNo);
  assert.deepEqual(s.message.lines, ['کیا بجلی بند ہے؟']);
  assert.ok(messageLine(s).startsWith(LINES.replaced));
});

test('the crew card holds only taps: confirmed, could not answer, and never asked', async () => {
  const { handover, skip, nextQuestion } = await import('../agent/index.js');
  const s = callWith({ emergency_type: 'accident', people_count: '4', bleeding: 'yes' });
  s.pending = 'conscious';
  skip(s);
  const card = handover(s, 0);
  assert.deepEqual(card.confirmed[0], { label: 'Bleeding', value: 'Heavy', urgent: true });
  assert.deepEqual(card.confirmed[1], { label: 'People', value: '4 or more', urgent: false });
  assert.deepEqual(card.couldNotAnswer, ['Conscious']);
  assert.deepEqual(card.notAsked, ['Injured', 'Trapped', 'Accident']); // only what matters in an accident: no floor
  assert.equal(handover(callWith({ emergency_type: 'violence' }), 0).warnings.length, 1);
});

// --- Staying with them until help is there ------------------------------------

const waiting = (facts = medical) => callWith(facts, 'approved');

test('help is on the way: the phone asks if they are with us, and two silences are told as that, once', () => {
  const s = waiting();
  assert.equal(stayOn(s, 1000), false); // the first time it only asks
  assert.equal(stayScreen(s).at, 1000);
  assert.match(screenLine(s).text, /ساتھ ہیں/);
  assert.equal(stayOn(s, 2000), true);
  assert.deepEqual(checkContact(s, 2000).say, []); // one silence is nothing
  assert.equal(stayOn(s, 3000), true);
  assert.deepEqual(checkContact(s, 3000), { say: [URGENT, LINES.stillQuiet], urgent: true });
  // The operator knows. It stays on the phone as it is: nothing more is counted, and nothing is said twice.
  assert.equal(stayOn(s, 4000), false);
  assert.equal(stayScreen(s).at, 3000);
  assert.deepEqual(checkContact(s, 4000).say, []);
  touched(s);
  assert.equal(stayScreen(s), null);
  assert.deepEqual(checkContact(s, 5000).say, [UPDATE, LINES.touching]);
  assert.match(screenLine(s).text, /منظور ہو گئی/);
});

test('any touch answers it, and the count starts again', () => {
  const s = waiting();
  stayOn(s, 1000);
  stayOn(s, 2000);
  touched(s);
  assert.deepEqual([s.stillThere, s.missed], [null, 0]);
  stayOn(s, 3000);
  assert.equal(stayOn(s, 4000), true);
  assert.deepEqual(checkContact(s, 4000).say, []); // one silence again, not two
});

test('it counts together with a question that ran out of time', () => {
  const s = waiting();
  missed(s); // the operator asked something, and no answer came
  stayOn(s, 1000);
  assert.equal(stayOn(s, 2000), true);
  assert.deepEqual(checkContact(s, 2000).say, [URGENT, LINES.stillQuiet]);
});

test('nobody is asked who should be getting out or hiding, and never before help is approved', () => {
  const danger = { emergency_type: 'violence' };
  for (const s of [callWith(medical), waiting(danger), waiting(fire), Object.assign(waiting(), { wasDanger: true })]) {
    assert.equal(stayOn(s, 1000), false);
    assert.equal(stayScreen(s), null);
    assert.equal(s.stillThere, null);
  }
  const trapped = waiting({ ...fire, trapped: 'yes' }); // they cannot get out: the phone stays with them
  stayOn(trapped, 1000);
  assert.ok(stayScreen(trapped));
});

test('it does not ask over a question with its own time, a hidden page, the camera or an answer being changed', () => {
  const question = { lines: ['کیا دروازہ کھلا ہے؟'], answers: 'yes_no', read: false };
  const busy = [
    { pending: 'injured' },
    { message: question },
    { hiddenPage: true },
    { aiming: true },
    { changing: true },
    { contact: 'lost' },
  ];
  for (const with_ of busy) {
    const s = Object.assign(waiting(), with_);
    assert.equal(stayOn(s, 1000), false, JSON.stringify(with_));
    assert.equal(s.stillThere, null, JSON.stringify(with_));
    // One that was on the phone is taken away, and does not count as unanswered.
    const asked = Object.assign(waiting(), { stillThere: { at: 1, turn: 0 } }, with_);
    assert.equal(stayOn(asked, 1000), false, JSON.stringify(with_));
    assert.deepEqual([asked.stillThere, asked.missed], [null, 0], JSON.stringify(with_));
  }
  // A question that arrives takes its place at once, before the next tick.
  const s = waiting();
  stayOn(s, 1000);
  s.pending = 'injured';
  assert.equal(stayScreen(s), null);
  assert.match(screenLine(s).text, /منظور ہو گئی/);
  // An instruction nobody ticks has no time of its own: the phone asks over it, or they would never be noticed.
  const told = Object.assign(waiting(), { message: { lines: ['زخم کو دبائے رکھیں'], read: false } });
  stayOn(told, 1000);
  assert.ok(stayScreen(told));
});

test('the pictures take turns, and each line is kind without a promise', () => {
  const s = waiting();
  const shown = [];
  for (let at = 0; at < 4; at++) {
    stayOn(s, at);
    shown.push(stayScreen(s));
    touched(s);
  }
  assert.equal(new Set(shown.map(({ picture }) => picture)).size, 3);
  assert.equal(shown[3].picture, shown[0].picture);
  for (const { picture, text } of shown) {
    assert.ok(isPicture(picture), picture);
    assert.doesNotMatch(text, /منٹ|پہنچ|ٹھیک|محفوظ/); // no minutes, no arrival, no "you are fine" or "safe"
  }
  assert.doesNotMatch(LINES.stillQuiet, /بے ہوش|گر گئ/); // what was measured, never "unconscious" or "collapsed"
});
