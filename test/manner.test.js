// How it is said: never the same line twice in a row, a kind word where it belongs, and never a new fact.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FACT,
  LINES,
  QUESTIONS,
  UPDATE,
  composeReply,
  mannerLines,
  moodOf,
  natural,
  reply,
  passOn,
  setLines,
  skip,
  tap,
  toRecord,
} from '../agent/index.js';
import { callWith, fire } from './helpers.js';

const medical = { emergency_type: 'medical' };
// Say it, and remember it was said, as the server does.
const speak = (state, text, about) => {
  const said = natural(state, text, about);
  state.log.push({ who: 'ai', text: said });
  return said;
};
const tapAndTell = (state, slot, value) => speak(state, tap(state, slot, value).say.join(' '), { tapped: slot });

test('asking again and again never sounds the same twice in a row, and always names the question', () => {
  const s = callWith({ ...fire });
  const said = ['floor', 'people_count', 'injured', 'trapped'].map((slot) =>
    speak(s, composeReply(s, { talk: '', facts: [], ask: null, slot }).say),
  );
  said.slice(1).forEach((line, i) => assert.notEqual(line.split('۔')[0], said[i].split('۔')[0]));
  for (const line of said) assert.match(line, /میں ان سے پوچھ رہا ہوں کہ \S+/);
  const thanks = [1, 2, 3].map(() => speak(s, LINES.thanks));
  assert.notEqual(thanks[0], thanks[1]);
  assert.notEqual(thanks[1], thanks[2]);
});

test('very bad news comes with a plea that fits it, once, and not after help is approved', () => {
  const s = callWith({ ...medical });
  const first = tapAndTell(s, 'breathing', 'no');
  assert.ok(first.indexOf(FACT.breathing.no) < first.indexOf('براہ کرم جلدی'), first); // the fact is never delayed
  tap(s, 'breathing', 'yes');
  assert.ok(!tapAndTell(s, 'breathing', 'no').includes('براہ کرم جلدی'));
  assert.ok(tapAndTell(callWith({ ...medical }, 'active'), 'conscious', 'no').includes('فکر'));
  assert.ok(!tapAndTell(callWith({ ...medical }, 'approved'), 'conscious', 'no').includes('فکر'));
});

test('good news is a relief, but not while something else is life-threatening', () => {
  assert.match(tapAndTell(callWith({ ...medical }), 'breathing', 'yes'), /^اللہ کا شکر ہے۔/);
  assert.doesNotMatch(tapAndTell(callWith({ ...medical, bleeding: 'yes' }), 'breathing', 'yes'), /شکر/);
  assert.doesNotMatch(tapAndTell(callWith({ ...medical }), 'bleeding', 'yes'), /شکر/);
});

test('"they do not know" and "no answer came" are different things to an operator', () => {
  const s = callWith({ ...fire });
  Object.assign(s, { asks: ['floor', 'injured'], pending: 'floor' });
  assert.deepEqual(skip(s, { tapped: true }), [LINES.notKnown]);
  assert.deepEqual(skip(s), [LINES.noAnswer]);
  passOn(s, 'gaari ka rang?', { answers: 'yes_no' });
  assert.deepEqual(reply(s, null, { tapped: true }), [LINES.notKnown]);
});

test('manner never adds, changes or drops a fact', () => {
  const own = mannerLines();
  for (const kind of ['fire', 'medical', 'accident', 'violence'])
    for (const [slot, values] of Object.entries(QUESTIONS))
      for (const value of values) {
        const s = callWith({ emergency_type: kind });
        const plain = tap(s, slot, value).say.join(' ');
        const said = natural(s, plain, { tapped: slot });
        assert.ok(said.includes(FACT[slot][value]), `${slot}=${value}`);
        // Take out the tapped fact and the set lines: nothing may be left.
        const rest = [FACT[slot][value], UPDATE, 'براہ کرم فوراً سنیے۔', ...own]
          .sort((a, b) => b.length - a.length)
          .reduce((left, line) => left.replaceAll(line, ''), said);
        assert.equal(rest.trim(), '', said);
      }
  const alarm = `${UPDATE} ${LINES.alarm}`;
  assert.equal(natural(callWith({ ...fire }), alarm), alarm); // what the phone heard is not something they said
});

test('everything it says is recorded before a call, once, each with one feeling', () => {
  const lines = toRecord(setLines());
  assert.equal(new Set(lines).size, lines.length);
  for (const line of mannerLines()) assert.ok(lines.includes(line), line);
  const s = callWith({ ...fire });
  const said = natural(s, composeReply(s, { talk: '', facts: [], ask: null, slot: 'floor' }).say);
  const [lead, ...asking] = said.split(/(?<=۔) /);
  assert.ok(lines.includes(lead) && lines.includes(asking.join(' ')), said);
  assert.equal(moodOf(FACT.breathing.no), 'urgent');
  assert.equal(moodOf(LINES.approved), 'warm');
  assert.equal(moodOf(FACT.floor[2]), null);
});
