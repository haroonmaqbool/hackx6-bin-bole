// The reflex before the AI: the questions every operator asks are recognised by their words, with no
// request to anyone, so the picture reaches the phone at once. Anything else goes to the AI.
// A wrong match can only ask the user a standard picture question: it can never state a fact.
// ponytail: word lists, Roman Urdu and Urdu script. Add spellings as operators use them.
const WORDS = {
  floor: /manzil|floor|منزل|فلور/,
  people_count: /kitn[eay]+ (log|loug|afrad|banday)|کتنے (لوگ|افراد|بندے)/,
  injured: /zakhmi|زخمی/,
  bleeding: /kho+n|khun|خون/,
  conscious: /hosh|ہوش/,
  trapped: /phans|phas[ae]|پھنس/,
  breathing: /saa?ns|سانس/,
  // "Which road?" is answered by the pin. The listening service sometimes writes چھڑک for سڑک.
  location:
    /kaha+n|kidhar|address|کہاں|کدھر|ایڈریس|(kau?n|kis)( ?s[aie])? (sarr?ak|road|street|gali|ilaq[ae]|jaga+h?)|(کون|کس)( ?س[یاے])? (سڑک|چھڑک|روڈ|گلی|علاق[ہے]|جگہ)/,
  emergency_type: /kya hua|kya masla|کیا ہوا|کیا مسئلہ/,
};
// Telling the person to do something ("unko bolo saans lete rahein") is for the AI to sort out.
const TELLING =
  /\b(bol[oe]|bolein|kah[oe]|kahein|keh d|bata ?d|batao|rakh|daba|kar[oe]|karein|band|niklein|nikl[oe])|بول|کہو|کہیں|بتا ?د|بتاؤ|رکھ|دبا|کریں|کرو|نکل/;
const ASKING = /\?|؟|\b(kya|kaun|kon|kitn|kahan|kidhar|kis|kaisa|hai|hain)\b|کیا|کون|کتن|کہاں|کدھر|کس|ہے|ہیں/;

// "How many floors does the building have" uses the same words as "which floor are you on".
const HOW_MANY_FLOORS =
  /(kitn[eiay]+|کتنی|کتنے) (manzil|floor|منزل|فلور)[^\s?؟]*(?=[\s?؟]|$)(?!\s+(par|pe|pr|per|پر|پہ)([\s?؟]|$))/;

// Every word of the question must be known here. "Is anyone injured?" is, "how old is the injured person?" is
// not: a fixed answer to that would mislead, so one unknown word leaves the question to the AI.
const list = (s) => s.trim().split(/\s+/);
const ANY_QUESTION = list(`
  kya kia hai hain he hen ho raha rahe rahi wo woh wahan ap aap ji abhi un unka unki unke unko unhein ka ki ke ko se me mein main par pe pr per
  کیا ہے ہیں ہو رہا رہے رہی وہ وہاں آپ جی ابھی ان انہیں کا کی کے کو سے میں پر پہ`);
const PERSON = list('mareez patient shakhs مریض متاثرہ شخص');
const ALSO = {
  floor: list('kaun kon kaunsi konsi si kis kitni kitne کون کونسی سی کس کتنی کتنے'),
  people_count: list('kitna kitne kitni kitnay log loug afrad banday کتنے لوگ افراد بندے موجود'),
  injured: list('koi کوئی'),
  bleeding: list('zyada ziada zyaada bohat bahut beh زیادہ بہت بہہ'),
  conscious: ['be', 'بے', ...PERSON],
  trapped: list('koi hua hue huay کوئی ہوا ہوئے'),
  breathing: [...list('le aa theek thik sahi لے آ ٹھیک صحیح'), ...PERSON],
  location: [
    ...list('aag lagi hadsa hua آگ لگی حادثہ ہوا'),
    ...list('kaun kon kis si se sa kaunsi konsi sarak sarrak road street gali ilaqa ilaqe jaga jagah khare kharay'),
    ...list('کون کس سی سا کونسی کونسے سڑک چھڑک روڈ گلی علاقہ علاقے جگہ کھڑے کھڑا کھڑی'),
    ...PERSON,
  ],
  emergency_type: list('hua masla ہوا مسئلہ'),
};
const onlyAbout = (slot, said) =>
  list(said.replace(/[?؟۔.,،!]/g, ' ')).every(
    (word) => ANY_QUESTION.includes(word) || ALSO[slot].includes(word) || WORDS[slot].test(word),
  );

// Do these words name that fact? "hosh mein hain aur saans le rahe hain?" names conscious and breathing.
// ponytail: the Urdu word lists above only; an English "awake and breathing?" asked again hears only what the AI sorted it into.
export const mentions = (slot, text) => !!WORDS[slot]?.test(text.toLowerCase());

// For when the AI is not there: is this a question, or something to tell the person?
export const looksAsked = (text) =>
  /\?|؟|\b(kya|kaun|kon|kitn|kahan|kidhar|kis|kaisa)\b|کیا|کون|کتن|کہاں|کدھر|کس/.test(text.toLowerCase());

// The buttons that can answer a question when no AI chose any: 'yes_no', 'number', or null. "What colour is the
// car?" with yes and no under it would tell the operator nonsense, so it is not put on the phone at all.
const ends = '(?=[\\s?؟،,۔.!]|$)';
const HOW_MANY = new RegExp(
  `(^|\\s)(kitn[ae]y?|کتنے|how many)(?!\\s+(baj|din|saal|ghant|minute|minat|بج|دن|سال|گھنٹ|منٹ))${ends}`,
);
const OPEN = new RegExp(
  `(^|\\s)(ka+un|kon|(kaun|kon)s[aie]|kis|kahaa?n|kidhar|kab|kyu+n?|kais[aei]|kitn[iaey]+|what|where|who|which|when|why|how|کون|کونسا|کونسی|کونسے|کس|کہاں|کدھر|کب|کیوں|کیسے|کیسا|کیسی|کتنا|کتنی|کتنے)${ends}`,
);
const WHAT_FIRST = /^(kya|کیا)\s+(?!(hua|hai|hain|cheez|naam|rang|ho|ہوا|ہے|ہیں|چیز|نام|رنگ|ہو)([\s?؟]|$))/;
const WHAT_LATER = /\S\s+(kya|کیا)(\s+(hai|hain|hua|tha|thi|ho|kar|ہے|ہیں|ہوا|تھا|تھی|ہو|کر)|[\s?؟]*$)/;
export function buttonsFor(question) {
  const said = question.toLowerCase().trim();
  if (WHAT_FIRST.test(said)) return 'yes_no';
  if (HOW_MANY.test(said)) return 'number';
  if (/\s(ya|یا|or)\s/.test(said)) return null; // "a man or a woman?": yes and no would mean nothing
  return OPEN.test(said) || WHAT_LATER.test(said) || /^(kya|کیا)(\s|$)/.test(said) ? null : 'yes_no';
}

// "Ask them how many people there are": the question is what follows. "Ask me" (مجھ سے) is how the listening
// service sometimes writes "ask them" (ان سے).
const ASK_THEM =
  /^(zara |ذرا )?((un|in|us|unn|ان|اُن|اس|مجھ) (se|sey|سے) )(pooch|puch|pucho|poocho|پوچھ)\S*( (kar|ke|کر|کے))?( (bata|بتا)\S*)?( (ke|k|keh|کہ))? /;

export function quickSlot(text) {
  const said = text.toLowerCase().trim().replace(ASK_THEM, '');
  if (said.split(/\s+/).length > 8 || TELLING.test(said) || !ASKING.test(said)) return null;
  if (HOW_MANY_FLOORS.test(said)) return null;
  const found = Object.keys(WORDS).filter((slot) => WORDS[slot].test(said));
  return found.length === 1 && onlyAbout(found[0], said) ? found[0] : null;
}

// The same reflex for what an operator says to the agent itself: a greeting, "who is this?", "hold on".
// The whole sentence must be one of these, so "ok, we are sending an ambulance" still goes to the AI.
// Returns the plan for agent.composeReply: its answer is a set line, with nobody to wait for.
// ponytail: word lists like WORDS above. Add what operators really say.
const CHAT = [
  [
    'are_you_ai',
    null,
    // Not a bare "kaun hai?": in a danger call that asks about the attacker.
    /^((hello|helo|ہیلو|ji|jee|جی) )?(?!(kaun|kon|کون)( (hai|hain|ہے|ہیں))?$)(aap|ap|tum|ye|yeh|آپ|تم|یہ)? ?(kaun|kon|kaunsa|konsa|kaun sa|kon sa|کون|کونسا|کون سا) ?(ai|اے آئی)? ?(ho|hain|hai|bol raha hai|bol rahe hain|ہو|ہیں|ہے|بول رہا ہے|بول رہے ہیں)?$/,
  ],
  [
    'are_you_ai',
    null,
    // "Are you a human or a machine?"
    /^((hello|helo|ہیلو|ji|jee|جی) )?((kya |کیا )?(aap|ap|tum|آپ|تم) (insaan|insan|robot|machine|انسان|روبوٹ|مشین) (ho|hain|ہو|ہیں)( (ya|یا) (insaan|insan|robot|machine|computer|انسان|روبوٹ|مشین|کمپیوٹر))?( (ho|hain|ہو|ہیں))?|(are you|is this) (a )?(human|person|robot|machine|bot|recording|computer)( or (a )?(human|person|robot|machine|bot|computer))?)$/,
  ],
  [
    'statement',
    'cannot_speak',
    // "Can you speak?" to the caller: they cannot. Only "you": whether the patient can talk is for the phone.
    /^((hello|helo|ہیلو|ji|jee|جی) )?((kya |کیا )?(aap|ap|tum|آپ|تم) (khud |خود )?(bol|baat kar|بول|بات کر) (sakte|sakti|sakta|سکتے|سکتی|سکتا) (hain|ho|hai|ہیں|ہو|ہے)( kya| کیا)?|can you (speak|talk)|why (cant|can't|can not) you (speak|talk))$/,
  ],
  [
    'statement',
    'summary',
    // The operator's opening ("1122, what is your emergency?") and "tell me everything again": all that is
    // known, at once. A bare "kya hua?" stays with quickSlot (emergency_type).
    /^(?!(kya hua|kya masla|کیا ہوا|کیا مسئلہ)( hai| ہے)?$)((((assalam o alaikum|assalam u alaikum|assalamualaikum|assalam alaikum|asalam o alaikum|salam|السلام علیکم|hello|helo|ہیلو|ji|jee|جی) )*((rescue |ریسکیو )?(1122|one one two two|ون ون ٹو ٹو|15|پندرہ|police|پولیس|rescue|ریسکیو)( (rescue|ریسکیو|police|پولیس|emergency|ایمرجنسی))? )?(ji |jee |جی )?((bataiye|bataen|bataein|batayein|batain|batao|بتائیں|بتائیے|بتاؤ) )?((aap ki |ap ki |آپ کی )?(kya emergency hai|emergency kya hai|kya masla hai|masla kya hai|kya hua( hai)?|کیا ایمرجنسی ہے|ایمرجنسی کیا ہے|کیا مسئلہ ہے|مسئلہ کیا ہے|کیا ہوا( ہے)?)|what is (your|the) emergency|what's your emergency|whats your emergency|what happened))|((ji |jee |جی )?(dobara|dubara|phir se|دوبارہ|پھر سے) (poora |pura |sab |پورا |سب )?(bataiye|bataen|batayein|batain|batao|بتائیں|بتائیے|بتاؤ)( (kya hua( hai)?|کیا ہوا( ہے)?))?|(please )?tell me (everything )?again))$/,
  ],
  [
    'statement',
    'listening',
    /^(hello|helo|hallo|ji|jee|g|acha|achha|ok|okay|theek hai|thik hai|han|haan|hmm|awaaz aa rahi hai|sun rahe hain|ہیلو|جی|اچھا|اوکے|ٹھیک ہے|ہاں|آواز آ رہی ہے|سن رہے ہیں)( (ji|jee|hello|جی|ہیلو))?$/,
  ],
  [
    'statement',
    'holding',
    /^(ek|aik|ایک)? ?(minute|minat|second|lamha|منٹ|سیکنڈ|لمحہ)? ?(hold|ruk|ruko|rukein|rukiye|line par rahein|line pe rahein|call cut na karein|ہولڈ|رکو|رکیں|رکیے|لائن پر رہیں|کال نہ کاٹیں) ?(karo|karein|kijiye|کرو|کریں|کیجیے)?$/,
  ],
  // "Can you hear me?", "are you on the line?": the gate lets no "yes, I am here" follow a question the AI sorted,
  // because it may be a leading one. Here the whole sentence is known, so it is safe.
  [
    'statement',
    'listening',
    /^((hello|helo|ہیلو) )?(can you hear me|(kya |کیا )?((aap|ap|tum|آپ|تم)( ko| کو)? )?((mujhe|meri awaaz|meri baat|مجھے|میری آواز|میری بات) (sun (rahe|sakte|pa rahe) (hain|ho)|سن (رہے|سکتے|پا رہے) (ہیں|ہو))|(meri |میری )?(awaaz|awaz|آواز) (aa rahi hai|آ رہی ہے)))$/,
  ],
  [
    'statement',
    'holding',
    /^((hello|helo|ہیلو) )?(are you (still )?(there|on the line)|(kya |کیا )?(aap|ap|tum|آپ|تم) (abhi bhi |ابھی بھی )?(line (par|pe)|لائن (پر|پہ)) (hi |ہی )?(hain|ho|ہیں|ہو))$/,
  ],
  // "Is this a prank?" must be answered even when the AI is slow or off: their words would go to the caller's phone.
  [
    'statement',
    'real',
    /^((hello|helo|ہیلو) )?((is )?this (is )?(a )?(prank|joke|fake)( call)?|(kya |کیا )?(yeh|ye|یہ) (koi |کوئی )?(mazaq|mazak|mazaaq|mazaak|prank|fake|jhooti|jhuti|مذاق|مزاق|جھوٹی|جعلی)( call| کال)?( to nahi| to nahin| تو نہیں)?( hai| ہے)?( kya| کیا)?|(kya |کیا )?(aap|ap|tum|آپ|تم) (mazaq|mazak|mazaaq|mazaak|prank|مذاق|مزاق)( to nahi| to nahin| تو نہیں)? (kar rahe (hain|ho)|کر رہے (ہیں|ہو))( kya| کیا)?)$/,
  ],
  // "They are lying to you": the same doubt.
  [
    'statement',
    'real',
    /^((yeh|ye|یہ) (sab |سب )?(jhoot|jhooth|jhut|جھوٹ) (hai|ہے)|((woh|wo|yeh|ye|aap|ap|tum|وہ|یہ|آپ|تم) )?((aap|ap|tum|آپ|تم) (se|سے) )?(jhoot|jhooth|jhut|جھوٹ) (bol|بول) (rahe|rahay|raha|رہے|رہا)( (hain|ho|hai|ہیں|ہو|ہے))?( (aap|ap|tum|آپ|تم) (se|سے))?|(they are|they're|you are|you're) lying( to you)?)$/,
  ],
  ['statement', 'grateful', /^(bohat |bahut |بہت )?(shukriya|thank you|thanks|شکریہ)( (ji|جی))?$/],
];
export function quickSay(text) {
  const said = text
    .toLowerCase()
    .replace(/[?؟۔.,،!]/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  const found = said && CHAT.find(([, , words]) => words.test(said));
  return found ? { slot: found[0], say: found[1], facts: [], ask: [], talk: '' } : null;
}
