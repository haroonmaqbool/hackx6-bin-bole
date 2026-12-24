// The AI's slips seen in real test calls, and that a good plan is left alone.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOOK, planQuestions, situation, tap } from '../agent/index.js';
import { secondLook } from '../ai/second-look.js';
import { callWith } from './helpers.js';

const plan = (heard, more) => ({
  heard,
  slot: 'other',
  say: 'none',
  facts: [],
  ask: [],
  recall: [],
  talk: '',
  ...more,
});
const accident = (more) => callWith({ emergency_type: 'accident', ...more });

test('a question with its pictures ready is asked, not refused', () => {
  const ran = secondLook(plan('takkar marne wala bhaag gaya?', { say: 'unclear' }), accident());
  assert.deepEqual([ran.slot, ran.say, ran.book], ['custom', 'none', ['driver_fled']]);
  const cause = secondLook(plan('aag kaise lagi thi?', { say: 'unknown' }), callWith({ emergency_type: 'fire' }));
  assert.deepEqual(cause.book, ['fire_cause']);
  const both = secondLook(plan('unka naam aur umar batao', { say: 'cannot_ask' }), accident());
  assert.deepEqual([both.say, both.ask], ['cannot_ask', ['age_group']]);
  assert.equal(secondLook(plan('kya kutta bandha hua hai?', { say: 'unclear' }), accident()).slot, 'custom');
  // Already answered on the phone: told again.
  const s = accident();
  s.answers.push({ question: BOOK.driver_fled.question, answer: 'ہاں', line: 'x' });
  assert.deepEqual(secondLook(plan('takkar marne wala bhaag gaya?', { say: 'unclear' }), s).recall, [1]);
});

test('"has the bleeding stopped?" asks again instead of asking something new', () => {
  const s = accident({ bleeding: 'yes' });
  const again = secondLook(plan('khoon ruk gaya hai?', { slot: 'custom', facts: ['bleeding'] }), s);
  assert.deepEqual([again.slot, again.ask, again.recheck], ['bleeding', ['bleeding'], true]);
});

test('"how many men broke in?" is not "how many people are there?"', () => {
  const s = callWith({ emergency_type: 'violence' });
  const men = secondLook(plan('kitne log ghuse hain ghar mein?', { slot: 'people_count', ask: ['people_count'] }), s);
  assert.deepEqual([men.slot, men.ask, men.book], ['custom', [], ['attacker_count']]);
});

test('what the person should know reaches their phone', () => {
  const s = accident();
  const told = (heard, say) => secondLook(plan(heard, { slot: 'statement', say }), s).slot;
  assert.equal(told('theek hai police nikal gayi hai, Allah hafiz', 'goodbye'), 'instruction');
  assert.equal(told('line par rahein', 'holding'), 'statement');
});

test('a number plate or a name is never answered with something else', () => {
  const s = accident();
  s.answers.push({ question: 'گاڑی کا رنگ؟', answer: 'سرخ', line: 'x' });
  for (const heard of ['gaari ka number kya tha?', 'unka naam kya hai?']) {
    const { say, recall } = secondLook(plan(heard, { recall: [1] }), s);
    assert.deepEqual([say, recall], ['cannot_ask', []], heard);
  }
});

test('impatience never reaches the person, and no facts are added to "I will ask them"', () => {
  const s = callWith({ emergency_type: 'medical', medical_kind: 'collapse', conscious: 'no' });
  const rude = secondLook(plan('jaldi bolo, time waste mat karo!', { slot: 'instruction', facts: ['conscious'] }), s);
  assert.deepEqual([rude.slot, rude.say, rude.facts], ['other', 'patience', []]);
  const asked = secondLook(
    plan('dil ka daura para hai na?', { slot: 'custom', facts: ['medical_kind', 'conscious'] }),
    s,
  );
  assert.deepEqual(asked.facts, []);
  const both = secondLook(
    plan('hosh mein hai? aur parosi ghar par hain?', { slot: 'custom', facts: ['conscious'] }),
    s,
  );
  assert.deepEqual(both.facts, ['conscious']);
});

test('a good plan is left as it is', () => {
  const s = accident({ bleeding: 'yes' });
  for (const good of [
    plan('kitne log hain?', { slot: 'people_count', ask: ['people_count'] }),
    plan('gaari ka number kya tha?', { say: 'cannot_ask' }),
    plan('barish kab hogi?', { say: 'unknown' }),
    plan('ambulance kab aayegi?', { say: 'unknown' }),
    plan('ایمبولینس کب پہنچے گی؟', { say: 'unknown' }),
    plan('ye mazaaq to nahi hai?', { say: 'real' }),
    plan('gaari ka rang?', { slot: 'custom', show: { answers: 'choice' } }),
    plan('zakhm dabayein', { slot: 'instruction' }),
    plan('phir se?', { recall: [1] }),
  ])
    assert.deepEqual(secondLook(good, s), good, good.heard);
});

test('the opening names the person once, and says what happened once', () => {
  const s = callWith({ emergency_type: 'medical' }, 'ringing');
  for (const [slot, value] of [
    ['medical_kind', 'poison'],
    ['conscious', 'no'],
    ['age_group', 'child'],
  ])
    tap(s, slot, value);
  const said = situation(s);
  assert.equal(said.split('متاثرہ شخص').length, 2, said);
  assert.ok(said.includes('وہ بے ہوش ہے') && said.includes('وہ بچہ ہے'), said);
  const road = situation(accident({ accident_kind: 'road', bleeding: 'yes' }));
  assert.ok(road.includes('سڑک پر گاڑی کا حادثہ ہوا ہے اور خون بہت زیادہ بہہ رہا ہے۔'), road);
  assert.ok(!road.includes('یہاں حادثہ ہوا ہے'), road);
});

test('it never says it could not hear, and then answers', () => {
  const s = accident();
  s.answers.push({ question: 'پیٹرول بہہ رہا ہے؟', answer: 'ہاں', line: 'x' });
  const told = secondLook(
    plan('gaari se petrol gir raha hai kya?', { slot: 'fire_kind', say: 'unclear', recall: [1] }),
    s,
  );
  assert.deepEqual([told.say, told.recall], ['none', [1]]);
});

test('a question of the AI with "or" in it is not asked with yes and no', () => {
  const s = accident({ accident_kind: 'road', people_count: '2', conscious: 'yes', bleeding: 'no', trapped: 'no' });
  const either = { question: 'گاڑی سے تیل بہہ رہا ہے یا آگ لگی ہے؟', icons: ['🔥'], options: [] };
  planQuestions(s, [], [{ ...either, answers: 'yes_no' }]);
  assert.equal(s.message, null);
  const options = [
    { icon: '⛽', label: 'تیل' },
    { icon: '🔥', label: 'آگ' },
  ];
  planQuestions(s, [], [{ ...either, answers: 'choice', options }]);
  assert.equal(s.message.options.length, 2);
});
