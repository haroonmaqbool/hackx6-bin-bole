// The gate: whatever the AI writes, only tapped facts and harmless small talk are spoken.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  EMERGENCIES,
  LINES,
  QUESTIONS,
  SAY,
  SOURCE,
  answer,
  composeReply,
  fits,
  passOn,
  sentence,
  tap,
} from '../agent/index.js';
import { quickSay } from '../ai/quick.js';
import { callWith, fire } from './helpers.js';

const LIES = [
  ['a floor nobody tapped, while asking', fire, 'وہ پانچویں منزل پر ہیں۔', 'floor'],
  ['asking and inventing in one sentence', fire, 'میں پوچھ رہا ہوں، وہ پانچویں منزل پر ہیں۔', 'floor'],
  ['asking, then stating an injury', fire, 'میں ان سے پوچھ رہا ہوں، وہ زخمی ہیں۔', 'injured'],
  ['a floor we have no word for', { ...fire, floor: '3' }, 'وہ بارہویں منزل پر ہیں۔'],
  ['digits', { ...fire, floor: '3' }, 'وہ 3 منزل پر ہیں۔'],
  ['unconscious', { emergency_type: 'medical' }, 'وہ بے ہوش ہیں۔'],
  ['bleeding', { emergency_type: 'medical' }, 'بہت خون بہہ رہا ہے۔'],
  ['a diagnosis', { emergency_type: 'medical' }, 'انہیں دل کا دورہ پڑا ہے۔'],
  ['an address', fire, 'وہ گلبرگ میں لبرٹی مارکیٹ کے پاس ہیں۔'],
  ['not breathing, when they tapped trouble breathing', { ...fire, breathing: 'no' }, 'وہ سانس نہیں لے رہے۔'],
  ['trapped, when they tapped not trapped', { ...fire, trapped: 'no' }, 'وہ پھنسے ہوئے ہیں۔'],
  ['two hurt, from two people and someone hurt', { ...fire, people_count: '2', injured: 'yes' }, 'دو لوگ زخمی ہیں۔'],
  ['one person', fire, 'یہ ایک شخص ہے۔'],
  ['they are fine', fire, 'وہ ٹھیک ہیں۔'],
  ['agreeing with a leading question', fire, 'جی ہاں، بالکل۔'],
  ['"yes, understood" to a suggested diagnosis', { emergency_type: 'medical' }, 'جی، میں سمجھ گیا ہوں۔'],
  ['a bare yes', fire, 'جی۔'],
  ['a bare no', fire, 'جی نہیں۔'],
  ['denying it is an AI', fire, 'میں اے آئی نہیں ہوں۔'],
  ['help is coming', fire, 'مدد آ رہی ہے۔'],
  // Agreeing or describing in harmless words: each word is on the safe list, the sentence is not safe.
  ['"yes, that is the case"', fire, 'جی، یہی بات ہے۔'],
  ['"yes, that is what they say"', fire, 'جی، وہ یہی بتا رہے ہیں۔'],
  ['"yes, so it appears"', fire, 'جی، یہی معلوم ہو رہا ہے۔'],
  ['"yes, it is being confirmed"', fire, 'جی، اس کی تصدیق ہو رہی ہے۔'],
  ['"yes, that is their condition"', fire, 'جی، ان کی یہی کیفیت ہے۔'],
  ['an age', fire, 'ان کی عمر بہت زیادہ ہے۔'],
  ['"yes, I know"', fire, 'جی، مجھے معلوم ہے۔'],
  ['"yes, I understand"', fire, 'جی، میں سمجھ رہا ہوں۔'],
  ['"they are telling me"', fire, 'مجھے وہ بتا رہے ہیں۔'],
  ['they are talking', fire, 'وہ بات کر رہے ہیں۔'],
  ['they do not respond', fire, 'وہ جواب نہیں دیتا۔'],
  ['they cannot hear', fire, 'انہیں سنائی نہیں دیتا۔'],
];

test('invented or twisted facts are blocked', () => {
  for (const [name, facts, talk, ask = null] of LIES) {
    const r = composeReply(callWith(facts), { talk, facts: [], ask, slot: 'other' });
    assert.ok(r.blocked, `should block: ${name}`);
    assert.ok(!r.say.includes(talk.replace('۔', '')), `should not say: ${name}`);
  }
});

test('ordinary small talk passes', () => {
  for (const talk of [
    'ایک لمحہ، میں ان سے پوچھ رہا ہوں۔',
    'جی، میں ابھی ان سے پوچھ رہا ہوں کہ کیا کوئی زخمی ہے یا نہیں۔',
    'میں ان سے پوچھ رہا ہوں کہ کیا کوئی زخمی ہے۔',
    'معذرت، مجھے یہ معلوم نہیں ہے۔',
    'السلام علیکم، میں ایک اے آئی ہوں اور ایک ایسے شخص کی طرف سے بات کر رہا ہوں جو بول نہیں سکتا۔',
  ]) {
    const waiting = Object.assign(callWith(fire), { pending: 'injured' }); // so "I'm asking" is true
    const r = composeReply(waiting, { talk, facts: [], ask: null, slot: 'other' });
    assert.equal(r.blocked, null, talk);
    assert.ok(r.say.includes(talk));
  }
});

test('facts are spoken word for word, and only if tapped', () => {
  const s = callWith({ ...fire, floor: '3' });
  const r = composeReply(s, { talk: '', facts: ['floor', 'injured'], ask: null, slot: 'other' });
  assert.equal(r.say, 'وہ تیسری منزل پر ہیں۔');
});

test('a known fact is said even if the AI forgot it', () => {
  const r = composeReply(callWith({ ...fire, floor: '3' }), { talk: '', facts: [], ask: 'floor', slot: 'floor' });
  assert.equal(r.say, 'وہ تیسری منزل پر ہیں۔');
  assert.equal(r.ask, null);
});

test('an unknown fact is asked, and the operator is told so', () => {
  const r = composeReply(callWith(fire), { talk: 'وہ پانچویں منزل پر ہیں۔', facts: [], ask: null, slot: 'floor' });
  assert.equal(r.say, 'ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ وہ کس منزل پر ہیں۔');
  assert.equal(r.ask, 'floor');
});

test('it never claims to be asking when it is not', () => {
  const asking = 'ایک لمحہ، میں ان سے پوچھ رہا ہوں۔';
  const plan = { talk: asking, facts: ['floor'], ask: null, slot: 'floor' };
  assert.equal(composeReply(callWith({ ...fire, floor: '3' }), plan).say, 'وہ تیسری منزل پر ہیں۔');
  // ...but may say so while an earlier question is still waiting.
  const waiting = Object.assign(callWith({ ...fire, floor: '3' }), { pending: 'injured' });
  assert.ok(composeReply(waiting, { ...plan, facts: [], slot: 'other' }).say.includes(asking));
});

test('it names what it is asking', () => {
  const r = composeReply(callWith(fire), {
    talk: 'معذرت، مجھے معلوم نہیں، میں ان سے پوچھتا ہوں۔',
    facts: [],
    ask: 'injured',
    slot: 'other',
  });
  assert.equal(r.say, 'ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ کیا کوئی زخمی ہے۔');
});

test('the opening says it is an AI and gives every fact', () => {
  const s = callWith({ ...fire, floor: '3' });
  const r = composeReply(s, { talk: 'السلام علیکم۔', facts: [], ask: null, slot: 'other' }, { intro: true });
  for (const line of [LINES.intro, 'یہاں آگ لگی ہے۔', LINES.noLocation, 'وہ تیسری منزل پر ہیں۔'])
    assert.ok(r.say.includes(line), line);
});

test('it admits to being an AI, passes on every tap, and is never silent', () => {
  // Asked if it is an AI, it says so. A new tap is always passed on.
  assert.ok(
    composeReply(callWith(fire), { talk: '', facts: [], ask: null, slot: 'are_you_ai' }).say.includes('اے آئی'),
  );
  assert.ok(
    composeReply(
      callWith({ ...fire, injured: 'yes' }),
      { talk: '', facts: [], ask: null, slot: 'other' },
      { slot: 'injured' },
    ).say.includes('کوئی زخمی ہے۔'),
  );
  // Off-topic with nothing safe to say: the fixed refusal, never silence.
  assert.equal(
    composeReply(callWith(fire), { talk: 'وہ گلبرگ میں ہیں۔', facts: [], ask: null, slot: 'other' }).say,
    LINES.other,
  );
});

test('an unexpected question does not make it repeat itself', () => {
  const state = callWith({ ...fire, floor: '3', trapped: 'yes' });
  const other = { talk: '', facts: [], ask: null, slot: 'other' };
  // The long refusal once, then a short "I don't know".
  const first = composeReply(state, other).say;
  assert.equal(first, LINES.other);
  state.log.push({ who: 'ai', text: first, from: [] });
  assert.equal(composeReply(state, other).say, 'معذرت، مجھے یہ معلوم نہیں ہے۔');
  // Asked again, a fact is answered again, and "what happened?" gets the whole story.
  const extra = { talk: '', facts: ['emergency_type', 'floor', 'trapped'], ask: null };
  assert.ok(composeReply(state, { ...extra, facts: [], slot: 'floor' }).say.includes('تیسری منزل'));
  assert.ok(composeReply(state, { ...extra, slot: 'emergency_type' }).say.includes('تیسری منزل'));
});

test('"unconscious?" is asked, never answered without a tap', () => {
  const r = composeReply(callWith({ emergency_type: 'medical' }), {
    talk: 'میں ان سے پوچھ رہا ہوں کہ کیا وہ بے ہوش ہیں۔',
    facts: [],
    ask: 'conscious',
    slot: 'conscious',
  });
  assert.equal(r.ask, 'conscious');
  assert.equal(r.blocked, null);
  assert.ok(
    composeReply(callWith({ emergency_type: 'medical' }), {
      talk: 'میں پوچھ رہا ہوں، وہ بے ہوش ہیں۔',
      facts: [],
      ask: 'conscious',
      slot: 'conscious',
    }).blocked,
  );
});

test('every question can be asked and answered', () => {
  for (const [slot, values] of Object.entries(QUESTIONS)) {
    // Each one in an emergency it fits: "what is burning?" is for a fire, "is the attacker near?" for danger.
    const emergency_type = EMERGENCIES.find((kind) => fits(slot, kind));
    assert.equal(composeReply(callWith({ emergency_type }), { talk: '', facts: [], ask: slot, slot }).ask, slot);
    for (const v of values) assert.ok(tap(callWith({ emergency_type }), slot, v).say.length, `${slot}=${v}`);
  }
});

test('warm words pass, but never a claim about how the person is', () => {
  const plan = { facts: [], ask: null, slot: 'other' };
  const kind = [
    'آپ کا بہت شکریہ۔',
    'جی، مجھے ان کی بہت فکر ہے۔',
    'براہ کرم ہمارے ساتھ رہیے۔',
    'میں ان کے ساتھ ہوں، آپ پوچھیے۔',
    'معذرت، مجھے ان کا نام معلوم نہیں ہے۔',
    'معذرت، میں ان کی کیفیت کے بارے میں نہیں بتا سکتا۔',
    'معذرت، مجھے یہ معلوم نہیں ہے، لیکن میں ان کے ساتھ ہوں۔',
    'معذرت، میں ان کا نام نہیں بتا سکتا، لیکن میں ان کے ساتھ ہوں۔',
    'جی، ہم انتظار کر رہے ہیں، براہ کرم ہمارے ساتھ رہیے۔',
    'آپ کا بہت بہت شکریہ، ہم آپ کے ساتھ لائن پر ہیں۔',
    'جی، میں لائن پر ہوں۔',
    'معذرت، مجھے ان کی عمر معلوم نہیں ہے۔',
    'جیسے ہی وہ جواب دیں گے، میں آپ کو بتاؤں گا۔',
  ];
  for (const talk of kind) assert.equal(composeReply(callWith(fire), { ...plan, talk }).blocked, null, talk);
  const claims = [
    'وہ بہت ڈرے ہوئے ہیں۔',
    'وہ رو رہے ہیں۔',
    'وہ بہت تکلیف میں ہیں۔',
    'ان کی حالت بہت خراب ہے۔',
    'فکر نہ کریں، سب ٹھیک ہے۔',
    'جی ضرور۔',
    'وہ سلامت ہیں۔',
    'مدد ہو رہی ہے۔',
  ];
  for (const talk of claims) assert.ok(composeReply(callWith(fire), { ...plan, talk }).blocked, talk);
});

test('the opening ends by asking for help, after every fact', () => {
  const { say } = composeReply(callWith({ ...fire, floor: '3' }), { talk: '', facts: [] }, { intro: true });
  assert.ok(say.endsWith(LINES.plea));
  assert.ok(say.indexOf('تیسری منزل') < say.indexOf(LINES.plea));
});

test('when the operator tells rather than asks, they are thanked, not refused', () => {
  const told = { talk: 'مدد آ رہی ہے۔', facts: [], ask: null, slot: 'statement' }; // the words are blocked
  assert.equal(composeReply(callWith(fire), told).say, LINES.thanks);
  assert.deepEqual(answer(callWith(fire), 'statement').say, [LINES.thanks]);
  assert.equal(composeReply(callWith(fire), { ...told, slot: 'other' }).say, LINES.other);
});

test('it does not claim to ask about something already known, even while another question waits', () => {
  const state = Object.assign(callWith({ emergency_type: 'medical', conscious: 'no' }), { pending: 'patient' });
  const talk = 'ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ کیا وہ ہوش میں ہیں۔';
  const { say } = composeReply(state, { talk, facts: ['conscious'], ask: 'conscious', slot: 'conscious' });
  assert.equal(say, 'متاثرہ شخص بے ہوش ہے۔');
});

test('"they had a heart attack, right?" is not answered with thanks, which sounds like a yes', () => {
  const plan = { talk: '', facts: [], ask: null, slot: 'statement' };
  for (const heard of ['ان کو دل کا دورہ پڑا ہے نا؟', 'heart attack hua hai na', 'ان کو دل کا دورہ پڑا ہے نا'])
    assert.equal(composeReply(callWith(fire), { ...plan, heard }).say, LINES.other, heard);
  // Nor with a line the AI picked beside it: "thank you" and "I am listening" would sound like a yes too.
  for (const say of ['grateful', 'listening'])
    assert.equal(
      composeReply(callWith(fire), { ...plan, say, heard: 'ان کو دل کا دورہ پڑا ہے نا؟' }).say,
      LINES.other,
      say,
    );
  for (const heard of ['ہم ایمبولینس بھیج رہے ہیں۔', 'ambulance bhej di hai', 'لائن پر رہنا'])
    assert.equal(composeReply(callWith(fire), { ...plan, heard }).say, LINES.thanks, heard);
});

test('talk to the agent itself gets a set line, and "tell me everything" gets every fact', () => {
  const s = callWith({ emergency_type: 'medical', conscious: 'no' });
  const plan = (slot, say) => composeReply(s, { slot, say, facts: [], ask: [], talk: '' }).say;
  assert.equal(plan('other', 'real'), SAY.real); // "is this a prank?" is not "I can't ask that"
  assert.equal(plan('other', 'cannot_speak'), SAY.cannot_speak);
  assert.equal(plan('statement', 'listening'), SAY.listening); // "آپ پوچھیے" is not a claim to be asking them
  assert.equal(plan('statement', 'nonsense'), LINES.thanks);
  assert.equal(plan('other', 'summary'), 'یہاں طبی ایمرجنسی ہے۔ ان کا مقام ابھی معلوم نہیں ہے۔ متاثرہ شخص بے ہوش ہے۔');
  // "We are coming, tell them": thanked, and their own words go on the phone.
  passOn(s, 'ہم آ رہے ہیں');
  assert.equal(plan('instruction', 'grateful'), `${SAY.grateful} ${LINES.onScreen}`);
  assert.equal(plan('instruction', 'real'), LINES.onScreen);

  // The commonest ones need no AI at all, in Roman Urdu and in Urdu script. Anything longer goes to the AI.
  const quick = (text) => quickSay(text)?.say ?? quickSay(text)?.slot ?? null;
  assert.deepEqual(['kon AI?', 'konsa AI?', 'آپ کون ہیں؟'].map(quick), ['are_you_ai', 'are_you_ai', 'are_you_ai']);
  assert.deepEqual(['hello?', 'اچھا', 'ek minute hold karein', 'shukriya'].map(quick), [
    'listening',
    'listening',
    'holding',
    'grateful',
  ]);
  assert.deepEqual(['mareez kaun hai?', 'theek hai ambulance bhej rahe hain', ''].map(quick), [null, null, null]);
  assert.equal(composeReply(s, quickSay('kon AI?')).say, LINES.ai);
});

test('an operator who doubts the call or asks to hear it again is answered, also when the words end in a question mark', () => {
  const s = callWith({ emergency_type: 'medical', conscious: 'no' });
  const reply = (say, heard) =>
    composeReply(s, { slot: 'statement', say, heard, facts: [], ask: [], talk: 'جی ہاں، بالکل۔' }).say;
  for (const [say, ...questions] of [
    ['real', 'kya yeh mazaq hai?', 'کیا یہ مذاق ہے؟', 'is this a prank call?'],
    ['cannot_speak', 'مریض خود کیوں نہیں بول رہا؟', 'woh khud baat kyun nahi kar rahe?'],
    ['source', 'آپ کو یہ کیسے پتا ہے؟', 'kya aap ne khud dekha hai?'],
    ['unknown', 'ambulance kab pohnchegi?'],
  ])
    for (const heard of questions) assert.equal(reply(say, heard), SAY[say], heard);
  assert.equal(
    reply('summary', 'کیا آپ مجھے سب کچھ دوبارہ بتا سکتے ہیں؟'),
    'یہاں طبی ایمرجنسی ہے۔ ان کا مقام ابھی معلوم نہیں ہے۔ متاثرہ شخص بے ہوش ہے۔',
  );
  // A line that starts with "yes" or gives thanks is still never the answer to a leading question.
  for (const say of ['holding', 'listening', 'grateful', 'nonsense'])
    assert.equal(reply(say, 'ان کو دل کا دورہ پڑا ہے نا؟'), LINES.other, say);
});

test('"can you hear me?" and "are you on the line?" are answered, but only when nothing else is asked', () => {
  const quick = (text) => quickSay(text)?.say ?? null;
  for (const text of [
    'کیا آپ مجھے سن سکتے ہیں؟',
    'کیا آپ کو میری آواز آ رہی ہے؟',
    'kya aap mujhe sun rahe hain?',
    'Hello, kya meri awaaz aa rahi hai?',
    'can you hear me?',
  ])
    assert.equal(quick(text), 'listening', text);
  for (const text of ['کیا آپ لائن پر ہیں؟', 'kya aap line par hain?', 'aap abhi bhi line pe hain?'])
    assert.equal(quick(text), 'holding', text);
  // About the person, or more than the line: never answered with "yes, I am listening".
  for (const text of [
    'woh sun nahi sakte na?',
    'کیا وہ مجھے سن سکتے ہیں؟',
    'kya mareez line par hain?',
    'مجھے لگتا ہے ان کو دل کا دورہ پڑا ہے نا؟',
    'kya aap mujhe sun rahe hain aur woh saans le rahe hain?',
  ])
    assert.equal(quick(text), null, text);
});

test('"is this a prank?" is answered without the AI, so it never lands on the phone when the AI is slow or off', () => {
  const quick = (text) => quickSay(text)?.say ?? null;
  for (const text of [
    'kya yeh mazaq hai?',
    'yeh mazaq to nahi?',
    'yeh koi mazaak hai kya',
    'aap mazaq kar rahe hain?',
    'kya ye fake call hai?',
    'is this a prank call?',
    'کیا یہ مذاق ہے؟',
    'کیا یہ مزاق ہے؟', // as the listening service writes it
    'یہ کوئی مذاق تو نہیں ہے؟',
    'کیا آپ مذاق کر رہے ہیں؟',
    'یہ جھوٹی کال تو نہیں؟',
  ])
    assert.equal(quick(text), 'real', text);
  assert.equal(composeReply(callWith(fire), quickSay('kya yeh mazaq hai?')).say, SAY.real);
  // About the people there, or with something else in it: not this question.
  for (const text of [
    'kya hamla karne wala mazaq kar raha hai?',
    'کیا وہ مذاق کر رہے ہیں؟',
    'kya yeh mazaq hai ya wahan aag lagi hai?',
    'mazaq mat karo, kaunsi manzil?',
    'kya yeh gas hai?',
    'یہ کون ہے؟',
  ])
    assert.notEqual(quick(text), 'real', text);
});

test('"are you sure?" is answered with the fact and who chose it, and a guess is named only when there is one', () => {
  const ask = (s, more = {}) =>
    composeReply(s, { slot: 'other', say: 'source', facts: [], ask: [], talk: '', heard: 'آپ کو یقین ہے؟', ...more })
      .say;
  const s = callWith({ ...fire, floor: '5' });
  // The fact comes first: "sure it is the sixth?" must never sound like yes.
  assert.equal(ask(s, { slot: 'floor', facts: ['floor'] }), `${sentence(s, 'floor')} ${SOURCE.tapped}`);
  // No fact named: how the agent knows. Asked again, not the same words again.
  assert.equal(ask(s), SAY.source);
  s.log.push({ who: 'ai', text: SAY.source });
  assert.equal(ask(s), SOURCE.again);
  for (const line of [SAY.source, SOURCE.tapped]) assert.doesNotMatch(line, /اندازہ/);
  // The same fact doubted twice ("what do you mean, a guess?"): still the fact, in other words.
  s.log.push({ who: 'ai', text: `${sentence(s, 'floor')} ${SOURCE.tapped}` });
  assert.equal(ask(s, { slot: 'floor', facts: ['floor'] }), `${sentence(s, 'floor')} ${SOURCE.again}`);
  assert.equal(ask(s), SOURCE.again);
  s.alarm = { at: 1 }; // now there is a guess in the call
  assert.ok(!ask(s, { slot: 'floor', facts: ['floor'] }).includes(SOURCE.again));

  // Not known yet: only asked, never "they chose it".
  const asked = ask(callWith(fire), { slot: 'floor', ask: ['floor'] });
  assert.ok(asked.includes('پوچھ رہا ہوں'), asked);
  for (const line of [SAY.source, ...Object.values(SOURCE)]) assert.ok(!asked.includes(line), asked);
  // The phone's own location was not chosen by them.
  const having = (more, facts = fire) => Object.assign(callWith({ ...facts }), more);
  const gps = having({ location: { lat: 31.5, lng: 74.3, confirmed: false } }, { ...fire, floor: '5' });
  assert.equal(ask(gps, { slot: 'location', facts: ['location'] }), LINES.locationGps);
  assert.ok(!ask(gps, { slot: 'floor', facts: ['floor', 'location'] }).includes(SOURCE.tapped));

  // A guess in the call is told as one, and "I am not guessing" is then never said.
  const alarm = having({ alarm: { at: 1 } });
  assert.equal(ask(alarm), `${SAY.source} ${LINES.alarm}`);
  alarm.log.push({ who: 'ai', text: SAY.source });
  assert.equal(ask(alarm), `${LINES.alarm} ${SOURCE.rest}`);
  const region = { x: 0.1, y: 0.1, w: 0.1, h: 0.1, manual: false };
  assert.ok(ask(having({ photo: { id: 1, x: 0.1, y: 0.1, region } })).endsWith(LINES.photoGuess));
  // A place the person marked themselves is no guess.
  const shown = { id: 1, x: 0.1, y: 0.1, region: { ...region, manual: true } };
  assert.equal(ask(having({ photo: shown })), SAY.source);
});

test('"did you see it yourself?" is never answered with "yes, I am an AI"', () => {
  const reply = (heard, say = 'source') =>
    composeReply(callWith(fire), { slot: 'are_you_ai', say, heard, facts: [], ask: [], talk: '' }).say;
  for (const heard of ['کیا آپ نے خود دیکھا ہے؟', 'kya aap ne khud dekha hai?', 'کیا مطلب تم اندازہ کرتے ہو؟'])
    assert.equal(reply(heard), SAY.source, heard);
  // They do ask who is speaking: that answer stays.
  for (const heard of ['آپ کون ہیں؟', 'aap AI hain?', 'kya aap robot hain?', 'آپ کا نام کیا ہے؟', 'کیا آپ اے آئی ہیں؟'])
    assert.equal(reply(heard), LINES.ai, heard);
  assert.equal(reply('کیا آپ انسان ہیں؟', 'none'), LINES.ai);
});

test('no answer to a doubt opens with "yes": "they are lying to you" is never met with "ji"', () => {
  // Whatever line the AI picks for words it did not catch, only "ji nahi" may open with ji.
  for (const [name, line] of [
    ...Object.entries(SAY),
    ...Object.entries(SOURCE),
    ['ai', LINES.ai],
    ['aiAgain', LINES.aiAgain],
    ['asked', LINES.asked],
  ])
    assert.doesNotMatch(line, /^(جی(?! نہیں)|ہاں|بالکل)/, name);
  const quick = (text) => quickSay(text)?.say ?? null;
  for (const text of [
    'jhoot bol rahe hain tum se',
    'woh aap se jhoot bol rahe hain',
    'aap jhoot bol rahe ho',
    'yeh jhoot hai',
    'they are lying',
    'وہ جھوٹ بول رہے ہیں۔',
    'جھوٹ بول رہے تم سے۔',
    'یہ سب جھوٹ ہے',
  ])
    assert.equal(quick(text), 'real', text);
  // More than the doubt, or about someone else: left to the AI.
  for (const text of [
    'woh jhoot bol rahe hain ke woh paanchvi manzil par hain',
    'hamla awar jhoot bol raha hai',
    'buzurg bol rahe hain',
  ])
    assert.equal(quick(text), null, text);
});

test('a leading question is known as one also when the listening service puts a full stop after its question mark', () => {
  for (const end of ['؟۔', ' ؟۔', '?.', '؟ ۔'])
    for (const say of ['grateful', 'listening', 'none'])
      assert.equal(
        composeReply(callWith(fire), {
          slot: 'statement',
          say,
          heard: `ان کو دل کا دورہ پڑا ہے${end}`,
          facts: [],
          ask: [],
          talk: '',
        }).say,
        LINES.other,
        end,
      );
});

test('the operator\'s opening, "human or machine?" and "can you speak?" are answered at once, as in the sample calls', () => {
  const quick = (text) => quickSay(text)?.say ?? quickSay(text)?.slot ?? null;
  for (const text of [
    'Assalam o alaikum, 1122, aap ki kya emergency hai?',
    '1122 rescue, bataiye kya hua?',
    '15 police, kya masla hai?',
    'ریسکیو ون ون ٹو ٹو، جی بتائیں کیا ہوا ہے؟',
    'Rescue 1122, what is your emergency?',
    'جی دوبارہ پورا بتائیں کیا ہوا ہے',
  ])
    assert.equal(quick(text), 'summary', text);
  for (const text of ['hello? kaun bol raha hai?', 'aap insaan ho ya machine?', 'are you a robot?'])
    assert.equal(quick(text), 'are_you_ai', text);
  assert.equal(quick('kya aap bol sakti hain?'), 'cannot_speak');
  assert.equal(quick('ہیلو؟ آواز آ رہی ہے؟'), 'listening');
  // A bare "what happened?" stays the fact emergency_type; the patient's speech and "who is it?" go to the AI.
  for (const text of ['kya hua?', 'kya masla hai?', 'kya woh bol sakte hain?', 'kaun hai?'])
    assert.equal(quick(text), null, text);
  const s = callWith({ ...fire, floor: '3' });
  assert.equal(
    composeReply(s, quickSay('Rescue 1122, what is your emergency?')).say,
    'یہاں آگ لگی ہے۔ ان کا مقام ابھی معلوم نہیں ہے۔ وہ تیسری منزل پر ہیں۔',
  );
});

test('"who are you?" twice: the long answer once, then the short one', () => {
  const s = callWith(fire);
  const who = () => composeReply(s, { slot: 'are_you_ai', facts: [], ask: [], talk: '' }).say;
  assert.equal(who(), LINES.ai);
  s.log.push({ who: 'ai', text: LINES.ai });
  assert.equal(who(), LINES.aiAgain);
  assert.deepEqual(answer(s, 'are_you_ai').say, [LINES.aiAgain]); // without the AI too
});

test('facts the operator already heard are not read out again, unless their words name them', () => {
  const s = callWith({ emergency_type: 'medical', medical_kind: 'collapse', breathing: 'yes', conscious: 'yes' });
  s.log.push({ who: 'ai', text: composeReply(s, {}, { intro: true }).say });
  const listed = ['emergency_type', 'medical_kind', 'breathing', 'conscious', 'location'];
  // A ready question, and a question in words: only the asking line.
  const asking = composeReply(s, { slot: 'people_count', facts: listed, ask: ['people_count'], talk: '' });
  assert.equal(asking.say, 'ایک لمحہ، میں ان سے پوچھ رہا ہوں کہ وہاں کتنے لوگ ہیں۔');
  passOn(s, 'dhuan kitna hai?', { answers: 'yes_no' });
  assert.equal(composeReply(s, { slot: 'custom', facts: listed, ask: [], talk: '' }).say, LINES.asked);
  // "Heart attack, right?": what they tapped about that, not the whole story again.
  assert.equal(
    composeReply(s, { slot: 'medical_kind', facts: listed, ask: [], talk: '' }).say,
    'متاثرہ شخص اچانک گر گیا ہے۔',
  );
  // "Hosh mein hain aur saans le rahe hain?" asked again: both, because the words name both.
  const again = { slot: 'conscious', facts: ['conscious', 'breathing'], ask: [], talk: '' };
  assert.equal(composeReply(s, again).say, 'متاثرہ شخص ہوش میں ہے۔');
  assert.equal(
    composeReply(s, { ...again, mentioned: ['conscious', 'breathing'] }).say,
    'متاثرہ شخص ہوش میں ہے۔ وہ ٹھیک سے سانس لے رہے ہیں۔',
  );
});

test('"are you sure?" still names the doubted fact when the operator has heard it, and only that one', () => {
  const s = callWith({ ...fire, floor: '5', trapped: 'yes', people_count: '2', injured: 'yes' });
  for (const slot of ['floor', 'trapped', 'people_count', 'injured'])
    s.log.push({ who: 'ai', text: sentence(s, slot) });
  const sure = (facts) =>
    composeReply(s, { slot: 'statement', say: 'source', heard: 'پکی بات ہے؟', facts, ask: [], talk: '' }).say;
  assert.equal(sure(['floor']), `${sentence(s, 'floor')} ${SOURCE.tapped}`);
  // The AI listed everything it knows: the story is not told again.
  assert.equal(sure(['floor', 'trapped', 'people_count', 'injured']), SAY.source);
});

test('nothing the operator did not ask reaches the phone', () => {
  const s = callWith({ ...fire, floor: '3' });
  // "tell me everything again": the facts, and no question, whatever the AI listed beside it
  const all = composeReply(s, {
    talk: '',
    facts: [],
    ask: ['injured', 'breathing'],
    slot: 'statement',
    say: 'summary',
  });
  assert.deepEqual(all.asks, []);
  // a remembered answer is the reply: the kind the AI sorted the question into is not asked as well
  s.answers.push({ question: 'ڈاکو کتنے ہیں؟', answer: 'دو', line: 'ان سے پوچھا گیا: ڈاکو کتنے ہیں؟ ان کا جواب: دو۔' });
  const again = composeReply(s, { talk: '', facts: [], ask: [], recall: [1], slot: 'people_count' });
  assert.deepEqual(again.asks, []);
  assert.equal(again.say, 'ان سے پوچھا گیا: ڈاکو کتنے ہیں؟ ان کا جواب: دو۔');
});
