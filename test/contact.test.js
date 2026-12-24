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
  missed,
  passOn,
  messageLine,
  reply,
  screenLine,
  seen,
  setScanning,
  situation,
  tap,
  touched,
} from '../agent/index.js';
import { callWith } from './helpers.js';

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
