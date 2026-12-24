// The question book: whatever a dispatcher asks, in Urdu, Roman Urdu or English, is understood without the AI,
// asked with pictures, and answered with a fixed sentence. Then whole calls, from pickup to the last question.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ASKING,
  BASIC,
  FACT,
  LINES,
  PROTOCOL,
  QUESTIONS,
  SCENARIOS,
  answer,
  askUser,
  composeReply,
  followUp,
  handover,
  isUrgent,
  missed,
  nextQuestion,
  passOn,
  screenLine,
  skip,
  suggestions,
  tap,
} from '../agent/index.js';
import { fallbackPlan, quickPlan } from '../ai/quick.js';
import { callWith, fire } from './helpers.js';

const medical = { emergency_type: 'medical' };
// The first pictures are answered, so nothing of the app's own is waiting.
const seen = { ...medical, patient: 'other', conscious: 'yes', bleeding: 'no' };
const accident = { emergency_type: 'accident' };
const violence = { emergency_type: 'violence' };

// What dispatchers say, by the question they mean.
// prettier-ignore
const SAID = {
  emergency_type: ['kya hua hai?', 'کیا ہوا ہے؟', 'What happened?', 'kya masla hai', 'ji bataiye kya emergency hai?', 'کیا ایمرجنسی ہے؟'],
  location: ['aap kahan hain?', 'کہاں پر ہیں؟', 'Where are you?', 'address kya hai?', 'ایڈریس کیا ہے؟', 'mujhe batao kahan par hain'],
  floor: ['kaunsi manzil par hain?', 'کون سی منزل پر ہیں؟', 'Which floor?', 'kitni manzil par hain?', 'کس فلور پر ہیں؟'],
  people_count: ['wahan kitne log hain?', 'کتنے لوگ ہیں؟', 'How many people are there?', 'kitne afrad hain', 'un se poochein kitne log hain', 'kitne bande hain?'],
  injured: ['koi zakhmi hai?', 'کیا کوئی زخمی ہے؟', 'Is anyone injured?', 'is anybody hurt?', 'batao koi zakhmi hai?'],
  trapped: ['koi phansa hua hai?', 'کیا وہ پھنسے ہوئے ہیں؟', 'Are they trapped?', 'kya wo nikal sakte hain?', 'کیا وہ نکل سکتے ہیں؟', 'can they get out?'],
  breathing: ['saans aa rahi hai?', 'کیا سانس لے رہے ہیں؟', 'Is he breathing?', 'saans theek hai?', 'سانس چل رہی ہے؟'],
  bleeding: ['khoon beh raha hai?', 'کیا خون بہہ رہا ہے؟', 'Is there any bleeding?', 'khoon zyada nikal raha hai?'],
  conscious: ['hosh mein hain?', 'کیا وہ ہوش میں ہیں؟', 'Is she conscious?', 'behosh hai kya?', 'is he awake?'],
  patient: ['aap ko ya kisi aur ko?', 'مریض کون ہے؟', 'mareez kaun hai?', 'who needs help?', 'kis ko madad chahiye?'],
  place: ['ghar hai ya dukaan?', 'کس قسم کی جگہ ہے؟', 'kya aap ghar par hain?', 'are you at home?'],
  landmark: ['koi nishani batayein', 'قریب کیا ہے؟', 'aas paas kya hai?', 'any landmark?', 'qareeb kya hai?'],
  door: ['darwaza khula hai?', 'کیا دروازہ بند ہے؟', 'Is the door locked?', 'darwaza band hai kya?'],
  safe_now: ['kya aap mehfooz hain?', 'کیا وہ محفوظ ہیں؟', 'Are you safe?', 'mehfooz jagah par hain?'],
  alone: ['akele hain?', 'کیا وہ اکیلے ہیں؟', 'Are you alone?', 'saath koi hai?', 'ساتھ کون ہے؟', 'koi aur saath hai?'],
  speaker: ['koi aur hai jo baat kar sake?', 'کوئی اور ہے جو بات کر سکے؟', 'Is there someone who can talk?'],
  started: ['kab hua?', 'یہ کب ہوا؟', 'When did it happen?', 'kitni der ho gayi?', 'کتنی دیر سے ہے؟', 'how long has it been?'],
  service: ['ambulance chahiye ya police?', 'کیا پولیس چاہیے؟', 'Do you need an ambulance?', 'kya fire brigade chahiye?'],
  children: ['wahan bachay hain?', 'کیا وہاں بچے ہیں؟', 'Are there any children?', 'bache bhi hain?'],
  hurt_count: ['kitne zakhmi hain?', 'کتنے لوگ زخمی ہیں؟', 'How many are injured?', 'kitne logon ko chot lagi'],
  wound_where: ['zakhm kahan hai?', 'چوٹ کہاں لگی ہے؟', 'Where is the wound?', 'chot kahan lagi hai?', 'khoon kahan se beh raha hai?'],
  can_walk: ['chal sakte hain?', 'کیا وہ چل سکتے ہیں؟', 'Can he walk?', 'khare ho sakte hain?'],
  condition: ['ab tabiyat kaisi hai?', 'اب حالت کیسی ہے؟', 'Is she getting worse?', 'halat kharab ho rahi hai?'],
  fire_here: ['aag lagi hai?', 'کیا آگ لگی ہے؟', 'Is there a fire?', 'aag bhi lagi hai kya?'],
  power: ['bijli band hai?', 'کیا بجلی بند ہے؟', 'Is the electricity off?', 'main switch band hai?'],
  problem: ['kya takleef hai?', 'کیا تکلیف ہے؟', 'What are the symptoms?', "what's the problem?"],
  pain_where: ['dard kahan hai?', 'درد کہاں ہو رہا ہے؟', 'Where is the pain?', 'seene mein dard hai?', 'سینے میں درد ہے؟', 'any chest pain?'],
  pain_level: ['dard kitna hai?', 'درد کتنا ہے؟', 'How bad is the pain?', 'dard zyada hai?'],
  illness: ['koi bimari hai?', 'کیا پہلے سے کوئی بیماری ہے؟', 'Any medical history?', 'sugar ke mareez hain?', 'دل کے مریض ہیں؟', 'is he diabetic?'],
  medicine: ['dawai li hai?', 'کیا دوا لی ہے؟', 'Have they taken any medicine?', 'dawa di hai?'],
  allergy: ['koi allergy hai?', 'کیا الرجی ہے؟', 'Any allergies?'],
  age_group: ['umar kya hai?', 'عمر کتنی ہے؟', 'How old is he?', 'bacha hai ya bara?', 'what is her age?', 'mareez ki umr kitni hai?'],
  gender: ['mard hai ya aurat?', 'مرد ہے یا عورت؟', 'Is it a man or a woman?', 'male or female, which is it?'],
  pregnant: ['hamila hain?', 'کیا وہ حاملہ ہیں؟', 'Is she pregnant?'],
  baby_coming: ['bacha paida ho raha hai?', 'کیا بچہ پیدا ہو رہا ہے؟', 'Is the baby coming?'],
  seizure: ['jhatke lag rahe hain?', 'کیا جھٹکے لگ رہے ہیں؟', 'Is he having a seizure?', 'daura para hai?'],
  moving: ['hil rahe hain?', 'کیا وہ حرکت کر رہے ہیں؟', 'Is he moving?', 'koi harkat hai?'],
  stroke: ['chehra terha hai?', 'کیا فالج ہے؟', 'Is his face drooping?', 'falij hua hai?'],
  choking: ['gale mein kuch phansa hai?', 'کیا گلے میں کچھ پھنسا ہے؟', 'Is she choking?'],
  blue: ['hont neelay hain?', 'کیا ہونٹ نیلے ہیں؟', 'Are the lips blue?'],
  vomiting: ['ulti ho rahi hai?', 'کیا الٹی آ رہی ہے؟', 'Is he vomiting?'],
  fever: ['bukhar hai?', 'کیا بخار ہے؟', 'Is there a fever?'],
  swallowed: ['kya khaya hai?', 'کیا زہر پیا ہے؟', 'Is it poison?', 'zeher khaya hai kya?'],
  bitten: ['saanp ne kaata hai?', 'کیا سانپ نے کاٹا ہے؟', 'Was it a snake bite?', 'kutte ne kaata?'],
  shock: ['current laga hai?', 'کیا کرنٹ لگا ہے؟', 'Is it an electric shock?'],
  in_water: ['pani mein hai?', 'کیا وہ پانی میں ہے؟', 'Is he drowning?', 'doob raha hai?'],
  burned: ['koi jala hai?', 'کیا کوئی جلا ہے؟', 'Does he have burns?', 'is anyone burnt?'],
  broken: ['haddi tooti hai?', 'کیا ہڈی ٹوٹی ہے؟', 'Is anything broken?', 'fracture hai?'],
  cpr: ['koi CPR kar sakta hai?', 'کیا کوئی سی پی آر جانتا ہے؟', 'Does anyone know CPR?'],
  fire_where: ['aag kis cheez mein lagi hai?', 'آگ کس چیز میں لگی ہے؟', 'What is on fire?', 'kis kamre mein aag hai?'],
  fire_cause: ['aag kaise lagi?', 'آگ کیسے لگی؟', 'How did the fire start?'],
  fire_size: ['aag kitni bari hai?', 'کیا آگ پھیل رہی ہے؟', 'How big is it?', 'aag bujh gayi?', 'is it spreading?'],
  smoke: ['dhuan hai?', 'کیا دھواں ہے؟', 'Is there smoke?', 'dhuwan nazar aa raha hai?'],
  got_out: ['bahar aa gaye hain?', 'کیا وہ باہر آ گئے ہیں؟', 'Are you outside?', 'are they still inside?'],
  others_inside: ['andar koi hai?', 'کیا اندر کوئی اور ہے؟', 'Is anyone inside?', 'koi aur andar hai?'],
  exit_clear: ['rasta khula hai?', 'کیا راستہ کھلا ہے؟', 'Is there a way out?', 'seerhiyan theek hain?'],
  window: ['khirki hai?', 'کیا کوئی کھڑکی ہے؟', 'Is there a window?'],
  roof: ['chhat par ja sakte hain?', 'کیا چھت پر جا سکتے ہیں؟', 'Can they reach the roof?'],
  storeys: ['building kitni manzil ki hai?', 'عمارت کتنی منزل کی ہے؟', 'How many floors does it have?'],
  gas: ['gas ki boo aa rahi hai?', 'کیا گیس کی بو ہے؟', 'Is there a gas leak?'],
  cylinder: ['cylinder para hai?', 'کیا سلنڈر ہے؟', 'Is there a cylinder?', 'gas cylinder hai wahan?'],
  crash_type: ['kaisa accident hai?', 'حادثہ کیسا ہے؟', 'What kind of accident is it?', 'gaari thi ya bike hai?'],
  vehicles_count: ['kitni gaariyan hain?', 'کتنی گاڑیاں ہیں؟', 'How many cars?'],
  under_vehicle: ['gaari ke neeche koi hai?', 'کیا کوئی گاڑی کے نیچے ہے؟', 'Is anyone under the car?'],
  vehicle_fire: ['gaari mein aag lagi hai?', 'کیا گاڑی میں آگ لگی ہے؟', 'Is the car on fire?'],
  fuel: ['petrol leak ho raha hai?', 'کیا پیٹرول بہہ رہا ہے؟', 'Is there a fuel leak?'],
  overturned: ['gaari ulat gayi hai?', 'کیا گاڑی الٹ گئی ہے؟', 'Has it overturned?'],
  on_road: ['zakhmi sadak par hai?', 'کیا وہ سڑک پر ہے؟', 'Is he on the road?'],
  road_blocked: ['road band hai?', 'کیا سڑک بند ہے؟', 'Is there traffic?', 'traffic jam hai?'],
  driver_fled: ['driver bhaag gaya hai?', 'کیا ڈرائیور بھاگ گیا ہے؟', 'Was it a hit and run?'],
  vehicle_colour: ['gaari ka rang kya hai?', 'گاڑی کا رنگ کیا ہے؟', 'What colour is the car?'],
  threat: ['kis tarah ka khatra hai?', 'کیا ڈاکو ہیں؟', 'What kind of danger is it?', 'daku hain?'],
  weapon: ['hathiyar hai?', 'کیا اس کے پاس بندوق ہے؟', 'Does he have a gun?', 'chaku hai uske paas?', 'any weapons?'],
  shot: ['goli lagi hai?', 'کیا گولی لگی ہے؟', 'Has anyone been shot?'],
  attacker_count: ['hamla awar kitne hain?', 'کتنے حملہ آور ہیں؟', 'How many attackers?', 'kitne daku hain?'],
  attacker_where: ['hamla awar kahan hai?', 'حملہ آور کہاں ہے؟', 'Where is the attacker?', 'daku chala gaya hai?'],
  attacker_known: ['jaante hain usko?', 'کیا وہ اسے جانتے ہیں؟', 'Do you know him?', 'shohar hai kya?'],
  attacker_vehicle: ['kis cheez par hai wo?', 'وہ کس سواری پر ہے؟', 'Is the attacker on foot?'],
  hiding: ['chupe hue hain?', 'کیا وہ چھپے ہوئے ہیں؟', 'Are you hiding?'],
};

test('every question a dispatcher asks is understood without the AI, however it is said', () => {
  assert.deepEqual(
    Object.keys(QUESTIONS).filter((slot) => !SAID[slot]),
    [],
  ); // no question goes untested
  const wrong = [];
  for (const [slot, phrases] of Object.entries(SAID))
    for (const said of phrases) {
      const got = quickPlan(said);
      if (got?.slot !== slot || got.also) wrong.push(`${said} -> ${JSON.stringify(got)}, not ${slot}`);
    }
  assert.deepEqual(wrong, []);
});

test('several questions in one breath are all asked, one after another, and none is lost', () => {
  const both = {
    'kitne log hain aur kaunsi manzil par hain?': ['people_count', 'floor'],
    'کتنے لوگ ہیں اور کیا کوئی زخمی ہے؟': ['people_count', 'injured'],
    'Is he breathing and is he conscious?': ['breathing', 'conscious'],
    'hosh mein hai? saans le raha hai? khoon beh raha hai?': ['conscious', 'breathing', 'bleeding'],
    'theek hai, aur hathiyar hai?': ['weapon'],
    'main ambulance bhej raha hoon, kaunsi manzil par hain?': ['floor'],
  };
  for (const [said, slots] of Object.entries(both)) {
    const { slot, also = [] } = quickPlan(said);
    assert.deepEqual([slot, ...also], slots, said);
  }
  const s = callWith({ ...medical, breathing: 'yes' });
  const plan = quickPlan('hosh mein hai? saans le raha hai? khoon beh raha hai?');
  const { say, asks } = composeReply(s, { talk: '', facts: [], ask: null, ...plan });
  assert.ok(say.startsWith(FACT.breathing.yes) && say.includes(ASKING.conscious) && say.includes(ASKING.bleeding), say);
  for (const slot of asks) askUser(s, slot);
  assert.equal(s.pending, 'conscious');
  tap(s, 'conscious', 'yes');
  assert.equal(s.pending, 'bleeding');
  // With two waiting, "no answer" says which one it was.
  const two = callWith(fire);
  askUser(two, 'floor');
  askUser(two, 'smoke');
  assert.ok(skip(two)[0].includes(ASKING.floor));
  assert.deepEqual(skip(two), [LINES.noAnswer]);
});

test('talk about the call itself has an answer too', () => {
  const said = {
    still_there: ['hello?', 'ہیلو', 'aap line par hain?', 'are you there?', 'sun rahe hain?', 'آواز آ رہی ہے؟'],
    any_answer: ['jawab aaya?', 'کوئی جواب ملا؟', 'unhon ne kya kaha?', 'did they answer?'],
    repeat_that: ['dobara batayein', 'دوبارہ بتائیں', 'phir se bolein', 'say that again', 'repeat please'],
    summary: ['ab tak kya pata chala?', 'پوری تفصیل بتائیں', 'sab kuch batao', 'give me a summary'],
    speak_to_them: ['un se baat karwao', 'ان سے بات کروائیں', 'can i talk to him?', 'phone unko do'],
    sure: ['ye mazaq to nahi?', 'کیا یہ مذاق ہے؟', 'are you sure?', 'is this a prank?'],
    are_you_ai: ['aap kaun hain?', 'آپ کون ہیں؟', 'are you a robot?', 'kaun bol raha hai?', 'who is this?'],
    personal: [
      'naam kya hai?',
      'ان کا نام کیا ہے؟',
      'what is his name?',
      'phone number kya hai?',
      'gaari ka number kya hai?',
      'گاڑی کا نمبر کیا ہے؟',
    ],
    language: ['english bol sakte ho?', 'do you speak English?', 'پنجابی آتی ہے؟'],
    statement: [
      'ok',
      'theek hai, shukriya',
      'ٹھیک ہے',
      'ambulance bhej rahe hain',
      'ایمبولینس راستے میں ہے',
      'help is on the way',
    ],
  };
  const wrong = [];
  for (const [slot, phrases] of Object.entries(said))
    for (const phrase of phrases) {
      const got = quickPlan(phrase)?.slot;
      if (got !== slot) wrong.push(`${phrase} -> ${got}, not ${slot}`);
      const s = callWith(medical);
      s.log.push({ who: 'ai', text: LINES.plea });
      const { say, ask } = composeReply(s, { talk: '', facts: [], slot });
      assert.ok(say && say !== LINES.other && ask === null, slot);
      assert.ok(answer(callWith(medical), slot).say[0], slot); // the fixed mode answers too
    }
  assert.deepEqual(wrong, []);
  const waiting = callWith(medical);
  askUser(waiting, 'floor');
  assert.equal(composeReply(waiting, { slot: 'any_answer' }).say, LINES.stillWaiting);
  const known = callWith({ ...medical, conscious: 'no', age_group: 'child' });
  const { say } = composeReply(known, { slot: 'summary' });
  assert.ok(say.startsWith(FACT.conscious.no) && say.includes(FACT.age_group.child) && say.includes(LINES.noLocation));
});

test('words that sound like a question in the book, and are not, go to the AI', () => {
  for (const said of [
    'کیا گولی چلی ہے؟', // a shot was fired, not "took a pill"
    'kya gaari chal sakti hai?', // the car, not the person
    'kitni der mein pohanchein?',
    'aag ground floor par hai ya upar?',
    'kya aap police station ke paas hain?',
    'is the fire near them?',
    'kya un ke paas pani hai?',
    'kya wo mar gaya hai?',
  ])
    assert.equal(quickPlan(said), null, said);
  assert.equal(quickPlan('aap ke ghar mein kitne log hain').slot, 'people_count');
});

test('an order for the person is never mistaken for a question', () => {
  const orders = [
    'unko bolo darwaza band karein',
    'انہیں بولو باہر آ جائیں',
    'ان کو بتائیں کہ کھڑکی کھولیں',
    'zakhm par kapra dabao',
    'tell them to stay calm',
    'tell him to get out of the building',
    'ask her to open the door',
    'keep pressing on the wound',
  ];
  for (const said of orders) {
    assert.equal(quickPlan(said), null, said); // left to the AI, which adds pictures
    assert.deepEqual(fallbackPlan(said), { slot: 'instruction' }, said);
  }
});

test('when the AI is down, a new question still reaches the phone', () => {
  assert.deepEqual(fallbackPlan('kya parosi ghar mein maujood hain?')?.slot !== undefined, true);
  assert.deepEqual(fallbackPlan('کیا پڑوسی کو پتا ہے؟'), { slot: 'custom' });
  assert.deepEqual(fallbackPlan('kya kutta bandha hua hai?'), { slot: 'custom' });
  assert.equal(fallbackPlan('asdf qwer'), null); // truly not understood: "please repeat"
  assert.equal(fallbackPlan(''), null);
});

test('"what happened?" tells the kind of emergency and asks for the detail', () => {
  const detail = { medical: 'problem', accident: 'crash_type', fire: 'fire_where', violence: 'threat' };
  for (const [kind, slot] of Object.entries(detail)) {
    const s = callWith({ emergency_type: kind });
    const first = composeReply(s, { talk: '', facts: [], slot: 'emergency_type' });
    assert.ok(first.say.startsWith(FACT.emergency_type[kind]) && first.say.includes(ASKING[slot]), kind);
    assert.equal(first.ask, slot);
    const value = QUESTIONS[slot][0];
    tap(s, slot, value);
    const then = composeReply(s, { talk: '', facts: [], slot: 'emergency_type' });
    assert.equal(then.say, `${FACT.emergency_type[kind]} ${FACT[slot][value]}`);
    assert.equal(then.ask, null);
  }
});

test('"is he still breathing?" asks again, and the old answer stands until a new one', () => {
  const s = callWith({ ...seen, breathing: 'yes', age_group: 'adult' });
  const plan = quickPlan('kya ab bhi saans le raha hai?');
  assert.equal(plan.recheck, true);
  const { say, ask } = composeReply(s, { talk: '', facts: [], ...plan });
  assert.ok(say.startsWith(`${LINES.earlier} ${FACT.breathing.yes}`) && say.includes(ASKING.breathing), say);
  askUser(s, ask);
  assert.equal(s.pending, 'breathing');
  assert.equal(s.facts.breathing, 'yes');
  const { say: told } = tap(s, 'breathing', 'no');
  assert.deepEqual(told, [FACT.breathing.no]);
  assert.equal(s.pending, null);
  // The same answer again is still told, and no answer leaves the old one.
  askUser(s, 'breathing');
  assert.deepEqual(tap(s, 'breathing', 'no').say, [FACT.breathing.no]);
  askUser(s, 'breathing');
  assert.deepEqual(skip(s), [LINES.noAnswer]);
  assert.equal(s.facts.breathing, 'no');
  // Someone's age does not change during a call.
  assert.equal(composeReply(s, { talk: '', facts: [], slot: 'age_group', recheck: true }).ask, null);
});

test('answers raise the next questions, and different answers raise different ones', () => {
  const next = (facts, status) => {
    const s = callWith(facts, status);
    return followUp(s) ? s.pending : null;
  };
  assert.equal(next({ ...medical, problem: 'chest' }), 'breathing');
  assert.equal(next({ ...medical, problem: 'poison' }), 'swallowed');
  assert.equal(next({ ...medical, problem: 'birth' }), 'baby_coming');
  assert.equal(next({ ...accident, crash_type: 'walker' }), 'driver_fled');
  assert.equal(next({ ...accident, crash_type: 'fall' }), 'wound_where');
  assert.equal(next({ ...fire, trapped: 'yes' }), 'smoke');
  assert.equal(next({ ...violence, attacker_where: 'gone' }), 'injured');
  // Nothing while the first pictures are being answered, and nothing for someone running or hiding.
  assert.equal(next({ ...medical, problem: 'chest' }, 'preparing'), null);
  assert.equal(next({ ...fire, floor: '2' }), null);
  assert.equal(next({ ...violence, threat: 'robbery' }), null);
  // Someone tapping pictures for themselves is awake.
  assert.notEqual(next({ ...medical, patient: 'me', problem: 'faint' }), 'conscious');
});

test("follow-ups stop by themselves, and give way to the operator's question", () => {
  const s = callWith({ ...seen, breathing: 'yes', problem: 'chest' });
  assert.ok(followUp(s));
  const waiting = s.pending;
  askUser(s, 'floor');
  assert.equal(s.pending, 'floor'); // the operator's question is on the screen at once
  tap(s, 'floor', '2');
  assert.ok(followUp(s));
  assert.equal(s.pending, waiting); // and the follow-up comes back
  // One that ran out of time ends them.
  missed(s);
  skip(s);
  assert.equal(followUp(s), false);
  // Never more than a few, whatever is answered.
  const long = callWith({ ...accident, people_count: '2', conscious: 'yes', bleeding: 'no', trapped: 'no' });
  let count = 0;
  while (followUp(long) && count < 50) {
    count++;
    tap(long, long.pending, QUESTIONS[long.pending][0]);
  }
  assert.ok(count > 2 && count <= 6, String(count));
  // None behind a message the user has not read.
  const reading = callWith({ ...medical, problem: 'chest' });
  passOn(reading, 'zakhm dabayein');
  assert.equal(followUp(reading), false);
});

test('two answers that cannot both be true: the newer one stands', () => {
  const s = callWith({ ...fire, trapped: 'yes' });
  tap(s, 'got_out', 'yes');
  assert.equal(s.facts.trapped, undefined);
  assert.ok(!screenLine(s).icons.includes('door')); // already out: no "get out"
  tap(s, 'trapped', 'yes');
  assert.equal(s.facts.got_out, undefined);
});

test('the desk always offers a next question, and never one already answered', () => {
  for (const kind of Object.keys(PROTOCOL)) {
    const s = callWith({ emergency_type: kind });
    for (let turn = 0; turn < 12; turn++) {
      const offered = suggestions(s);
      assert.ok(offered.length, `${kind} has nothing left after ${turn}`);
      for (const { slot, text } of offered) {
        assert.equal(s.facts[slot], undefined, slot);
        assert.equal(text, `${ASKING[slot]}؟`);
      }
      askUser(s, offered[0].slot);
      tap(s, s.pending, QUESTIONS[s.pending][0]);
    }
    assert.deepEqual(suggestions(callWith({ emergency_type: kind }, 'ringing')), []);
  }
  assert.ok(suggestions(callWith({ ...violence, threat: 'robbery' })).some(({ slot }) => slot === 'weapon'));
});

test('every question in the book is complete, and its own words lead back to it', () => {
  const tooNew =
    /[\u{1fa74}-\u{1fa77}\u{1fa7b}-\u{1fa7f}\u{1fa83}-\u{1fa8f}\u{1fa96}-\u{1faff}\u{1f90c}\u{1f972}\u{1f977}\u{1f978}\u{1f979}]/u; // after 2019: blank on older phones
  for (const [slot, { label, ask, icon, hint, answers, urgent = [] }] of Object.entries(SCENARIOS)) {
    assert.doesNotMatch([icon, ...Object.values(answers).map(([emoji]) => emoji)].join(), tooNew, slot);
    assert.ok(label && ask && icon && hint && !BASIC.includes(slot), slot);
    assert.ok(Object.keys(answers).length >= 2 && Object.keys(answers).length <= 8, slot);
    for (const [value, [emoji, word, line, english]] of Object.entries(answers)) {
      assert.ok(emoji && word && english && line.endsWith('۔') && !line.slice(0, -1).includes('۔'), `${slot}=${value}`);
    }
    for (const value of urgent) assert.ok(isUrgent(slot, value) && answers[value], `${slot}=${value}`);
    // Everything tapped has a name on the crew card.
    const s = callWith({ ...medical, [slot]: Object.keys(answers)[0] });
    assert.equal(handover(s, 0).confirmed[0].label, label);
  }
});

// Whole calls, as a judge might run them: [what the operator says, what the person taps for each question].
// prettier-ignore
const CALLS = {
  'heart attack at home': [medical, [
    ['kya hua hai?', { problem: 'chest' }],
    ['mareez ki umar kya hai aur hosh mein hai?', { age_group: 'elderly', conscious: 'yes' }],
    ['saans theek hai?', { breathing: 'no' }],
    ['pehle se koi bimari hai?', { illness: 'heart' }],
    ['dawai li hai?', { medicine: 'no' }],
    ['darwaza khula hai?', { door: 'locked' }],
    ['ab saans kaisi hai?', { breathing: 'yes' }],
  ]],
  'a child who swallowed something': [medical, [
    ['کیا تکلیف ہے؟', { problem: 'poison' }],
    ['کیا کھایا ہے؟', { swallowed: 'pills' }],
    ['یہ کب ہوا؟', { started: 'now' }],
    ['عمر کتنی ہے؟', { age_group: 'child' }],
    ['کیا الٹی آ رہی ہے؟', { vomiting: 'yes' }],
  ]],
  'trapped by a fire': [fire, [
    ['Where are you?', {}],
    ['Which floor?', { floor: '3' }],
    ['can they get out?', { trapped: 'yes' }],
    ['Is there smoke and is there a window?', { smoke: 'yes', window: 'yes' }],
    ['Is anyone inside?', { others_inside: 'yes' }],
    ['aag kaise lagi?', { fire_cause: 'gas' }],
  ]],
  'motorcycle crash': [accident, [
    ['kaisa accident hai?', { crash_type: 'bike' }],
    ['kitne zakhmi hain?', { hurt_count: '2' }],
    ['chot kahan lagi hai?', { wound_where: 'head' }],
    ['driver bhaag gaya hai?', { driver_fled: 'yes' }],
    ['gaari ka rang kya hai?', { vehicle_colour: 'white' }],
    ['road band hai?', { road_blocked: 'no' }],
  ]],
  'someone in the house': [violence, [
    ['kis tarah ka khatra hai?', { threat: 'robbery' }],
    ['kitne daku hain aur hathiyar hai?', { attacker_count: '2', weapon: 'gun' }],
    ['daku kahan hain?', { attacker_where: 'inside' }],
    ['chupe hue hain?', { hiding: 'yes' }],
    ['darwaza band hai?', { door: 'locked' }],
  ]],
};

for (const [name, [facts, turns]] of Object.entries(CALLS)) {
  test(`a whole call: ${name}`, () => {
    const s = callWith({ ...facts });
    nextQuestion(s);
    for (const [said, taps] of turns) {
      const plan = quickPlan(said);
      assert.ok(plan, said);
      const { asks, say } = composeReply(s, { talk: '', facts: [], ask: null, ...plan });
      assert.deepEqual([...asks].sort(), Object.keys(taps).sort(), said);
      assert.ok(say && say !== LINES.other, said);
      for (const slot of asks) askUser(s, slot);
      const spoken = [];
      for (let i = 0; i < 20 && s.asks.length; i++) {
        const slot = s.pending;
        const { say: told } = slot in taps ? tap(s, slot, taps[slot]) : { say: skip(s) };
        spoken.push(...told);
      }
      for (const [slot, value] of Object.entries(taps))
        assert.ok(spoken.includes(FACT[slot][value]), `${said}: ${slot}`);
      followUp(s);
    }
  });
}
