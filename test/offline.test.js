// With no AI at all: whatever a dispatcher asks, in Urdu, Roman Urdu or English, still reaches the phone as the
// right pictures, the desk still offers what to ask next, and the app still chooses its own follow-ups.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ASKING,
  BOOK,
  FACT,
  LEADS_TO,
  LINES,
  QUESTIONS,
  SAY,
  USUAL,
  askFromBook,
  askUser,
  cleanShow,
  composeReply,
  nextFromBook,
  planQuestions,
  reply,
  screenOf,
  skip,
  suggestions,
  tap,
} from '../agent/index.js';
import { meantForThem, offlinePlan } from '../ai/offline.js';
import { callWith, fire } from './helpers.js';

const medical = { emergency_type: 'medical' };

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
  attacker_near: ['wo shakhs abhi wahan hai?', 'کیا وہ شخص ابھی قریب ہے؟', 'Is the attacker near you?'],
  bleeding: ['khoon beh raha hai?', 'کیا خون بہہ رہا ہے؟', 'Is there any bleeding?', 'khoon zyada nikal raha hai?'],
  conscious: ['hosh mein hain?', 'کیا وہ ہوش میں ہیں؟', 'Is she conscious?', 'behosh hai kya?', 'is he awake?'],
  patient: ['aap ko ya kisi aur ko?', 'مریض کون ہے؟', 'mareez kaun hai?', 'who needs help?', 'kis ko madad chahiye?'],
  place: ['ghar hai ya dukaan?', 'کس قسم کی جگہ ہے؟', 'kya aap ghar par hain?', 'are you at home?'],
  landmark: ['koi nishani batayein', 'قریب کیا ہے؟', 'aas paas kya hai?', 'any landmark?', 'qareeb kya hai?'],
  door: ['darwaza khula hai?', 'کیا دروازہ بند ہے؟', 'Is the door locked?', 'darwaza band hai kya?'],
  safe_place: ['kya aap mehfooz hain?', 'کیا وہ محفوظ ہیں؟', 'Are you safe?', 'mehfooz jagah par hain?'],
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
  medical_kind: ['kya takleef hai?', 'کیا تکلیف ہے؟', 'What are the symptoms?', "what's the problem?"],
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
  fire_kind: ['aag kis cheez mein lagi hai?', 'آگ کس چیز میں لگی ہے؟', 'What is on fire?', 'kis kamre mein aag hai?'],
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
  accident_kind: ['kaisa accident hai?', 'حادثہ کیسا ہے؟', 'What kind of accident is it?', 'gaari thi ya bike hai?'],
  vehicles_count: ['kitni gaariyan hain?', 'کتنی گاڑیاں ہیں؟', 'How many cars?'],
  under_vehicle: ['gaari ke neeche koi hai?', 'کیا کوئی گاڑی کے نیچے ہے؟', 'Is anyone under the car?'],
  vehicle_fire: ['gaari mein aag lagi hai?', 'کیا گاڑی میں آگ لگی ہے؟', 'Is the car on fire?'],
  fuel: ['petrol leak ho raha hai?', 'کیا پیٹرول بہہ رہا ہے؟', 'Is there a fuel leak?'],
  overturned: ['gaari ulat gayi hai?', 'کیا گاڑی الٹ گئی ہے؟', 'Has it overturned?'],
  on_road: ['zakhmi sadak par hai?', 'کیا وہ سڑک پر ہے؟', 'Is he on the road?'],
  road_blocked: ['road band hai?', 'کیا سڑک بند ہے؟', 'Is there traffic?', 'traffic jam hai?'],
  driver_fled: ['driver bhaag gaya hai?', 'کیا ڈرائیور بھاگ گیا ہے؟', 'Was it a hit and run?'],
  vehicle_colour: ['gaari ka rang kya hai?', 'گاڑی کا رنگ کیا ہے؟', 'What colour is the car?'],
  danger_kind: ['kis tarah ka khatra hai?', 'کیا ڈاکو ہیں؟', 'What kind of danger is it?', 'daku hain?'],
  weapon: ['hathiyar hai?', 'کیا اس کے پاس بندوق ہے؟', 'Does he have a gun?', 'chaku hai uske paas?', 'any weapons?'],
  shot: ['goli lagi hai?', 'کیا گولی لگی ہے؟', 'Has anyone been shot?'],
  attacker_count: ['hamla awar kitne hain?', 'کتنے حملہ آور ہیں؟', 'How many attackers?', 'kitne daku hain?'],
  attacker_where: ['hamla awar kahan hai?', 'حملہ آور کہاں ہے؟', 'Where is the attacker?', 'daku chala gaya hai?'],
  attacker_known: ['jaante hain usko?', 'کیا وہ اسے جانتے ہیں؟', 'Do you know him?', 'shohar hai kya?'],
  attacker_vehicle: ['kis cheez par hai wo?', 'وہ کس سواری پر ہے؟', 'Is the attacker on foot?'],
  hiding: ['chupe hue hain?', 'کیا وہ چھپے ہوئے ہیں؟', 'Are you hiding?'],
};

const asked = (plan) => [...plan.ask, ...plan.book];

test('every question a dispatcher asks is understood without the AI, however it is said', () => {
  assert.deepEqual(
    [...Object.keys(QUESTIONS), ...Object.keys(BOOK)].filter((slot) => !SAID[slot]),
    [],
  ); // no question goes untested
  const wrong = [];
  for (const [slot, phrases] of Object.entries(SAID))
    for (const said of phrases) {
      const got = asked(offlinePlan(said));
      if (got.join() !== slot) wrong.push(`${said} -> ${got}, not ${slot}`);
    }
  assert.deepEqual(wrong, []);
});

test('several questions in one breath are all asked', () => {
  const both = {
    'kitne log hain aur kaunsi manzil par hain?': ['people_count', 'floor'],
    'کتنے لوگ ہیں اور کیا کوئی زخمی ہے؟': ['people_count', 'injured'],
    'hosh mein hai? saans le raha hai? khoon beh raha hai?': ['conscious', 'breathing', 'bleeding'],
    'theek hai, aur hathiyar hai?': ['weapon'],
    'main ambulance bhej raha hoon, kaunsi manzil par hain?': ['floor'],
    'dhuan hai aur khirki hai?': ['smoke', 'window'],
  };
  for (const [said, slots] of Object.entries(both)) assert.deepEqual(asked(offlinePlan(said)), slots, said);
  // Two of the book's own: one on the phone now, the other when the screen is free.
  const s = callWith({ ...fire, trapped: 'yes' });
  askFromBook(s, ['smoke', 'window'], 'dhuan hai aur khirki hai?');
  assert.deepEqual(s.message.lines, [BOOK.smoke.question]);
  assert.equal(reply(s, 'yes').length, 1);
  assert.deepEqual(s.message.lines, [BOOK.window.question]);
});

test('talk about the call itself gets its own line', () => {
  const said = {
    listening: ['hello?', 'aap line par hain?', 'are you there?', 'theek hai'],
    summary: ['jawab aaya?', 'dobara batayein', 'پوری تفصیل بتائیں', 'give me a summary'],
    cannot_speak: ['un se baat karwao', 'ان سے بات کروائیں', 'can i talk to him?'],
    real: ['ye mazaq to nahi?', 'کیا یہ مذاق ہے؟', 'is this a prank?'],
    cannot_ask: ['naam kya hai?', 'ان کا نام کیا ہے؟', 'gaari ka number kya hai?'],
    language: ['english bol sakte ho?', 'do you speak English?'],
    grateful: ['ambulance bhej rahe hain', 'ایمبولینس راستے میں ہے', 'theek hai, shukriya'],
    holding: ['ek minute hold karein'],
    patience: ['itni der kyun lag rahi hai?', 'jaldi bolo', 'kya bakwas hai'],
    goodbye: ['allah hafiz'],
  };
  for (const [say, phrases] of Object.entries(said))
    for (const phrase of phrases) assert.equal(offlinePlan(phrase).say, say, phrase);
  assert.equal(offlinePlan('aap kaun hain?').slot, 'are_you_ai');
  assert.equal(offlinePlan('ایمبولینس راستے میں ہے').slot, 'instruction'); // news for the person too
  for (const phrase of [
    'unko bolo darwaza band karein',
    'zakhm par kapra dabao',
    'tell them to stay calm',
    'asdf qwer',
  ])
    assert.equal(offlinePlan(phrase).slot, null, phrase); // their own words go to the phone
  assert.ok(composeReply(callWith(medical), offlinePlan('naam kya hai?')).say.includes(SAY.cannot_ask));
});

test('"is he still breathing?" asks again, and the old answer stands until a new one', () => {
  const s = callWith({
    ...medical,
    medical_kind: 'chest',
    patient: 'other',
    conscious: 'yes',
    bleeding: 'no',
    breathing: 'yes',
  });
  const plan = offlinePlan('kya ab bhi saans le raha hai?');
  const { say, asks } = composeReply(s, plan);
  assert.ok(say.startsWith(`${LINES.earlier} ${FACT.breathing.yes}`) && say.includes(ASKING.breathing), say);
  assert.deepEqual(asks, ['breathing']);
  askUser(s, 'breathing');
  assert.equal(s.pending, 'breathing');
  assert.equal(s.facts.breathing, 'yes');
  assert.deepEqual(tap(s, 'breathing', 'no').say, [FACT.breathing.no]);
  assert.equal(s.pending, null);
  askUser(s, 'breathing');
  assert.deepEqual(skip(s), [LINES.noAnswer]);
  assert.equal(s.facts.breathing, 'no');
  // Without "still", a known answer is only told.
  assert.deepEqual(composeReply(s, offlinePlan('saans le raha hai?')).asks, []);
  // Someone's age does not change during a call.
  assert.deepEqual(
    composeReply(callWith({ ...medical, age_group: 'adult' }), { ...plan, slot: 'age_group', facts: [], ask: [] }).asks,
    [],
  );
});

test('the desk offers what the answers raise, and never what is answered or on the phone', () => {
  const offered = (facts) => suggestions(callWith(facts)).map(({ slot }) => slot);
  assert.equal(offered({ ...medical, breathing: 'yes', medical_kind: 'chest' })[0], 'illness');
  assert.equal(offered({ ...medical, medical_kind: 'poison' })[0], 'swallowed');
  assert.ok(offered({ emergency_type: 'violence', danger_kind: 'robbery' }).includes('attacker_count'));
  assert.ok(!offered({ ...medical, patient: 'me' }).includes('conscious')); // someone tapping pictures is awake
  for (const kind of Object.keys(USUAL)) {
    const s = callWith({ emergency_type: kind });
    for (let turn = 0; turn < 8; turn++) {
      const [next] = suggestions(s);
      assert.ok(next, `${kind} has nothing left after ${turn}`);
      if (BOOK[next.slot]) {
        askFromBook(s, [next.slot]);
        assert.ok(!suggestions(s).some(({ slot }) => slot === next.slot));
        reply(s, s.message.answers === 'yes_no' ? 'yes' : 0);
      } else tap(s, next.slot, QUESTIONS[next.slot][0]);
      assert.ok(!suggestions(s).some(({ slot }) => slot === next.slot), next.slot);
    }
  }
});

test('without the AI the app still asks its own follow-ups', () => {
  const s = callWith({
    ...medical,
    medical_kind: 'chest',
    patient: 'other',
    conscious: 'yes',
    breathing: 'yes',
    bleeding: 'no',
  });
  const { ask, own } = nextFromBook(s);
  planQuestions(s, ask, own);
  assert.deepEqual(s.message.lines, [BOOK.illness.question]);
  assert.equal(s.message.options.length, BOOK.illness.options.length);
});

test('every question in the book is complete, and passes the same checks as the AI’s own', () => {
  const tooNew =
    /[\u{1fa74}-\u{1fa77}\u{1fa7b}-\u{1fa7f}\u{1fa83}-\u{1fa8f}\u{1fa96}-\u{1faff}\u{1f90c}\u{1f972}\u{1f977}-\u{1f979}]/u; // blank on older phones
  for (const [slot, { label, question, icons, answers, options = [] }] of Object.entries(BOOK)) {
    assert.ok(label && !QUESTIONS[slot], slot);
    assert.doesNotMatch([...icons, ...options.map(({ icon }) => icon)].join(), tooNew, slot);
    assert.deepEqual(cleanShow(screenOf(slot), true), { icons, answers, options }, slot); // nothing is dropped
    const s = callWith({
      ...medical,
      trapped: 'yes',
      conscious: 'yes',
      patient: 'other',
      breathing: 'yes',
      bleeding: 'no',
      medical_kind: 'burn',
    });
    planQuestions(s, [], [screenOf(slot)]);
    assert.deepEqual(s.message?.lines, [question], slot);
  }
  const exists = (slot) => assert.ok(BOOK[slot] || QUESTIONS[slot], slot);
  Object.values(USUAL).flat().forEach(exists);
  for (const [slot, values] of Object.entries(LEADS_TO))
    for (const [value, next] of Object.entries(values)) {
      assert.ok(QUESTIONS[slot].includes(value), `${slot}=${value}`);
      next.forEach(exists);
    }
});

test('orders and news for the person reach their phone, and talk with the agent does not', () => {
  for (const said of [
    'awaz na nikalein, chup rahein',
    'hum das minute mein pohanch rahe hain',
    'مت ہلیں',
    'زخم کو دبائیں',
    'ہم آ رہے ہیں',
    'stay calm',
    'help is on the way',
    'ambulance bhej di hai',
    'ghabrayein nahi, hum aa rahe hain',
  ])
    assert.ok(meantForThem(said), said);
  for (const said of [
    'ek minute hold karein',
    'line par rahein',
    'call cut na karein',
    'shukriya',
    'theek hai',
    'acha main likh raha hoon',
    'لائن پر رہیں',
    'ambulance aa rahi hai kya?',
    'okay noted',
  ])
    assert.ok(!meantForThem(said), said);
});

test("the operator's question takes the screen from the AI's own, which comes back after it", () => {
  const seen = {
    ...medical,
    medical_kind: 'chest',
    patient: 'other',
    conscious: 'yes',
    bleeding: 'no',
    breathing: 'yes',
  };
  const s = callWith(seen);
  planQuestions(s, ['age_group'], []);
  assert.equal(s.pending, 'age_group');
  askUser(s, 'floor');
  assert.equal(s.pending, 'floor');
  tap(s, 'floor', '2');
  assert.equal(s.pending, 'age_group');
  askUser(s, 'age_group'); // now the operator asks for that very one: it stays
  assert.equal(s.pending, 'age_group');
});

test("the AI's own question never covers the operator's", () => {
  const s = callWith({
    ...medical,
    medical_kind: 'chest',
    patient: 'other',
    conscious: 'yes',
    bleeding: 'no',
    breathing: 'yes',
  });
  planQuestions(s, [], [screenOf('illness')]);
  assert.deepEqual(s.message.lines, [BOOK.illness.question]);
  askUser(s, 'floor');
  assert.equal(s.pending, 'floor');
  assert.equal(s.message, null);
  tap(s, 'floor', '2');
  assert.deepEqual(s.message.lines, [BOOK.illness.question]); // and it comes back
});
