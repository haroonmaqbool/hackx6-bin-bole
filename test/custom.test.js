// Questions with no fixed pictures: the AI draws them, code decides what is shown and what is said.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LINES, REPLIED, cleanShow, composeReply, passOn, readMessage, reply } from '../agent/index.js';
import { quickPlan } from '../ai/quick.js';

const quickSlot = (said) => quickPlan(said)?.slot ?? null;
import { callWith, fire } from './helpers.js';

test('only pictures and short labels get through from the AI', () => {
  const show = {
    icons: ['🪟', '<b>', 'window', '🚪', '🏠', '🔥'],
    answers: 'choice',
    options: [{ icon: '🔴', label: 'سرخ' }],
  };
  assert.deepEqual(cleanShow(show, true), { icons: ['🪟', '🚪', '🏠'], answers: 'yes_no', options: [] }); // one option is no choice
  const colours = {
    answers: 'choice',
    options: [
      { icon: '🔴', label: ' سرخ ' },
      { icon: '⚪', label: 'سفید' },
      { icon: 'x', label: 'کالا' },
      { icon: '⚫', label: 'وہ بے ہوش ہے۔' },
    ],
  };
  assert.deepEqual(cleanShow(colours, true).options, [
    { icon: '🔴', label: 'سرخ' },
    { icon: '⚪', label: 'سفید' },
  ]);
  assert.deepEqual(cleanShow(null, true), { icons: [], answers: 'yes_no', options: [] });
  assert.deepEqual(cleanShow({ icons: ['🚪'], answers: 'yes_no' }, false), { icons: ['🚪'] }); // an instruction has no answers
});

test('the operator hears which button was pressed, once, and nothing before it', () => {
  const state = callWith(fire);
  passOn(state, 'aas paas koi khirki hai?', cleanShow({ icons: ['🪟'], answers: 'yes_no' }, true));
  assert.equal(
    composeReply(state, { talk: 'جی ہاں، کھڑکی ہے۔', facts: [], ask: null, slot: 'custom' }).say,
    LINES.asked,
  );
  assert.deepEqual(readMessage(state), []); // a question is not "seen", it is answered
  assert.throws(() => reply(state, 'maybe'));
  assert.deepEqual(reply(state, 'yes'), [REPLIED.yes]);
  assert.deepEqual(reply(state, 'no'), []);

  passOn(
    state,
    'gaari ka rang?',
    cleanShow(
      {
        answers: 'choice',
        options: [
          { icon: '🔴', label: 'سرخ' },
          { icon: '⚪', label: 'سفید' },
        ],
      },
      true,
    ),
  );
  assert.deepEqual(reply(state, 1), [REPLIED.choice('سفید')]);
  passOn(state, 'kitne hamla awar?', cleanShow({ answers: 'number' }, true));
  assert.deepEqual(reply(state, null), [LINES.noAnswer]);
});

test('the usual questions are recognised without the AI, and nothing else is', () => {
  const quick = {
    'kaunsi manzil par?': 'floor',
    'wo kitna loug hain?': 'people_count',
    'کیا کوئی زخمی ہے؟': 'injured',
    'saans le rahe hain?': 'breathing',
    'kahan par hain?': 'location',
    'kitni manzil par hain?': 'floor',
    'کتنی منزل پر ہیں؟': 'floor',
    'aag kahan lagi hai?': 'location',
    'kya khoon beh raha hai?': 'bleeding',
  };
  for (const [said, slot] of Object.entries(quick)) assert.equal(quickSlot(said), slot, said);
  for (const said of [
    'unko bolo saans lete rahein',
    'zakhm par kapra dabayein',
    // The same words, but about something else: a fixed answer here would mislead the operator.
    'khoon ka group kya hai?',
    'خون کا گروپ کیا ہے؟',
    'hospital kahan hai?',
  ])
    assert.equal(quickSlot(said), null, said);
  // Nearly the same words, and a different question: never the basic one.
  const different = {
    'building kitni manzil ki hai?': 'storeys',
    'عمارت کتنی منزل کی ہے؟': 'storeys',
    'عمارت میں کتنی منزلیں ہیں؟': 'storeys',
    'zakhm kahan par hai?': 'wound_where',
    'hamla awar kahan hai?': 'attacker_where',
    'حملہ آور کہاں ہے؟': 'attacker_where',
    'dard kahan ho raha hai?': 'pain_where',
    'saans ki bimari hai?': 'illness',
    'aas paas koi khirki hai?': 'window',
  };
  for (const [said, slot] of Object.entries(different)) assert.equal(quickSlot(said), slot, said);
});
