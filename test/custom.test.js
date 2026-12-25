// Questions with no fixed pictures: the AI draws them, code decides what is shown and what is said.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LINES, REPLIED, cleanShow, composeReply, passOn, readMessage, reply } from '../agent/index.js';
import { quickSlot } from '../ai/quick.js';
import { callWith, fire } from './helpers.js';

test('only pictures and short labels get through from the AI', () => {
  const show = {
    icons: ['window', '<b>', 'windowsill', '🪟', 'door', 'house', 'fire'],
    answers: 'choice',
    options: [{ icon: '🔴', label: 'سرخ' }],
  };
  assert.deepEqual(cleanShow(show, true), { icons: ['window', 'door', 'house'], answers: 'yes_no', options: [] }); // one option is no choice
  const colours = {
    answers: 'choice',
    options: [
      { icon: '🔴', label: ' سرخ ' },
      { icon: '⚪', label: 'سفید' },
      { icon: 'x', label: 'کالا' },
      { icon: '⚫', label: 'وہ بے ہوش ہے۔' },
      { icon: 'run', label: 'وہ بھاگ گیا' }, // a story, not a name
      { icon: 'none', label: 'کوئی نہیں' },
      { icon: 'days_ago', label: 'کئی دنوں سے' },
      { icon: 'hour', label: 'ایک گھنٹے سے بھی زیادہ' }, // too long
    ],
  };
  assert.deepEqual(cleanShow(colours, true).options, [
    { icon: '🔴', label: 'سرخ' },
    { icon: '⚪', label: 'سفید' },
    { icon: 'none', label: 'کوئی نہیں' },
    { icon: 'days_ago', label: 'کئی دنوں سے' },
  ]);
  assert.deepEqual(cleanShow(null, true), { icons: [], answers: 'yes_no', options: [] });
  assert.deepEqual(cleanShow({ icons: ['door'], answers: 'yes_no' }, false), { icons: ['door'] }); // an instruction has no answers
  assert.deepEqual(cleanShow({ icons: ['🚪', '📅'] }, false), { icons: ['door'] }); // an emoji only where the library draws it
});

test('the operator hears which button was pressed, once, and nothing before it', () => {
  const state = callWith(fire);
  passOn(state, 'aas paas koi khirki hai?', cleanShow({ icons: ['window'], answers: 'yes_no' }, true));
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
    'کون سی منزل پر ہیں؟': 'floor',
    'وہاں کتنے لوگ ہیں؟': 'people_count',
    'koi zakhmi hai?': 'injured',
    'کیا خون بہت زیادہ بہہ رہا ہے؟': 'bleeding',
    'kya mareez hosh mein hai?': 'conscious',
    'کیا وہ بے ہوش ہیں؟': 'conscious',
    'koi phansa hua hai?': 'trapped',
    'کیا وہ ٹھیک سے سانس لے رہے ہیں؟': 'breathing',
    'آپ کہاں ہیں؟': 'location',
    'kya hua hai?': 'emergency_type',
    'kya woh saans le rahe hain?': 'breathing',
    'کیا ہوا ہے؟': 'emergency_type',
    'وہ کس منزل پر ہیں؟': 'floor',
    // Which road: the pin answers it. The first is what the listening service wrote in a real test.
    'مجھ سے پوچھو کون سے چھڑک پہ کھڑے ہیں؟': 'location',
    'ان سے پوچھو کون سی سڑک پہ کھڑے ہیں؟': 'location',
    'کس روڈ پر ہیں؟': 'location',
    'kaunsi sarak par hain?': 'location',
    'kis road par hain?': 'location',
    // "Ask them ...": the question is what follows.
    'ان سے پوچھیں کہ وہاں کتنے لوگ ہیں؟': 'people_count',
    'un se poocho koi zakhmi hai?': 'injured',
  };
  for (const [said, slot] of Object.entries(quick)) assert.equal(quickSlot(said), slot, said);
  // A keyword inside another question is a different question: these go to the AI.
  for (const said of [
    'ambulance kahan pohanchay?',
    'floor par paani hai?',
    'khoon ka group kya hai?',
    'darwaza kis floor par hai?',
    'gas ka cylinder kahan hai?',
    'aas paas koi khirki hai?',
    'unko bolo saans lete rahein',
    'zakhm par kapra dabayein',
    'kitne log hain aur kaunsi manzil?',
    'shukriya',
    // The same words, but about something else: a fixed answer here would mislead the operator.
    'khoon ka group kya hai?',
    'خون کا گروپ کیا ہے؟',
    'building kitni manzil ki hai?',
    'عمارت کتنی منزل کی ہے؟',
    'عمارت میں کتنی منزلیں ہیں؟',
    'zakhm kahan par hai?',
    'hamla awar kahan hai?',
    'حملہ آور کہاں ہے؟',
    'hospital kahan hai?',
    'dard kahan ho raha hai?',
    'saans ki bimari hai?',
    // Not on any list of other things: a word the check doesn't know is enough to leave it to the AI.
    'زخمی کی عمر کیا ہے؟',
    'zakhmi ka naam kya hai?',
    'وہ کب سے بے ہوش ہے؟',
    'hosh kab aaya tha?',
    'کیا آگ دوسری منزل تک پہنچ گئی ہے؟',
    'aag kis manzil par hai?',
    'ambulance kahan hai?',
    'kitne zakhmi hain?',
    'kaun zakhmi hai?',
    'kya khoon ruk gaya hai?',
    'سڑک پر کتنی گاڑیاں ہیں؟',
    'کیا سڑک بند ہے؟',
    'حملہ آور کس سڑک پر گیا؟',
    'ان سے پوچھو گاڑی کا رنگ کیا ہے؟',
    'ان سے پوچھو دروازہ بند کریں',
  ])
    assert.equal(quickSlot(said), null, said);
});

test('an answer picture is named, never described: no sentence of the AI is spoken as the choice', () => {
  const { options } = cleanShow(
    {
      answers: 'choice',
      options: [
        { icon: 'gunshot', label: 'پستول سے گولی ماری' },
        { icon: 'bleeding', label: 'خون ہے' },
        { icon: 'pistol', label: 'پستول' },
        { icon: 'knife', label: 'بڑا چاقو' },
      ],
    },
    true,
  );
  assert.deepEqual(
    options.map(({ label }) => label),
    ['پستول', 'بڑا چاقو'],
  );
});
