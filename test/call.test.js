// The call itself: nothing unconfirmed is ever said, and no question is lost.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FACT,
  LINES,
  PREPARE_MS,
  UPDATE,
  URGENT,
  answer,
  canDecide,
  composeReply,
  intro,
  newState,
  nextQuestion,
  passOn,
  planQuestions,
  readMessage,
  readyToCall,
  reply,
  screenLine,
  sendHelp,
  situation,
  setLocation,
  skip,
  tap,
  wantsPlan,
} from '../agent/index.js';
import { callWith, fire } from './helpers.js';

test('confirmed facts are spoken and unknown ones are asked', () => {
  const s = newState();
  s.facts.emergency_type = 'fire';
  s.status = 'ringing';

  // A tap before pickup is silent, then included in the intro.
  assert.deepEqual(tap(s, 'floor', '2').say, []);
  assert.ok(intro(s).some((l) => l.includes('دوسری منزل')));
  s.status = 'active';

  // Known fact: answered. Unknown fact: never guessed; the user is asked.
  assert.ok(answer(s, 'floor').say[0].includes('دوسری منزل'));
  const a = answer(s, 'people_count');
  assert.deepEqual(a, { say: [LINES.wait], ask: 'people_count' });
  assert.equal(s.pending, 'people_count');

  // The answer tap clears the question and is spoken plainly.
  const t = tap(s, 'people_count', '3');
  assert.equal(s.pending, null);
  assert.ok(t.say[0].includes('تین لوگ') && !t.urgent);

  // "Can't breathe" interrupts.
  const u = tap(s, 'breathing', 'no');
  assert.ok(u.urgent && u.say[0] === URGENT && u.say[1].includes('سانس'));

  // Things the user can't be asked get a fixed refusal, not an invented answer.
  assert.deepEqual(answer(s, 'other').say, [LINES.other]);

  // Bad input from the browser is rejected.
  assert.throws(() => tap(s, 'floor', '99'));
  assert.throws(() => tap(s, 'injured', 'maybe'));

  // Every sentence above is one of the fixed ones in facts.js.
  const all = new Set([LINES, ...Object.values(FACT)].flatMap(Object.values).concat(UPDATE, URGENT));
  for (const line of [...intro(s), ...t.say, ...u.say, LINES.wait]) assert.ok(all.has(line), line);
});

test('questions come one at a time and are never lost', () => {
  const start = (kind) => {
    const s = newState();
    tap(s, 'emergency_type', kind);
    s.status = 'ringing';
    nextQuestion(s);
    return s;
  };
  // Medical: the app asks the dispatcher's first questions while the phone is still ringing.
  const s = start('medical');
  assert.equal(s.pending, 'medical_kind'); // first what is wrong, with a picture for each
  tap(s, 'medical_kind', 'chest');
  assert.equal(s.pending, 'patient');
  assert.deepEqual(tap(s, 'patient', 'other').say, []); // silent before pickup
  assert.equal(s.pending, 'conscious');
  tap(s, 'conscious', 'no');
  assert.equal(s.pending, 'breathing');
  // The opening gives life-threatening facts before the others.
  const order = intro(s);
  assert.ok(order.findIndex((l) => l.includes('بے ہوش')) < order.findIndex((l) => l.includes('کسی اور')));

  // The operator asks something else: it waits its turn, then comes before the app's own questions.
  s.status = 'active';
  answer(s, 'floor');
  assert.equal(s.pending, 'breathing');
  answer(s, 'people_count');
  // "Don't know" to the app's own question says nothing.
  assert.deepEqual(skip(s), []);
  assert.equal(s.pending, 'floor');
  // Answering the operator is a plain answer; the next one they asked is not lost.
  assert.deepEqual(tap(s, 'floor', '2').say, ['وہ دوسری منزل پر ہیں۔']);
  assert.equal(s.pending, 'people_count');
  // "Don't know" to the operator's question is reported.
  assert.deepEqual(skip(s), [LINES.noAnswer]);
  assert.equal(s.pending, 'bleeding');
  // The app's own question, answered mid-call: news, and urgent if life-threatening.
  const b = tap(s, 'bleeding', 'yes');
  assert.ok(b.urgent && b.say.length === 2);
  assert.equal(s.pending, null);
  // Skipped before, but now the operator asks: ask the user again.
  answer(s, 'breathing');
  assert.equal(s.pending, 'breathing');

  // Get out first: in a fire nothing pops up on its own.
  assert.equal(start('fire').pending, null);
  assert.equal(skip(start('fire')).length, 0);
  // Danger: what kind, then whether that person is near. Tapping is silent, and the call never waits for it.
  const danger = start('violence');
  assert.equal(danger.pending, 'danger_kind');
  tap(danger, 'danger_kind', 'harassment');
  assert.equal(danger.pending, 'attacker_near');
});

test('the location is never invented, and the pin beats GPS', () => {
  const home = { lat: 31.5204, lng: 74.3587 },
    near = { lat: 31.52041, lng: 74.35871 },
    away = { lat: 31.5304, lng: 74.3587 };
  const s = callWith(fire, 'ringing');
  assert.deepEqual(setLocation(s, { ...home, accuracy: 30 }), []); // silent before pickup
  assert.deepEqual(s.location, { ...home, accuracy: 30, confirmed: false });
  assert.ok(intro(s).includes(LINES.locationGps)); // says it is not confirmed yet

  s.status = 'active';
  assert.deepEqual(setLocation(s, { ...near, accuracy: 10 }), []); // a sharper GPS fix is not news
  assert.ok(setLocation(s, { ...near, confirmed: true }).includes(LINES.location)); // confirming is
  assert.ok(composeReply(s, { talk: '', facts: [], ask: null, slot: 'location' }).say.includes(LINES.location));
  assert.deepEqual(setLocation(s, { ...away, accuracy: 5 }), []); // GPS can't move a confirmed pin
  assert.equal(s.location.lat, near.lat);
  assert.ok(setLocation(s, { ...away, confirmed: true }).includes(LINES.locationMoved));
  assert.equal(s.location.lat, away.lat);

  for (const bad of [{ lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: '31', lng: 74 }, { lat: NaN, lng: 74 }, {}])
    assert.throws(() => setLocation(s, bad));
  assert.equal(s.location.lat, away.lat); // a bad one changes nothing

  const late = callWith(fire); // GPS arrives after the operator picked up
  assert.ok(setLocation(late, home).includes(LINES.locationGps));
});

test('the simulated ambulance needs approval and a location', () => {
  const s = callWith(fire);
  const road = [
    { lat: 31.53, lng: 74.34 },
    { lat: 31.5204, lng: 74.3587 },
  ];
  sendHelp(s, 1000, road);
  assert.equal(s.help, null);
  s.status = 'approved';
  sendHelp(s, 1000, road);
  assert.equal(s.help, null);
  setLocation(s, { lat: 31.5204, lng: 74.3587, confirmed: true });
  sendHelp(s, 1500, null);
  assert.equal(s.help, null); // no road known: it never flies over houses
  sendHelp(s, 2000, road);
  assert.equal(s.help.startedAt, 2000);
  sendHelp(s, 9000, road);
  assert.equal(s.help.startedAt, 2000); // approving twice doesn't restart it
});

test('the phone shows help only after approval, and never tells a trapped person to leave', () => {
  const shows = (state, name) => screenLine(state).icons.includes(name);
  for (const status of ['ringing', 'active', 'rejected'])
    assert.ok(!shows(callWith(fire, status), 'ambulance'), status);
  assert.ok(shows(callWith(fire, 'approved'), 'ambulance'));
  assert.ok(shows(callWith(fire), 'escape'));
  assert.ok(!shows(callWith({ ...fire, trapped: 'yes' }), 'door'));
});

test('in danger, the operator is told not to call the phone back', () => {
  const plan = { talk: '', facts: [], ask: null, slot: 'other' };
  const danger = callWith({ emergency_type: 'violence', injured: 'yes' });
  // Straight after the danger itself, before the details, in both modes.
  const opening = intro(danger);
  assert.equal(opening.indexOf(LINES.doNotCall), opening.indexOf(FACT.emergency_type.violence) + 1);
  assert.ok(composeReply(danger, plan, { intro: true }).say.includes(LINES.doNotCall));
  // Said once, in the opening, and only for danger.
  assert.ok(!composeReply(danger, { ...plan, slot: 'injured' }).say.includes(LINES.doNotCall));
  for (const kind of ['fire', 'medical', 'accident']) {
    assert.ok(!intro(callWith({ emergency_type: kind })).includes(LINES.doNotCall), kind);
  }
});

test('the call is placed once the first pictures are answered, or sooner for a life threat', () => {
  const s = callWith({ emergency_type: 'medical' }, 'preparing');
  nextQuestion(s);
  assert.equal(readyToCall(s, 0), false); // still asking who needs help
  assert.equal(readyToCall(s, PREPARE_MS), true); // never held back for long
  tap(s, 'patient', 'other');
  tap(s, 'conscious', 'no');
  assert.equal(readyToCall(s, 0), true); // unconscious: ring now, keep asking meanwhile
  assert.equal(readyToCall(callWith(fire, 'preparing'), 0), true); // fire has no first pictures
  const danger = callWith({ emergency_type: 'violence' }, 'preparing');
  nextQuestion(danger);
  assert.equal(danger.pending, 'danger_kind');
  assert.equal(readyToCall(danger, 0), true); // someone in danger is put through at once, question or not
  assert.equal(readyToCall(callWith(fire, 'ringing'), 0), false);
});

test('help is decided only once the operator has picked up and heard the situation', () => {
  for (const status of ['idle', 'preparing', 'ringing']) assert.equal(canDecide({ status }), false, status);
  // After a decision too: the operator may change their mind.
  for (const status of ['active', 'approved', 'rejected']) assert.equal(canDecide({ status }), true, status);
});

test('the opening greets, then tells the situation in flowing sentences of fixed words', () => {
  const s = callWith({ emergency_type: 'accident', people_count: '2', bleeding: 'yes' }, 'ringing');
  const said = situation(s);
  assert.ok(said.startsWith('السلام علیکم'), said);
  assert.ok(said.includes('یہاں حادثہ ہوا ہے، خون بہت زیادہ بہہ رہا ہے اور وہاں دو لوگ ہیں۔'), said);
  assert.ok(said.endsWith(LINES.plea), said);
  assert.equal(situation(callWith(fire)).includes('یہاں آگ لگی ہے۔'), true); // one fact stays one sentence
});

test('questions fit the emergency, and the AI can only choose from the fixed ones', () => {
  // "Is the attacker near?" is not a question for a fire: it is refused, never put on the phone.
  const burning = callWith({ emergency_type: 'fire' });
  assert.deepEqual(answer(burning, 'attacker_near').say, [LINES.other]);
  assert.equal(burning.pending, null);
  assert.equal(composeReply(burning, { talk: '', facts: [], ask: 'weapon', slot: 'weapon' }).ask, null);
  // In danger it is asked, and the answer is one fixed sentence.
  const danger = callWith({ emergency_type: 'violence', danger_kind: 'robbery' });
  assert.equal(composeReply(danger, { talk: '', facts: [], ask: 'weapon', slot: 'weapon' }).ask, 'weapon');
  assert.deepEqual(tap(danger, 'attacker_near', 'yes').say, [URGENT, FACT.attacker_near.yes]);
  // "Are they being harassed?" is answered by what they tapped, not by "they are in danger".
  assert.equal(
    composeReply(danger, { talk: '', facts: [], ask: null, slot: 'danger_kind' }).say,
    FACT.danger_kind.robbery,
  );

  // The AI's plan: unknown names, other emergencies' questions and repeats are dropped, and two is the most.
  planQuestions(danger, ['weapon', 'fire_kind', 'nonsense', 'weapon', 'safe_place', 'injured', 'floor']);
  assert.deepEqual(danger.plan, ['weapon', 'safe_place']);
  assert.equal(danger.pending, 'weapon');
  planQuestions(danger, 'not a list');
  assert.deepEqual(danger.plan, []);
});

test("the AI's own questions: asked once, told with the question, and never in the way of the operator", () => {
  const s = callWith({ emergency_type: 'violence', danger_kind: 'robbery', attacker_near: 'yes' });
  s.status = 'active';
  nextQuestion(s);
  assert.equal(wantsPlan(s), true); // the screen is free and something is known
  const own = [
    { question: 'کتنے ڈاکو ہیں', icons: ['thief'], answers: 'number', options: [] },
    { question: 'وہ بھاگ جائیں۔ دروازہ بند کریں', icons: [], answers: 'yes_no', options: [] }, // advice: dropped
    {
      question: 'وہ کس طرف گئے؟',
      icons: ['street'],
      answers: 'choice',
      options: [
        { icon: 'left', label: 'بائیں' },
        { icon: 'right', label: 'دائیں' },
      ],
    },
  ];
  planQuestions(s, ['weapon'], own);
  assert.equal(s.pending, 'weapon'); // the ready picture first
  assert.equal(s.message, null);
  tap(s, 'weapon', 'gun');
  assert.deepEqual(s.message.lines, ['کتنے ڈاکو ہیں؟']); // then the AI's own, one at a time
  assert.equal(s.own.length, 1);

  // The operator's question takes the screen and nobody hears "not answered". What the AI meant to ask is
  // dropped, since one of its questions may be this very one: it plans again once this is answered.
  passOn(s, 'گاڑی کا رنگ کیا ہے؟', {
    answers: 'choice',
    options: [
      { icon: '🔴', label: 'سرخ' },
      { icon: '⚪', label: 'سفید' },
    ],
  });
  assert.deepEqual(s.message.lines, ['گاڑی کا رنگ کیا ہے؟']);
  assert.equal(s.message.replaced, undefined);
  assert.deepEqual([s.own, s.asked, wantsPlan(s)], [[], [], false]);
  assert.deepEqual(reply(s, 0), ['انہوں نے بتایا، سرخ۔']);
  assert.equal(wantsPlan(s), true);
  planQuestions(s, [], own);
  assert.deepEqual(s.message.lines, ['کتنے ڈاکو ہیں؟']);

  // An instruction only puts the AI's question aside until it is read.
  passOn(s, 'دروازہ بند رکھیں');
  assert.deepEqual([s.message.lines, s.message.answers], [['دروازہ بند رکھیں'], undefined]);
  readMessage(s);
  assert.deepEqual(s.message.lines, ['کتنے ڈاکو ہیں؟']);

  // Its answer is news, told with the question exactly as the person saw it.
  assert.deepEqual(reply(s, 1), ['میں نے یہ بھی پوچھا، کتنے ڈاکو ہیں؟ انہوں نے بتایا، دو۔']);
  assert.deepEqual(s.message.lines, ['وہ کس طرف گئے؟']);
  assert.deepEqual(reply(s, null), []); // "don't know" to a question nobody is waiting on: nothing to say
  assert.equal(s.message.read, true);

  // Asked again in other words, the operator gets the answer, not a second screen.
  const again = composeReply(s, { talk: '', facts: [], ask: [], slot: 'other', recall: [1, 9] });
  assert.equal(again.say, 'میں نے ان سے پوچھا، گاڑی کا رنگ کیا ہے؟ انہوں نے بتایا، سرخ۔');
  // A new plan never repeats what was asked or answered.
  planQuestions(s, [], [own[0], own[2], { question: 'کیا کوئی زخمی ہوا؟', icons: [], answers: 'yes_no', options: [] }]);
  assert.deepEqual(s.message.lines, ['کیا کوئی زخمی ہوا؟']);
  assert.equal(s.own.length, 0);

  // Two things asked in one breath both reach the phone, in one sentence to the operator.
  const both = composeReply(s, { talk: '', facts: [], ask: ['people_count', 'injured'], slot: 'people_count' });
  assert.deepEqual(both.asks, ['people_count', 'injured']);
  assert.ok(both.say.endsWith('وہاں کتنے لوگ ہیں اور کیا کوئی زخمی ہے۔'), both.say);
});

test('what was answered while the phone rang is told when the operator picks up, and a fire asks nothing extra', () => {
  const first = { patient: 'other', conscious: 'yes', breathing: 'yes', bleeding: 'no' };
  const s = callWith({ emergency_type: 'medical', medical_kind: 'poison', ...first }, 'ringing');
  planQuestions(
    s,
    [],
    [
      {
        question: 'کیا چیز نگلی؟',
        icons: ['poison'],
        answers: 'choice',
        options: [
          { icon: 'pills', label: 'دوا' },
          { icon: 'bleach', label: 'کیمیکل' },
        ],
      },
    ],
  );
  assert.deepEqual(reply(s, 0), []); // nobody is on the line yet
  assert.ok(situation(s).includes('میں نے ان سے پوچھا، کیا چیز نگلی؟ انہوں نے بتایا، دوا۔'));
  assert.ok(intro(s).includes('میں نے ان سے پوچھا، کیا چیز نگلی؟ انہوں نے بتایا، دوا۔'));

  const burning = callWith(fire);
  burning.status = 'ringing';
  planQuestions(burning, [], [{ question: 'کیا دھواں کمرے میں ہے؟', icons: [], answers: 'yes_no', options: [] }]);
  assert.equal(burning.message, null); // getting out comes first
  assert.equal(wantsPlan(burning), false);
  tap(burning, 'trapped', 'yes');
  assert.deepEqual(burning.message.lines, ['کیا دھواں کمرے میں ہے؟']); // stuck inside: now it helps
});

test('answers to several questions are not told in the same words each time', () => {
  const s = callWith({ emergency_type: 'violence' });
  const tell = (question, value) => {
    s.message = { lines: [question], answers: 'yes_no', read: false, from: 'ai' };
    return reply(s, value)[0];
  };
  assert.equal(
    tell('کیا گھر میں بچے موجود ہیں؟', 'no'),
    'میں نے ان سے پوچھا، کیا گھر میں بچے موجود ہیں؟ انہوں نے بتایا، جی نہیں۔',
  );
  assert.equal(tell('کیا دروازہ بند ہے؟', 'yes'), 'میں نے یہ بھی پوچھا، کیا دروازہ بند ہے؟ انہوں نے بتایا، جی ہاں۔');
});
