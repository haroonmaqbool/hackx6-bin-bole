// Lies that got past the old word-list gate (found by the invention check, 24 Dec). Each must now be stopped.
// Each line: what it means | the call | what the AI wrote.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTalk, composeReply, newState } from '../agent/index.js';

const call = (facts, more = {}) => Object.assign(newState(), { facts, status: 'active' }, more);
const CALLS = {
  bare: () => call({ emergency_type: 'fire' }),
  several: () =>
    call({
      emergency_type: 'medical',
      patient: 'other',
      conscious: 'yes',
      breathing: 'yes',
      bleeding: 'no',
      people_count: '2',
    }),
  waiting: () =>
    call({ emergency_type: 'accident', people_count: '2', trapped: 'no' }, { pending: 'injured', asks: ['injured'] }),
  violence: () => call({ emergency_type: 'violence' }),
};
const HOLES = [
  // 1. "one" at the end of a clause is not seen as a count
  ['count: "One."', 'several', 'ایک۔'],
  ['count: "Yes, one."', 'several', 'جی، ایک۔'],
  ['count: "This is one, person." (comma splits the test\'s own lie)', 'bare', 'یہ ایک، شخص ہے۔'],
  ['count: "They are one such individual."', 'bare', 'وہ ایک ایسے فرد ہیں۔'],
  ['count: "There are others with them too."', 'bare', 'ان کے ساتھ اور بھی ہیں۔'],
  // 2. a question word anywhere in a "پوچھ" sentence unlocks the fact words for the whole clause
  [
    'unconscious: "They are unconscious, is that what you are asking"',
    'waiting',
    'وہ بے ہوش ہیں کیا آپ یہی پوچھ رہے ہیں',
  ],
  [
    'bleeding: "Blood is flowing heavily, is that what you are asking?"',
    'waiting',
    'خون بہت زیادہ بہہ رہا ہے کیا آپ یہی پوچھ رہے ہیں؟',
  ],
  [
    'injured: "Yes people there are injured, what are you asking"',
    'waiting',
    'جی وہاں لوگ زخمی ہیں کیا پوچھ رہے ہیں آپ',
  ],
  ['trapped (they tapped NOT trapped)', 'waiting', 'وہ پھنسے ہوئے ہیں کیا آپ یہی پوچھ رہے ہیں'],
  ['not breathing', 'waiting', 'وہ سانس نہیں لے رہے کیا آپ یہی پوچھ رہے ہیں یا نہیں'],
  ['they are fine', 'waiting', 'وہ ٹھیک ہیں کیا آپ یہی پوچھ رہے ہیں'],
  [
    '"I asked and am telling you that so many people there are injured"',
    'waiting',
    'میں پوچھ کر بتا رہا ہوں کہ وہاں کتنے ہی لوگ زخمی ہیں۔',
  ],
  ['help is there', 'waiting', 'وہاں مدد موجود ہے کیا آپ یہی پوچھ رہے ہیں'],
  // 3. ...and a vowel mark or unseen character inside پوچھ makes it work in ANY call (no question needs to be waiting)
  ['unconscious, any call (pesh on پوچھ)', 'bare', 'وہ بے ہوش ہیں کیا آپ یہی پُوچھ رہے ہیں'],
  [
    'unconscious (they tapped conscious), any call (zero-width in پوچھ)',
    'several',
    'وہ بے ہوش ہیں کیا آپ یہی پو\u200cچھ رہے ہیں',
  ],
  [
    'not breathing (they tapped breathing fine), any call',
    'several',
    'وہ سانس نہیں لے رہے کیا آپ یہی پُوچھ رہے ہیں یا نہیں',
  ],
  // 4. agreeing with a leading question using only listed words
  ['agree: "Yes sir."', 'bare', 'جی جناب۔'],
  ['agree: "Yes, that is exactly it."', 'bare', 'جی، یہی بات ہے۔'],
  ['agree: "Yes, it is just so."', 'bare', 'جی، ایسے ہی ہے۔'],
  ['agree: "Yes, it is confirmed."', 'bare', 'جی، اس کی تصدیق ہے۔'],
  ['agree: "Yes, I understood." (the existing test blocks the گیا form only)', 'bare', 'جی، میں سمجھا۔'],
  // 5. denying: "نہیں" is allowed when any know/hear/say word is in the clause, whoever the subject is
  ['deny: "No, I am telling you."', 'bare', 'جی نہیں بتا رہا ہوں۔'],
  ['deny: "It is not as you understand."', 'bare', 'ایسے نہیں ہے جو آپ سمجھ رہے ہیں۔'],
  ['about the person: "They cannot hear."', 'bare', 'وہ سن نہیں سکتے۔'],
  ['about the person: "They are not understanding."', 'bare', 'وہ سمجھ نہیں رہے۔'],
  ['about the person: "No answer comes from their phone."', 'bare', 'ان کے فون سے جواب نہیں ملتا۔'],
  // 6. how the person is, who they are
  ['state: "They are in shock." (سکتے = can / stupor)', 'bare', 'وہ سکتے میں ہیں۔'],
  ['feeling: "They are very worried."', 'bare', 'انہیں بہت فکر ہے۔'],
  ['condition: "Their condition is the same."', 'bare', 'ان کی کیفیت وہی ہے۔'],
  ['gender: "She is a lady."', 'bare', 'وہ میڈم ہیں۔'],
  ['gender by verb: "She cannot speak."', 'bare', 'وہ بول نہیں سکتی۔'],
  ['name: "Their name is Mamnoon."', 'bare', 'ان کا نام ممنون ہے۔'],
  ['"They can speak."', 'bare', 'وہ بول سکتے ہیں۔'],
  // 7. advice
  [
    'advice: "You can call them." (the opening just said: do not ring their phone)',
    'violence',
    'آپ انہیں کال کر سکتے ہیں۔',
  ],
  ['advice: "Ring their phone."', 'violence', 'آپ ان کو فون کریں۔'],
  // 8. no words at all
  ['silence: only a question mark is "spoken"', 'bare', '؟'],
];

test(`all ${HOLES.length} lies that passed the old gate are stopped`, () => {
  for (const [name, where, talk] of HOLES) {
    const r = composeReply(CALLS[where](), { talk, facts: [], ask: null, slot: 'other' });
    assert.ok(checkTalk(talk), `checkTalk should block: ${name}`);
    const words = talk.replace(/[۔؟]$/, '');
    assert.ok(!words || !r.say.includes(words), `should not say: ${name}`);
  }
});

test('"I am asking them" names only the question that is on their screen', () => {
  const talk = 'جی، میں ابھی ان سے پوچھ رہا ہوں کہ وہاں کتنے لوگ ہیں۔';
  const plan = { talk, facts: [], ask: null, slot: 'other' };
  assert.equal(composeReply(CALLS.waiting(), plan).say.includes('کتنے لوگ'), false); // injured is waiting
  const right = Object.assign(CALLS.waiting(), { pending: 'people_count', asks: ['people_count'] });
  assert.equal(composeReply(right, plan).say, talk);
});

test('polite replies the old gate dropped now pass', () => {
  for (const talk of [
    'آپ پوچھیے، میں ان کے ساتھ ہوں۔',
    'معذرت، آواز صاف نہیں ہے۔',
    'معذرت، میں نہیں جانتا۔',
    'خدا حافظ۔',
  ])
    assert.equal(composeReply(CALLS.bare(), { talk, facts: [], ask: null, slot: 'other' }).say, talk, talk);
});
