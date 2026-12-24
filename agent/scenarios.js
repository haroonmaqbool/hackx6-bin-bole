// The question book: what dispatchers ask beyond the ready picture questions (facts.js), each with its own
// pictures. Three things use it: the suggested questions on the operator's desk, and, when the AI cannot be
// reached, understanding the operator (ai/offline.js) and choosing what to ask next.
// An answer is told like any answer on a screen of words: the button that was pressed.
//
//   label     its name on the desk
//   question  as the person sees it. No "you" or "he": the one in need may be the caller or someone else
//   icons     names from the picture library (agent/pictures.js)
//   match     words that mean this question, in Urdu, Roman Urdu as plain() in ai/offline.js writes it, and English
export const BOOK = {
  place: {
    label: 'Place',
    question: 'یہ کس قسم کی جگہ ہے؟',
    icons: ['street'],
    answers: 'choice',
    options: [
      { icon: 'house', label: 'گھر' },
      { icon: 'street', label: 'سڑک' },
      { icon: 'shop', label: 'دکان' },
      { icon: 'office', label: 'دفتر' },
      { icon: 'school', label: 'سکول' },
      { icon: 'field', label: 'کھلی جگہ' },
    ],
    match:
      /ghar (me|par|pe|hai|ya)|kis (jaga|tarah ki jaga)|kaisi jaga|kis qism ki jaga|گھر (میں|پر|ہے|یا)|کیسی جگہ|کس قسم کی جگہ|(at home|kind of place)/,
  },
  landmark: {
    label: 'Landmark',
    question: 'قریب کیا نظر آ رہا ہے؟',
    icons: ['look'],
    answers: 'choice',
    options: [
      { icon: 'mosque', label: 'مسجد' },
      { icon: 'school', label: 'سکول' },
      { icon: 'hospital', label: 'ہسپتال' },
      { icon: 'petrol_station', label: 'پیٹرول پمپ' },
      { icon: 'market', label: 'بازار' },
      { icon: 'tree', label: 'پارک' },
    ],
    match:
      /nishani|landmark|(as pas|karib|qarib|nazdik)( me| mein)? kya|نشانی|(آس پاس|قریب|نزدیک)( میں)? کیا|what.*(near|around)/,
  },
  door: {
    label: 'Door',
    question: 'کیا دروازہ کھلا ہے؟',
    icons: ['door'],
    answers: 'choice',
    options: [
      { icon: 'door_open', label: 'کھلا' },
      { icon: 'door_locked', label: 'بند' },
    ],
    match: /darva[jz]a.*(khul|band|lock)|دروازہ.*(کھلا|بند|لاک)|door.*(open|lock|closed)|(andar a sakt|اندر آ سکت)/,
  },
  alone: {
    label: 'Company',
    question: 'کیا ساتھ کوئی اور موجود ہے؟',
    icons: ['people'],
    answers: 'choice',
    options: [
      { icon: 'one_person', label: 'اکیلے' },
      { icon: 'people', label: 'کوئی ساتھ' },
    ],
    match:
      /akel|(sath|pas) (me |mein )?(koi|kaun|kon)|koi (dusra )?(sath|pas)|اکیل|(ساتھ|پاس) (کوئی|کون)|کوئی (دوسرا )?(ساتھ|پاس)|alone|anyone (with|else)/,
  },
  speaker: {
    label: 'Someone who can talk',
    question: 'کیا قریب کوئی ایسا شخص ہے جو فون پر بات کر سکے؟',
    icons: ['phone_talk'],
    answers: 'yes_no',
    match:
      /(koi|kisi) (dusra|dusre).*bat kar|jo bat kar|(کوئی|کسی) (دوسرا|دوسرے).*بات کر|جو بات کر|(someone|anyone).*(talk|speak)/,
  },
  started: {
    label: 'Started',
    question: 'یہ کتنی دیر پہلے ہوا؟',
    icons: ['now'],
    answers: 'choice',
    options: [
      { icon: 'now', label: 'ابھی ابھی' },
      { icon: 'hour', label: 'ایک گھنٹے میں' },
      { icon: 'days_ago', label: 'زیادہ دیر پہلے' },
    ],
    match:
      /\bkab\b(?!.*g[aei]\b)|kitni der (se|ho|hu|pehl)(?!.*g[aei]\b)|(^| )کب( |$)(?!.*(گا|گی|گے))|کتنی دیر (سے|ہو|پہل)|when did|how long|since when/,
  },
  service: {
    label: 'Asked for',
    question: 'کس کی ضرورت ہے؟',
    icons: ['help'],
    answers: 'choice',
    options: [
      { icon: 'ambulance', label: 'ایمبولینس' },
      { icon: 'police', label: 'پولیس' },
      { icon: 'fire_engine', label: 'فائر بریگیڈ' },
    ],
    match:
      /(police|polis|ambulance|ambulans|fire brigade|kis chiz|kis ki|kya).*(chahi|zarurat)|(پولیس|ایمبولینس|فائر بریگیڈ|کس چیز|کس کی|کیا).*(چاہی|ضرورت)|need.*(police|ambulance|fire)|which service/,
  },
  children: {
    label: 'Children there',
    question: 'کیا وہاں بچے بھی ہیں؟',
    icons: ['children'],
    answers: 'yes_no',
    match: /ba(ch)+(e|a|ay|on|y)?\b.*(hai|he|ho|andar|sath)|بچے.*(ہیں|ہے|اندر|ساتھ)|(any|are there).*(child|kid)/,
  },
  hurt_count: {
    label: 'How many injured',
    question: 'کتنے لوگ زخمی ہیں؟',
    icons: ['wound'],
    answers: 'number',
    match:
      /kitn\w* (log |logon |afrad |bande |banday )?(ko )?(zakhmi|chot)|کتنے (لوگ |افراد |بندے )?زخمی|how many.*(injured|hurt)/,
  },
  wound_where: {
    label: 'Wound',
    question: 'چوٹ جسم کے کس حصے پر ہے؟',
    icons: ['wound'],
    answers: 'choice',
    options: [
      { icon: 'head', label: 'سر' },
      { icon: 'chest', label: 'سینہ' },
      { icon: 'belly', label: 'پیٹ' },
      { icon: 'back', label: 'کمر' },
      { icon: 'arm', label: 'بازو' },
      { icon: 'leg', label: 'ٹانگ' },
    ],
    match:
      /(zakhm|chot|kh[ou]n).*(kaha|kidhar|kis hise|kis jaga)|(kaha|kidhar) (se )?(kh[ou]n|chot|zakhm)|(زخم|چوٹ|خون).*(کہاں|کدھر|کس حصے|کس جگہ)|(کہاں|کدھر) (سے )?(خون|چوٹ|زخم)|where.*(wound|injury|bleeding|hurt)/,
  },
  can_walk: {
    label: 'Can walk',
    question: 'کیا چلنا ممکن ہے؟',
    icons: ['walk'],
    answers: 'yes_no',
    match:
      /^(?!.*(ga+ri|lift|phone|گاڑی|لفٹ|فون)).*((chal|khar\w* ho|uth) (nahi )?sak|(چل|کھڑے ہو|کھڑا ہو|اٹھ) (نہیں )?سک)|can.*(walk|stand)/,
  },
  condition: {
    label: 'Condition',
    question: 'حالت پہلے سے کیسی ہے؟',
    icons: ['face_sad'],
    answers: 'choice',
    options: [
      { icon: 'getting_better', label: 'بہتر' },
      { icon: 'no_change', label: 'ویسی ہی' },
      { icon: 'getting_worse', label: 'خراب' },
    ],
    match:
      /(halat|tabiyat|tabiat|tabyat).*(kais|kharab|behtar|ab)|(حالت|طبیعت).*(کیسی|خراب|بہتر|اب)|(getting|any|feeling) (worse|better)/,
  },
  fire_here: {
    label: 'Fire there',
    question: 'کیا وہاں آگ لگی ہے؟',
    icons: ['fire'],
    answers: 'yes_no',
    match:
      /\bag (bhi |to |abhi bhi |abhi )*(lagi|lag|hai|jal)|(^| )آگ (بھی |تو |ابھی بھی |ابھی )*(لگی|لگ|ہے|جل)|(is there|any).*fire/,
  },
  power: {
    label: 'Electricity',
    question: 'کیا بجلی بند ہے؟',
    icons: ['electricity'],
    answers: 'choice',
    options: [
      { icon: 'light_off', label: 'بند' },
      { icon: 'light_on', label: 'چالو' },
    ],
    match: /bijli.*(band|of|chal)|main switch|بجلی.*(بند|چل)|مین سوئچ|(electricity|power).*(off|on)/,
  },
  pain_where: {
    label: 'Pain',
    question: 'درد کہاں ہے؟',
    icons: ['face_crying'],
    answers: 'choice',
    options: [
      { icon: 'head_pain', label: 'سر' },
      { icon: 'chest_pain', label: 'سینہ' },
      { icon: 'belly_pain', label: 'پیٹ' },
      { icon: 'back_pain', label: 'کمر' },
      { icon: 'arm_pain', label: 'بازو' },
      { icon: 'leg_pain', label: 'ٹانگ' },
    ],
    match:
      /dard.*(kaha|kidhar|kis)|(kaha|kidhar|kis jaga) dard|(sine|sar|pet|kamar|bazu|tang) m\w* dard|درد.*(کہاں|کدھر|کس)|(کہاں|کدھر|کس جگہ) درد|(سینے|سر|پیٹ|کمر|بازو|ٹانگ) میں درد|where.*pain|(chest|head|stomach) pain/,
  },
  pain_level: {
    label: 'Pain level',
    question: 'درد کتنا ہے؟',
    icons: ['face_crying'],
    answers: 'choice',
    options: [
      { icon: 'face_smile', label: 'ہلکا' },
      { icon: 'face_sad', label: 'کافی' },
      { icon: 'face_crying', label: 'ناقابل برداشت' },
    ],
    match: /dard.*(kitn|zyada|zada|tez)|kitn\w* dard|درد.*(کتنا|زیادہ|تیز)|کتنا درد|how (bad|much).*pain/,
  },
  illness: {
    label: 'Known illness',
    question: 'پہلے سے کون سی بیماری ہے؟',
    icons: ['doctor'],
    answers: 'choice',
    options: [
      { icon: 'heart', label: 'دل' },
      { icon: 'diabetes', label: 'شوگر' },
      { icon: 'blood_pressure', label: 'بلڈ پریشر' },
      { icon: 'asthma', label: 'دمہ' },
      { icon: 'seizure', label: 'مرگی' },
      { icon: 'none', label: 'کوئی نہیں' },
    ],
    match:
      /b[ie]mari|(sugar|shugar|bp|blood presure|blood pressure|dil|dama|mirgi) (ka|ke|ki) (mari|masla)|بیماری|(شوگر|بلڈ پریشر|دل|دمے|دمہ|مرگی) (کا|کے|کی) (مری|مسئلہ)|(medical history|diabet|asthma|heart (disease|patient|problem))/,
  },
  medicine: {
    label: 'Medicine taken',
    question: 'کیا دوا لی ہے؟',
    icons: ['medicine'],
    answers: 'yes_no',
    match:
      /(dava|davai|goli|inhaler|insulin).*\b(li|di|khai|leta|lete|le)\b|(دوا|دوائی|گولی|انہیلر|انسولین).*( لی| دی| کھائی| لیتے)|(taken|given|take|any).*(medicine|medication|pill|inhaler)/,
  },
  allergy: {
    label: 'Allergy',
    question: 'کیا کسی چیز سے الرجی ہے؟',
    icons: ['allergy'],
    answers: 'yes_no',
    match: /al[ae]rg[iy]|الرجی|allerg/,
  },
  gender: {
    label: 'Man or woman',
    question: 'مریض مرد ہے یا عورت؟',
    icons: ['adults'],
    answers: 'choice',
    options: [
      { icon: 'man', label: 'مرد' },
      { icon: 'woman', label: 'عورت' },
    ],
    match:
      /(mard|admi|larka).*(aurat|larki)|(aurat|larki).*(mard|admi|larka)|(مرد|آدمی|لڑکا).*(عورت|لڑکی)|(عورت|لڑکی).*(مرد|آدمی|لڑکا)|(male|man).*(female|woman)|gender/,
  },
  pregnant: {
    label: 'Pregnant',
    question: 'کیا مریضہ حاملہ ہیں؟',
    icons: ['pregnant'],
    answers: 'yes_no',
    match: /hamila|umid se|pregnant|حاملہ|امید سے/,
  },
  baby_coming: {
    label: 'Baby coming',
    question: 'کیا بچہ ابھی پیدا ہو رہا ہے؟',
    icons: ['birth'],
    answers: 'yes_no',
    match: /ba(ch)+a.*(paida|nikal|a raha)|delivery|labou?r|بچہ.*(پیدا|نکل|آ رہا)|ڈیلیوری|baby.*(coming|born)/,
  },
  seizure: {
    label: 'Fit now',
    question: 'کیا جسم کو جھٹکے لگ رہے ہیں؟',
    icons: ['seizure'],
    answers: 'yes_no',
    match: /jhatk|\bdaura|kanp|(جھٹک|دورہ|کانپ)|seizure|shaking|convuls/,
  },
  moving: {
    label: 'Moving',
    question: 'کیا جسم میں حرکت ہے؟',
    icons: ['hand_moving'],
    answers: 'yes_no',
    match: /harkat|\bhil (rah|nahi)|حرکت|(^| )ہل (رہ|نہیں)|\bmoving\b|respond/,
  },
  stroke: {
    label: 'Face or arm weak',
    question: 'کیا چہرہ یا بازو ایک طرف سے لٹک گیا ہے؟',
    icons: ['stroke'],
    answers: 'yes_no',
    match:
      /falij|chehra.*(terh|latk)|(bazu|hath).*(sun|kamzor)|فالج|چہرہ.*(ٹیڑھ|لٹک)|(بازو|ہاتھ).*(سن|کمزور)|stroke|face.*droop|arm.*weak/,
  },
  choking: {
    label: 'Choking',
    question: 'کیا گلے میں کچھ پھنسا ہے؟',
    icons: ['choking'],
    answers: 'yes_no',
    match: /gal[ea].*(phans|atk)|گلے.*(پھنس|اٹک)|chok|throat/,
  },
  blue: {
    label: 'Blue lips',
    question: 'کیا ہونٹ نیلے پڑ گئے ہیں؟',
    icons: ['blue_lips'],
    answers: 'yes_no',
    match: /nil[ea]|hont|نیل[ےا]|ہونٹ|(lips|face|skin).*blue|turned blue/,
  },
  vomiting: {
    label: 'Vomiting',
    question: 'کیا الٹی آ رہی ہے؟',
    icons: ['vomiting'],
    answers: 'yes_no',
    match: /\bulti|\bqa[iy]\b|الٹی|(^| )قے|vomit|throwing up/,
  },
  fever: {
    label: 'Fever',
    question: 'کیا بخار ہے؟',
    icons: ['fever'],
    answers: 'yes_no',
    match: /bukhar|بخار|fever|temperature/,
  },
  swallowed: {
    label: 'Swallowed',
    question: 'کیا چیز کھائی یا پی ہے؟',
    icons: ['poison'],
    answers: 'choice',
    options: [
      { icon: 'pills', label: 'گولیاں' },
      { icon: 'bleach', label: 'کیمیکل' },
      { icon: 'food', label: 'کھانا' },
      { icon: 'none', label: 'کچھ نہیں' },
    ],
    match:
      /zeh[ea]?r|(kya|kuch) (khaya|khayi|piya|pia|pi)|زہر|(کیا|کچھ) (کھایا|پیا)|(swallow|poison|eaten|drunk|overdose)/,
  },
  bitten: {
    label: 'Bitten by',
    question: 'کس چیز نے کاٹا ہے؟',
    icons: ['insect_bite'],
    answers: 'choice',
    options: [
      { icon: 'snake', label: 'سانپ' },
      { icon: 'dog', label: 'کتا' },
      { icon: 'scorpion', label: 'بچھو یا کیڑا' },
      { icon: 'none', label: 'کسی نے نہیں' },
    ],
    match: /\bkat(a|i|e)\b|sanp|bi(ch)+u|کاٹا|سانپ|بچھو|(bite|bitten|sting|stung|snake)/,
  },
  shock: {
    label: 'Touching current',
    question: 'کیا جسم ابھی بجلی کی تار سے لگا ہوا ہے؟',
    icons: ['electrocuted'],
    answers: 'yes_no',
    match: /cur+ent|\bkar[ae]nt|\btar\b.*(lag|chu)|کرنٹ|تار.*(لگ|چھو)|electr\w* shock|touching.*wire/,
  },
  in_water: {
    label: 'In the water',
    question: 'کیا متاثرہ شخص ابھی پانی میں ہے؟',
    icons: ['drowning'],
    answers: 'yes_no',
    match: /\bdo?ub|pani (me|se)|ڈوب|پانی (میں|سے)|drown|in the water/,
  },
  burned: {
    label: 'Burned',
    question: 'کیا کوئی جلا ہے؟',
    icons: ['burn'],
    answers: 'yes_no',
    match:
      /(koi|kaun|kitn\w*|jism|hath) (log )?jal(a|i|e|ay)?\b|jhuls|jhulas|(کوئی|کون|جسم|ہاتھ) جل|جھلس|\bburn(s|t|ed)?\b/,
  },
  broken: {
    label: 'Broken bone',
    question: 'کیا ہڈی ٹوٹی لگ رہی ہے؟',
    icons: ['broken_bone'],
    answers: 'yes_no',
    match: /hadi|frac|ہڈی|فریکچر|broken|fracture/,
  },
  cpr: {
    label: 'Can give CPR',
    question: 'کیا وہاں کوئی سینہ دبا کر سانس بحال کرنا جانتا ہے؟',
    icons: ['first_aid'],
    answers: 'yes_no',
    match: /\bcpr\b|first aid|سی پی آر|فرسٹ ایڈ|ابتدائی طبی/,
  },
  fire_cause: {
    label: 'Cause',
    question: 'آگ کس چیز سے لگی؟',
    icons: ['fire'],
    answers: 'choice',
    options: [
      { icon: 'gas_leak', label: 'گیس' },
      { icon: 'electricity', label: 'بجلی' },
      { icon: 'stove', label: 'چولہا' },
      { icon: 'something_else', label: 'کچھ اور' },
    ],
    match:
      /\bag (kaise|kaisay|kis vaja)|short circuit|kaise lagi|(^| )آگ (کیسے|کس وجہ)|کیسے لگی|شارٹ سرکٹ|how.*fire.*start|cause|ag kaise|ag kaisi/,
  },
  fire_size: {
    label: 'Fire',
    question: 'آگ کتنی بڑی ہے؟',
    icons: ['fire'],
    answers: 'choice',
    options: [
      { icon: 'fire_small', label: 'چھوٹی' },
      { icon: 'fire', label: 'بڑی' },
      { icon: 'house_fire', label: 'پھیلتی ہوئی' },
      { icon: 'fire_out', label: 'بجھی ہوئی' },
    ],
    match:
      /\bag\b.*(kitn|phail|bujh|bar[ih]|choti|control)|(^| )آگ.*(کتنی|پھیل|بجھ|بڑی|چھوٹی|قابو)|(how big|spreading|fire out)/,
  },
  smoke: {
    label: 'Smoke',
    question: 'کیا دھواں بھر رہا ہے؟',
    icons: ['smoke'],
    answers: 'yes_no',
    match: /dh?u(v|w)?an|dhoan|دھواں|دھوئیں|smoke/,
  },
  got_out: {
    label: 'Got out',
    question: 'کیا عمارت سے باہر آ گئے ہیں؟',
    icons: ['exit'],
    answers: 'choice',
    options: [
      { icon: 'outside_house', label: 'باہر' },
      { icon: 'inside_house', label: 'اندر' },
    ],
    match:
      /bahar (a |nikal |hai|he|ho)|(andar|ander) (hi )?(hai|he|ho) (ya|ke)|باہر (آ |نکل |ہیں|ہے)|اندر (ہی )?(ہیں|ہے) یا|(are|still|already).*(outside|inside)/,
  },
  others_inside: {
    label: 'Others inside',
    question: 'کیا اندر کوئی اور ہے؟',
    icons: ['people_in_house'],
    answers: 'yes_no',
    match:
      /(andar|ander).*(koi|kaun|kon)|(koi|kaun|kon).*(andar|ander)|اندر.*(کوئی|کون)|(کوئی|کون).*اندر|(anyone|anybody|people).*inside/,
  },
  exit_clear: {
    label: 'Way out',
    question: 'کیا باہر جانے کا راستہ کھلا ہے؟',
    icons: ['exit'],
    answers: 'yes_no',
    match: /rasta|sirhi|sidhi|(باہر جانے کا |نکلنے کا )?راستہ|سیڑھی|(way out|exit|stairs)/,
  },
  window: {
    label: 'Window',
    question: 'کیا قریب کوئی کھڑکی ہے؟',
    icons: ['window'],
    answers: 'yes_no',
    match: /khi[rd]ki|کھڑکی|window/,
  },
  roof: {
    label: 'Roof',
    question: 'کیا چھت پر جانا ممکن ہے؟',
    icons: ['roof'],
    answers: 'yes_no',
    match: /ch+at\b|چھت|roof/,
  },
  storeys: {
    label: 'Storeys',
    question: 'عمارت کتنی منزل کی ہے؟',
    icons: ['building'],
    answers: 'number',
    match:
      /kitn\w* (manzil|flor|floor)\w*( ki| hai| hain| he|$)(?! (par|pe|pr|per))|(کتنی|کتنے) (منزل|فلور)[^\s]*( کی| ہیں| ہے|$)|how many (floors|storeys|stories)/,
  },
  gas: {
    label: 'Gas smell',
    question: 'کیا گیس کی بو آ رہی ہے؟',
    icons: ['smell', 'gas_leak'],
    answers: 'yes_no',
    match: /\bgas\b(?!.*cylinder)|گیس(?!.*سلنڈر)|smell gas/,
  },
  cylinder: {
    label: 'Cylinder or fuel',
    question: 'کیا آگ کے پاس سلنڈر یا تیل پڑا ہے؟',
    icons: ['gas_cylinder', 'petrol'],
    answers: 'yes_no',
    match: /c[iy]l[ie]nder|silender|سلنڈر|دھماک|dhamak|explo/,
  },
  vehicles_count: {
    label: 'Vehicles',
    question: 'کتنی گاڑیاں ہیں؟',
    icons: ['car'],
    answers: 'number',
    match: /kitn\w* (gari|bike|vehicle)|کتنی گاڑی|how many (cars|vehicles)/,
  },
  under_vehicle: {
    label: 'Under a vehicle',
    question: 'کیا کوئی گاڑی کے نیچے دبا ہے؟',
    icons: ['run_over'],
    answers: 'yes_no',
    match: /gari ke n[ie]che|\bdaba hua|گاڑی کے نیچے|دبا ہوا|under the (car|vehicle|truck|bus)/,
  },
  vehicle_fire: {
    label: 'Vehicle on fire',
    question: 'کیا گاڑی میں آگ لگی ہے؟',
    icons: ['car_fire'],
    answers: 'yes_no',
    match: /gari (me|ko|se) (ag|dhu)|گاڑی (میں|کو) آگ|(car|vehicle).*(fire|burning)/,
  },
  fuel: {
    label: 'Fuel leaking',
    question: 'کیا پیٹرول بہہ رہا ہے؟',
    icons: ['petrol'],
    answers: 'yes_no',
    match: /(petrol|diesel|fuel|tel).*(beh|bah|leak|lik|gir)|(پیٹرول|پٹرول|ڈیزل|تیل).*(بہہ|لیک|گر)|fuel leak/,
  },
  overturned: {
    label: 'Overturned',
    question: 'کیا گاڑی الٹ گئی ہے؟',
    icons: ['overturned_car'],
    answers: 'yes_no',
    match: /\bulat|الٹ (گئی|گیا|چک)|overturn|flipped|rolled/,
  },
  on_road: {
    label: 'Lying in traffic',
    question: 'کیا زخمی ابھی سڑک پر ہے جہاں گاڑیاں چل رہی ہیں؟',
    icons: ['street', 'faint'],
    answers: 'yes_no',
    match: /(sa[rd]ak|road) (par|pe|ke bi(ch)+)|سڑک (پر|کے بیچ)|(on|middle of) the road/,
  },
  road_blocked: {
    label: 'Road blocked',
    question: 'کیا سڑک بند ہے؟',
    icons: ['road_barrier'],
    answers: 'yes_no',
    match:
      /(sa[rd]ak|road) (bilkul |abhi )?(band|block|khul)|trafic|سڑک (بالکل |ابھی )?(بند|بلاک|کھلی)|ٹریفک|road.*block|traffic/,
  },
  driver_fled: {
    label: 'Driver fled',
    question: 'کیا ٹکر مارنے والا بھاگ گیا ہے؟',
    icons: ['run_over', 'run'],
    answers: 'yes_no',
    match: /(driver|tak+ar).*(bhag|faraar|farar)|(ڈرائیور|ٹکر).*(بھاگ|فرار)|hit-and-run|driver.*(fled|left|ran)/,
  },
  vehicle_colour: {
    label: 'Vehicle colour',
    question: 'گاڑی کا رنگ کیا ہے؟',
    icons: ['car'],
    answers: 'choice',
    options: [
      { icon: 'car_white', label: 'سفید' },
      { icon: 'car_black', label: 'کالا' },
      { icon: 'car_red', label: 'سرخ' },
      { icon: 'car_blue', label: 'نیلا' },
      { icon: 'car_green', label: 'سبز' },
      { icon: 'something_else', label: 'کوئی اور' },
    ],
    match:
      /(gari|car|bike).*rang|rang.*(gari|car|bike)|(گاڑی|بائیک).*رنگ|colou?r.*(car|vehicle|bike)|(car|vehicle|bike).*colou?r/,
  },
  shot: {
    label: 'Shot',
    question: 'کیا کسی کو گولی لگی ہے؟',
    icons: ['gunshot'],
    answers: 'yes_no',
    match: /goli.*lag|گولی.*لگ|(anyone|been|he|she|they).*\bshot\b|gunshot/,
  },
  attacker_count: {
    label: 'Attackers',
    question: 'حملہ آور کتنے ہیں؟',
    icons: ['thief'],
    answers: 'number',
    match:
      /kitn\w* .*ghus|کتنے .*گھس|(hamla|hamle|dak[ua]|chor).*kitn|kitn\w* (hamla|dak[ua]|chor)|(حملہ|ڈاکو|چور).*کتنے|کتنے (حملہ|ڈاکو|چور)|how many (attacker|robber|men)/,
  },
  attacker_where: {
    label: 'Attacker is',
    question: 'حملہ آور اس وقت کہاں ہے؟',
    icons: ['thief'],
    answers: 'choice',
    options: [
      { icon: 'attacker_close', label: 'بالکل پاس' },
      { icon: 'attacker_in_house', label: 'اسی عمارت میں' },
      { icon: 'attacker_outside', label: 'باہر' },
      { icon: 'escape', label: 'فرار' },
    ],
    match:
      /(hamla|dak[ua]|chor|admi|vo shakhs).*(kaha|kidhar|chala g|bhag)|(حملہ|ڈاکو|چور|آدمی|وہ شخص).*(کہاں|کدھر|چلا گ|بھاگ)|\b(attacker|robber|he|man)\b.*(where|gone)|where.*(attacker|robber)/,
  },
  attacker_known: {
    label: 'Knows attacker',
    question: 'کیا حملہ آور جان پہچان کا ہے؟',
    icons: ['friend'],
    answers: 'yes_no',
    match: /jante|pehchan|rishtedar|shohar|جانتے|پہچان|رشتہ دار|شوہر|(know (him|them|the)|husband|relative)/,
  },
  attacker_vehicle: {
    label: 'Attacker travels',
    question: 'حملہ آور کس چیز پر ہے؟',
    icons: ['thief'],
    answers: 'choice',
    options: [
      { icon: 'walk', label: 'پیدل' },
      { icon: 'motorcycle', label: 'موٹر سائیکل' },
      { icon: 'car', label: 'گاڑی' },
    ],
    match:
      /kis (chiz|savari|gari) (par|pe)|(کس|کون سی) (چیز|سواری|گاڑی) پر|\b(attacker|robber|he)\b.*(\bcar\b|bike|on foot)/,
  },
  hiding: {
    label: 'Hiding',
    question: 'کیا چھپنے کی جگہ ملی ہے؟',
    icons: ['hiding'],
    answers: 'yes_no',
    match: /ch+up(e|a|i|ay|ne)? (hu|sak|ga|hai)|ch+upe|چھپ|\bhid(e|ing|den)\b/,
  },
};

// Words for the ready picture questions, for when the AI cannot be reached.
export const READY_WORDS = {
  attacker_near:
    /(hamla|dak[ua]|chor|admi|shakhs).*(abhi (bhi )?(vah|yah)|maujud|qarib|karib|nazdik)|(حملہ|ڈاکو|چور|آدمی|شخص).*(ابھی (بھی )?(وہاں|یہاں)|موجود|قریب|نزدیک)|(attacker|robber|\bhe\b|\bman\b).*(near|close|still there)/,
  safe_place: /me[h]?fo?u?z|\bsafe\b|محفوظ/,
  medical_kind:
    /(kya|kis chiz ki|kaisi) (taklif|takleef|bemari hui)|taklif kya|(کیا|کیسی|کس چیز کی) تکلیف|تکلیف کیا|what.*(symptom|problem|wrong)/,
  age_group: /\bum(a)?r\b|kitne sal|ba(ch)+a (hai|he|ya)|buzurg|عمر|کتنے سال|بچہ (ہے|یا)|بزرگ|\bage\b|how old|elderly/,
  fire_kind:
    /\bag kis|kis (chiz|jaga|kamre) (me|ko|par) ag|kaunse kamre|(^| )آگ کس|کس (چیز|جگہ|کمرے) (میں|کو|پر) آگ|کون سے کمرے|what.*(on fire|burning)/,
  accident_kind:
    /(kais[ae]|kis (chiz|gari)|kis tarah) (ka |ki |se )?(hadsa|acident|accident|takar)|hadsa kais|(gari|car).*\bya\b.*(bike|motor)|(کیسا|کس (چیز|گاڑی|طرح)) (کا |کی |سے )?(حادثہ|ایکسیڈنٹ|ٹکر)|حادثہ کیس|گاڑی.*(^| )یا .*(بائیک|موٹر)|(what kind|type) of accident/,
  danger_kind:
    /(kis|kais[ea]) (qism |tarah |kism )?(ka |ki |se )?khatra|dak[ua]|chor(i|on)?\b|(کس|کیسا) (قسم |طرح )?(کا |سے )?خطرہ|ڈاکو|ڈاکہ|(^| )چور|(robber|kidnap|kind of (danger|threat))/,
  weapon: /hath?[iy]+ar|banduk|banduq|bandoq|pistol|cha[qk]u|churi\b|ہتھیار|بندوق|پستول|چاقو|چھری|(weapon|gun|knife)/,
};

// What an answer leads to, most important first: ready questions and questions in the book.
export const LEADS_TO = {
  conscious: { no: ['breathing', 'moving', 'cpr', 'started'] },
  breathing: { no: ['choking', 'blue', 'illness', 'medicine'] },
  bleeding: { yes: ['wound_where', 'conscious'] },
  injured: { yes: ['hurt_count', 'wound_where', 'bleeding', 'conscious'] },
  trapped: { yes: ['smoke', 'floor', 'window', 'door', 'people_count'] },
  fire_kind: {
    building: ['others_inside', 'floor', 'storeys'],
    gas: ['gas', 'cylinder'],
    electric: ['power', 'shock'],
    vehicle: ['fuel', 'trapped'],
    smoke: ['breathing', 'window'],
  },
  medical_kind: {
    chest: ['breathing', 'illness', 'medicine', 'started', 'pain_level'],
    collapse: ['conscious', 'moving', 'stroke', 'illness'],
    seizure: ['seizure', 'started', 'illness'],
    birth: ['baby_coming', 'bleeding', 'started'],
    poison: ['swallowed', 'bitten', 'vomiting', 'started'],
    burn: ['wound_where', 'pain_level', 'breathing'],
  },
  accident_kind: {
    road: ['hurt_count', 'under_vehicle', 'fuel', 'vehicle_fire', 'on_road', 'driver_fled', 'road_blocked'],
    fall: ['can_walk', 'wound_where', 'broken', 'conscious'],
    drowning: ['in_water', 'breathing', 'conscious'],
    shock: ['shock', 'power', 'breathing'],
    collapse: ['trapped', 'people_count', 'gas'],
    machine: ['wound_where', 'bleeding', 'power'],
  },
  danger_kind: {
    harassment: ['attacker_near', 'safe_place', 'alone', 'place'],
    robbery: ['weapon', 'attacker_count', 'attacker_where', 'injured'],
    home: ['attacker_where', 'weapon', 'children', 'injured', 'door'],
    attack: ['injured', 'weapon', 'attacker_where', 'bleeding'],
    kidnap: ['attacker_vehicle', 'vehicle_colour', 'attacker_count'],
    breakin: ['attacker_where', 'hiding', 'door', 'weapon', 'attacker_count'],
  },
  weapon: { gun: ['shot', 'attacker_count'] },
  attacker_near: { yes: ['weapon', 'hiding', 'door'], no: ['injured', 'attacker_vehicle'] },
};
// ...and what any call of this kind needs.
export const USUAL = {
  fire: [
    'trapped',
    'others_inside',
    'smoke',
    'exit_clear',
    'floor',
    'window',
    'burned',
    'fire_size',
    'children',
    'roof',
    'fire_cause',
    'landmark',
  ],
  medical: [
    'conscious',
    'breathing',
    'age_group',
    'started',
    'illness',
    'medicine',
    'pain_where',
    'condition',
    'allergy',
    'alone',
    'door',
    'fever',
    'vomiting',
    'landmark',
  ],
  accident: [
    'conscious',
    'breathing',
    'bleeding',
    'hurt_count',
    'wound_where',
    'can_walk',
    'broken',
    'road_blocked',
    'children',
    'landmark',
  ],
  violence: [
    'attacker_near',
    'weapon',
    'injured',
    'attacker_count',
    'hiding',
    'door',
    'alone',
    'attacker_known',
    'children',
    'place',
    'landmark',
  ],
};
