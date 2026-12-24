// The dispatcher's question book: every further question the user can be asked with pictures, beside the
// eight basic ones in facts.js. One entry holds everything about a question, so adding one is one edit here.
//
//   label    its name on the operator's desk
//   ask      the question in Urdu, as shown to the user and told to the operator. No "you" or "he": the one
//            in need may be the user or someone else
//   icon     emoji above the question. Here and in answers: from 2019 or before, or older phones show a blank box
//   hint     when to choose it, for the AI
//   match    words that mean this question, in Urdu script, Roman Urdu (as written by plain() in ai/quick.js:
//            ee as i, oo as u, doubled letters single, w as v) and English
//   changes  the answer can change within minutes, so "is it still so?" asks again
//   urgent   answers that can kill in minutes
//   answers  value: [emoji, short Urdu label, the sentence the operator hears, English word for the desk]
const yesNo = (yes, no) => ({ yes: ['✅', 'ہاں', yes, 'Yes'], no: ['❌', 'نہیں', no, 'No'] });
const counted = (one, two, three, more) => ({
  1: ['1️⃣', 'ایک', one, '1'],
  2: ['2️⃣', 'دو', two, '2'],
  3: ['3️⃣', 'تین', three, '3'],
  4: ['4️⃣➕', 'چار یا زیادہ', more, '4 or more'],
});
const body = (of) => ({
  head: ['🤕', 'سر', of('سر'), 'Head'],
  chest: ['👕', 'سینہ', of('سینے'), 'Chest'],
  stomach: ['🤢', 'پیٹ', of('پیٹ'), 'Stomach'],
  back: ['🎒', 'کمر', of('کمر'), 'Back'],
  arm: ['💪', 'بازو', of('بازو'), 'Arm'],
  leg: ['🦵', 'ٹانگ', of('ٹانگ'), 'Leg'],
});

export const SCENARIOS = {
  // --- Any emergency ---------------------------------------------------------
  place: {
    label: 'Place',
    ask: 'یہ کس قسم کی جگہ ہے',
    icon: '📍',
    hint: 'what kind of place: home, road, shop, office, school (ghar hai ya dukaan?). Not the address.',
    match:
      /ghar (me|par|pe|hai|ya)|kis (jaga|tarah ki jaga)|kaisi jaga|kis qism ki jaga|گھر (میں|پر|ہے|یا)|کیسی جگہ|کس قسم کی جگہ|(at home|kind of place)/,
    answers: {
      home: ['🏠', 'گھر', 'یہ جگہ ایک گھر ہے۔', 'Home'],
      road: ['🛣️', 'سڑک', 'یہ جگہ سڑک ہے۔', 'Road'],
      shop: ['🏪', 'دکان', 'یہ جگہ دکان یا بازار ہے۔', 'Shop or market'],
      office: ['🏢', 'دفتر', 'یہ جگہ دفتر یا کام کی جگہ ہے۔', 'Workplace'],
      school: ['🏫', 'سکول', 'یہ جگہ سکول یا کالج ہے۔', 'School'],
      open: ['🌳', 'کھلی جگہ', 'یہ کھلی جگہ ہے۔', 'Open ground'],
    },
  },
  landmark: {
    label: 'Landmark',
    ask: 'قریب کیا نظر آ رہا ہے',
    icon: '👀',
    hint: 'a landmark or sign nearby (qareeb koi nishani? aas paas kya hai?)',
    match:
      /nishani|landmark|(as pas|karib|qarib|nazdik)( me| mein)? kya|نشانی|(آس پاس|قریب|نزدیک)( میں)? کیا|what.*(near|around)/,
    answers: {
      mosque: ['🕌', 'مسجد', 'قریب ایک مسجد ہے۔', 'Mosque'],
      school: ['🏫', 'سکول', 'قریب ایک سکول ہے۔', 'School'],
      hospital: ['🏥', 'ہسپتال', 'قریب ایک ہسپتال ہے۔', 'Hospital'],
      petrol: ['⛽', 'پیٹرول پمپ', 'قریب ایک پیٹرول پمپ ہے۔', 'Petrol pump'],
      market: ['🏪', 'بازار', 'قریب بازار ہے۔', 'Market'],
      park: ['🌳', 'پارک', 'قریب ایک پارک ہے۔', 'Park'],
    },
  },
  door: {
    label: 'Door',
    ask: 'کیا دروازہ کھلا ہے',
    icon: '🚪',
    changes: true,
    hint: 'is the door open or locked, can rescuers get in (darwaza khula hai? lock hai?)',
    match: /darva[jz]a.*(khul|band|lock)|دروازہ.*(کھلا|بند|لاک)|door.*(open|lock|closed)|(andar a sakt|اندر آ سکت)/,
    answers: {
      open: ['🔓', 'کھلا', 'دروازہ کھلا ہے۔', 'Open'],
      locked: ['🔒', 'بند', 'دروازہ بند ہے۔', 'Closed'],
    },
  },
  safe_now: {
    label: 'Safe place',
    ask: 'کیا یہ جگہ اس وقت محفوظ ہے',
    icon: '🛡️',
    changes: true,
    hint: 'are they in a safe place right now (mehfooz hain?)',
    match: /me[h]?fo?u?z|\bsafe\b|محفوظ/,
    answers: yesNo('انہوں نے بتایا ہے کہ وہ محفوظ جگہ پر ہیں۔', 'انہوں نے بتایا ہے کہ وہ محفوظ جگہ پر نہیں ہیں۔'),
  },
  alone: {
    label: 'Company',
    ask: 'کیا ساتھ کوئی اور موجود ہے',
    icon: '🧍',
    hint: 'are they alone, is anyone with them (akele hain? saath koi hai?)',
    match:
      /akel|(sath|pas) (me |mein )?(koi|kaun|kon)|koi (dusra )?(sath|pas)|اکیل|(ساتھ|پاس) (کوئی|کون)|کوئی (دوسرا )?(ساتھ|پاس)|alone|anyone (with|else)/,
    answers: {
      alone: ['🧍', 'اکیلے', 'وہاں ان کے ساتھ کوئی اور نہیں ہے۔', 'Alone'],
      company: ['🧑‍🤝‍🧑', 'کوئی ساتھ ہے', 'ان کے ساتھ کوئی اور موجود ہے۔', 'Someone is with them'],
    },
  },
  speaker: {
    label: 'Someone who can talk',
    ask: 'کیا قریب کوئی ایسا شخص ہے جو فون پر بات کر سکے',
    icon: '🗣️',
    hint: 'is anyone nearby who can talk on the phone (koi aur hai jo baat kar sake?)',
    match:
      /(koi|kisi) (dusra|dusre).*bat kar|jo bat kar|(کوئی|کسی) (دوسرا|دوسرے).*بات کر|جو بات کر|(someone|anyone).*(talk|speak)/,
    answers: yesNo('قریب کوئی ایسا شخص ہے جو بات کر سکتا ہے۔', 'قریب کوئی ایسا شخص نہیں ہے جو بات کر سکے۔'),
  },
  started: {
    label: 'Started',
    ask: 'یہ کتنی دیر پہلے ہوا',
    icon: '⏱️',
    hint: 'when it happened or began, how long ago (kab hua? kitni der se?)',
    match: /\bkab\b|kitni der (se|ho|hu|pehl)|کب |کب$|کتنی دیر (سے|ہو|پہل)|when did|how long|since when/,
    answers: {
      now: ['⏱️', 'ابھی ابھی', 'یہ ابھی ابھی ہوا ہے۔', 'Just now'],
      hour: ['🕐', 'ایک گھنٹے کے اندر', 'یہ پچھلے ایک گھنٹے کے اندر ہوا ہے۔', 'Within the hour'],
      longer: ['🌗', 'زیادہ دیر پہلے', 'یہ ایک گھنٹے سے زیادہ پہلے ہوا ہے۔', 'Over an hour ago'],
    },
  },
  service: {
    label: 'Asked for',
    ask: 'کس کی ضرورت ہے',
    icon: '🆘',
    hint: 'which service they need: ambulance, police or fire brigade (police chahiye ya ambulance?)',
    match:
      /(police|polis|ambulance|ambulans|fire brigade|kis chiz|kis ki|kya).*(chahi|zarurat)|(پولیس|ایمبولینس|فائر بریگیڈ|کس چیز|کس کی|کیا).*(چاہی|ضرورت)|need.*(police|ambulance|fire)|which service/,
    answers: {
      ambulance: ['🚑', 'ایمبولینس', 'انہوں نے ایمبولینس مانگی ہے۔', 'Ambulance'],
      police: ['🚓', 'پولیس', 'انہوں نے پولیس مانگی ہے۔', 'Police'],
      fire: ['🚒', 'فائر بریگیڈ', 'انہوں نے فائر بریگیڈ مانگی ہے۔', 'Fire brigade'],
    },
  },
  children: {
    label: 'Children there',
    ask: 'کیا وہاں بچے بھی ہیں',
    icon: '🧒',
    hint: 'are there children there (bachay bhi hain?)',
    match: /ba(ch)+(e|a|ay|on|y)?\b.*(hai|he|ho|andar|sath)|بچے.*(ہیں|ہے|اندر|ساتھ)|(any|are there).*(child|kid)/,
    answers: yesNo('وہاں بچے بھی ہیں۔', 'وہاں بچے نہیں ہیں۔'),
  },
  hurt_count: {
    label: 'How many injured',
    ask: 'کتنے لوگ زخمی ہیں',
    icon: '🤕',
    hint: 'how many people are injured (kitne zakhmi hain?)',
    match:
      /kitn\w* (log |logon |afrad |bande |banday )?(ko )?(zakhmi|chot)|کتنے (لوگ |افراد |بندے )?زخمی|how many.*(injured|hurt)/,
    answers: counted('ایک شخص زخمی ہے۔', 'دو لوگ زخمی ہیں۔', 'تین لوگ زخمی ہیں۔', 'چار یا اس سے زیادہ لوگ زخمی ہیں۔'),
  },
  wound_where: {
    label: 'Wound',
    ask: 'چوٹ جسم کے کس حصے پر ہے',
    icon: '🩹',
    hint: 'where on the body the wound, injury or bleeding is (zakhm kahan hai? khoon kahan se beh raha hai?)',
    match:
      /(zakhm|chot|kh[ou]n).*(kaha|kidhar|kis hise|kis jaga)|(kaha|kidhar) (se )?(kh[ou]n|chot|zakhm)|(زخم|چوٹ|خون).*(کہاں|کدھر|کس حصے|کس جگہ)|(کہاں|کدھر) (سے )?(خون|چوٹ|زخم)|where.*(wound|injury|bleeding|hurt)/,
    answers: body((part) => `چوٹ ${part} پر ہے۔`),
  },
  can_walk: {
    label: 'Can walk',
    ask: 'کیا چلنا ممکن ہے',
    icon: '🚶',
    changes: true,
    hint: 'can the person walk or stand (chal sakte hain? khare ho sakte hain?)',
    match:
      /^(?!.*(ga+ri|lift|phone|گاڑی|لفٹ|فون)).*((chal|khar\w* ho|uth) (nahi )?sak|(چل|کھڑے ہو|کھڑا ہو|اٹھ) (نہیں )?سک)|can.*(walk|stand)/,
    answers: yesNo('وہ چل سکتے ہیں۔', 'وہ چل نہیں سکتے۔'),
  },
  condition: {
    label: 'Condition',
    ask: 'حالت پہلے سے کیسی ہے',
    icon: '📈',
    changes: true,
    hint: 'is the condition better, the same or worse than before (tabiyat kaisi hai ab? halat kharab ho rahi hai?)',
    match:
      /(halat|tabiyat|tabiat|tabyat).*(kais|kharab|behtar|ab)|(حالت|طبیعت).*(کیسی|خراب|بہتر|اب)|(getting|any|feeling) (worse|better)/,
    answers: {
      better: ['📈', 'بہتر', 'انہوں نے بتایا ہے کہ حالت پہلے سے بہتر ہے۔', 'Better'],
      same: ['➡️', 'ویسی ہی', 'انہوں نے بتایا ہے کہ حالت پہلے جیسی ہے۔', 'The same'],
      worse: ['📉', 'خراب', 'انہوں نے بتایا ہے کہ حالت پہلے سے خراب ہے۔', 'Worse'],
    },
  },
  fire_here: {
    label: 'Fire there',
    ask: 'کیا وہاں آگ لگی ہے',
    icon: '🔥',
    changes: true,
    urgent: ['yes'],
    hint: 'is there a fire, when the call is not already about a fire (aag bhi lagi hai?)',
    match:
      /\bag (bhi |to |abhi bhi |abhi )*(lagi|lag|hai|jal)|(^| )آگ (بھی |تو |ابھی بھی |ابھی )*(لگی|لگ|ہے|جل)|(is there|any).*fire/,
    answers: yesNo('وہاں آگ لگی ہے۔', 'وہاں آگ نہیں لگی۔'),
  },
  power: {
    label: 'Electricity',
    ask: 'کیا بجلی بند ہے',
    icon: '⚡',
    changes: true,
    hint: 'is the electricity switched off (bijli band hai?)',
    match: /bijli.*(band|of|chal)|main switch|بجلی.*(بند|چل)|مین سوئچ|(electricity|power).*(off|on)/,
    answers: {
      off: ['🔌', 'بند', 'بجلی بند ہے۔', 'Off'],
      on: ['💡', 'چل رہی ہے', 'بجلی چل رہی ہے۔', 'On'],
    },
  },

  // --- Medical ---------------------------------------------------------------
  problem: {
    label: 'Problem',
    ask: 'تکلیف کیا ہے',
    icon: '🩺',
    hint: 'what the medical problem or symptom is (kya takleef hai? kya hua mareez ko?)',
    match:
      /(kya|kis chiz ki|kaisi) (taklif|takleef|bemari hui)|taklif kya|(کیا|کیسی|کس چیز کی) تکلیف|تکلیف کیا|what.*(symptom|problem|wrong)/,
    urgent: ['chest', 'fit'],
    answers: {
      chest: ['💔', 'سینے میں درد', 'سینے میں درد ہے۔', 'Chest pain'],
      breath: ['🌬️', 'سانس کی تکلیف', 'سانس کی تکلیف ہے۔', 'Trouble breathing'],
      faint: ['😵', 'گر گئے', 'متاثرہ شخص گر گیا ہے۔', 'Collapsed'],
      fit: ['🥴', 'جھٹکے', 'جسم کو جھٹکے لگ رہے ہیں۔', 'Fit'],
      wound: ['🩹', 'چوٹ', 'چوٹ لگی ہے۔', 'Injury'],
      poison: ['☠️', 'زہریلی چیز', 'کوئی زہریلی چیز اندر گئی ہے۔', 'Poison'],
      birth: ['🤰', 'بچے کی پیدائش', 'بچے کی پیدائش کا معاملہ ہے۔', 'Childbirth'],
      other: ['🤒', 'کچھ اور', 'تکلیف ان تصویروں میں سے کوئی نہیں ہے۔', 'Something else'],
    },
  },
  pain_where: {
    label: 'Pain',
    ask: 'درد کہاں ہے',
    icon: '😣',
    hint: 'where the pain is (dard kahan ho raha hai? seene mein dard?)',
    match:
      /dard.*(kaha|kidhar|kis)|(kaha|kidhar|kis jaga) dard|(sine|sar|pet|kamar|bazu|tang) m\w* dard|درد.*(کہاں|کدھر|کس)|(کہاں|کدھر|کس جگہ) درد|(سینے|سر|پیٹ|کمر|بازو|ٹانگ) میں درد|where.*pain|(chest|head|stomach) pain/,
    answers: body((part) => `درد ${part} میں ہے۔`),
  },
  pain_level: {
    label: 'Pain level',
    ask: 'درد کتنا ہے',
    icon: '🌡️',
    changes: true,
    hint: 'how bad the pain is (dard kitna hai?)',
    match: /dard.*(kitn|zyada|zada|tez)|kitn\w* dard|درد.*(کتنا|زیادہ|تیز)|کتنا درد|how (bad|much).*pain/,
    answers: {
      mild: ['🙂', 'ہلکا', 'درد ہلکا ہے۔', 'Mild'],
      strong: ['😣', 'کافی', 'درد کافی ہے۔', 'Strong'],
      severe: ['😭', 'ناقابل برداشت', 'درد ناقابل برداشت ہے۔', 'Unbearable'],
    },
  },
  illness: {
    label: 'Known illness',
    ask: 'پہلے سے کون سی بیماری ہے',
    icon: '📋',
    hint: 'an illness they already have: heart, sugar, blood pressure, asthma, epilepsy (pehle se koi bimari? sugar ke mareez hain?)',
    match:
      /b[ie]mari|(sugar|shugar|bp|blood presure|blood pressure|dil|dama|mirgi) (ka|ke|ki) (mari|masla)|بیماری|(شوگر|بلڈ پریشر|دل|دمے|دمہ|مرگی) (کا|کے|کی) (مری|مسئلہ)|(medical history|diabet|asthma|heart (disease|patient|problem))/,
    answers: {
      heart: ['❤️', 'دل', 'پہلے سے دل کی بیماری ہے۔', 'Heart'],
      sugar: ['🩸', 'شوگر', 'پہلے سے شوگر کی بیماری ہے۔', 'Diabetes'],
      pressure: ['🩺', 'بلڈ پریشر', 'پہلے سے بلڈ پریشر کی بیماری ہے۔', 'Blood pressure'],
      asthma: ['🌬️', 'دمہ', 'پہلے سے دمے کی بیماری ہے۔', 'Asthma'],
      epilepsy: ['🧠', 'مرگی', 'پہلے سے مرگی کی بیماری ہے۔', 'Epilepsy'],
      none: ['❌', 'کوئی نہیں', 'پہلے سے ان میں سے کوئی بیماری نہیں ہے۔', 'None of these'],
    },
  },
  medicine: {
    label: 'Medicine taken',
    ask: 'کیا دوا لی ہے',
    icon: '💊',
    hint: 'have they taken or been given their medicine (dawai li hai? inhaler diya?)',
    match:
      /(dava|davai|goli|inhaler|insulin).*\b(li|di|khai|leta|lete|le)\b|(دوا|دوائی|گولی|انہیلر|انسولین).*( لی| دی| کھائی| لیتے)|(taken|given|take|any).*(medicine|medication|pill|inhaler)/,
    answers: yesNo('انہوں نے بتایا ہے کہ دوا لی گئی ہے۔', 'انہوں نے بتایا ہے کہ دوا نہیں لی گئی۔'),
  },
  allergy: {
    label: 'Allergy',
    ask: 'کیا کسی چیز سے الرجی ہے',
    icon: '🤧',
    hint: 'any allergy (allergy hai?)',
    match: /al[ae]rg[iy]|الرجی|allerg/,
    answers: yesNo('کسی چیز سے الرجی ہے۔', 'کسی چیز سے الرجی نہیں ہے۔'),
  },
  age_group: {
    label: 'Age',
    ask: 'مریض کی عمر کیا ہے',
    icon: '🎂',
    hint: 'how old the person in need is, or whether it is a child (umar kya hai? bacha hai ya bara?)',
    match: /\bum(a)?r\b|kitne sal|ba(ch)+a (hai|he|ya)|buzurg|عمر|کتنے سال|بچہ (ہے|یا)|بزرگ|\bage\b|how old|elderly/,
    answers: {
      baby: ['👶', 'شیر خوار', 'متاثرہ شخص ایک شیر خوار بچہ ہے۔', 'Baby'],
      child: ['🧒', 'بچہ', 'متاثرہ شخص ایک بچہ ہے۔', 'Child'],
      adult: ['🧑', 'جوان', 'متاثرہ شخص بالغ ہے۔', 'Adult'],
      elderly: ['🧓', 'بزرگ', 'متاثرہ شخص بزرگ ہے۔', 'Elderly'],
    },
  },
  gender: {
    label: 'Man or woman',
    ask: 'مریض مرد ہے یا عورت',
    icon: '🚻',
    hint: 'is the person in need male or female (mard hai ya aurat?)',
    match:
      /(mard|admi|larka).*(aurat|larki)|(aurat|larki).*(mard|admi|larka)|(مرد|آدمی|لڑکا).*(عورت|لڑکی)|(عورت|لڑکی).*(مرد|آدمی|لڑکا)|(male|man).*(female|woman)|gender/,
    answers: {
      man: ['👨', 'مرد', 'متاثرہ شخص مرد ہے۔', 'Male'],
      woman: ['👩', 'عورت', 'متاثرہ شخص عورت ہے۔', 'Female'],
    },
  },
  pregnant: {
    label: 'Pregnant',
    ask: 'کیا مریضہ حاملہ ہیں',
    icon: '🤰',
    hint: 'is she pregnant (hamila hain? umeed se hain?)',
    match: /hamila|umid se|pregnant|حاملہ|امید سے/,
    answers: yesNo('مریضہ حاملہ ہیں۔', 'مریضہ حاملہ نہیں ہیں۔'),
  },
  baby_coming: {
    label: 'Baby coming',
    ask: 'کیا بچہ ابھی پیدا ہو رہا ہے',
    icon: '👶',
    changes: true,
    urgent: ['yes'],
    hint: 'is the baby being born now, has labour started (bacha paida ho raha hai? dard shuru?)',
    match: /ba(ch)+a.*(paida|nikal|a raha)|delivery|labou?r|بچہ.*(پیدا|نکل|آ رہا)|ڈیلیوری|baby.*(coming|born)/,
    answers: yesNo('بچہ ابھی پیدا ہو رہا ہے۔', 'بچہ ابھی پیدا نہیں ہو رہا۔'),
  },
  seizure: {
    label: 'Fit now',
    ask: 'کیا جسم کو جھٹکے لگ رہے ہیں',
    icon: '🥴',
    changes: true,
    urgent: ['yes'],
    hint: 'is the body shaking, a fit or seizure (jhatke lag rahe hain? daura para hai?)',
    match: /jhatk|\bdaura|kanp|(جھٹک|دورہ|کانپ)|seizure|shaking|convuls/,
    answers: yesNo('جسم کو جھٹکے لگ رہے ہیں۔', 'جسم کو جھٹکے نہیں لگ رہے۔'),
  },
  moving: {
    label: 'Moving',
    ask: 'کیا جسم میں حرکت ہے',
    icon: '🖐️',
    changes: true,
    urgent: ['no'],
    hint: 'is the person moving or reacting (hil rahe hain? harkat hai?)',
    match: /harkat|\bhil (rah|nahi)|حرکت|(^| )ہل (رہ|نہیں)|\bmoving\b|respond/,
    answers: yesNo('متاثرہ شخص حرکت کر رہا ہے۔', 'متاثرہ شخص حرکت نہیں کر رہا۔'),
  },
  stroke: {
    label: 'Face or arm weak',
    ask: 'کیا چہرہ یا بازو ایک طرف سے لٹک گیا ہے',
    icon: '😐',
    urgent: ['yes'],
    hint: 'signs of a stroke: face drooping, one arm weak (chehra terha? falij?)',
    match:
      /falij|chehra.*(terh|latk)|(bazu|hath).*(sun|kamzor)|فالج|چہرہ.*(ٹیڑھ|لٹک)|(بازو|ہاتھ).*(سن|کمزور)|stroke|face.*droop|arm.*weak/,
    answers: yesNo('چہرہ یا بازو ایک طرف سے لٹک گیا ہے۔', 'چہرہ یا بازو ایک طرف سے نہیں لٹکا۔'),
  },
  choking: {
    label: 'Choking',
    ask: 'کیا گلے میں کچھ پھنسا ہے',
    icon: '😮',
    changes: true,
    urgent: ['yes'],
    hint: 'is something stuck in the throat (gale mein kuch phansa hai?)',
    match: /gal[ea].*(phans|atk)|گلے.*(پھنس|اٹک)|chok|throat/,
    answers: yesNo('گلے میں کچھ پھنسا ہوا ہے۔', 'گلے میں کچھ نہیں پھنسا۔'),
  },
  blue: {
    label: 'Blue lips',
    ask: 'کیا ہونٹ نیلے پڑ گئے ہیں',
    icon: '👄',
    changes: true,
    urgent: ['yes'],
    hint: 'have the lips or face turned blue (hont neelay hain?)',
    match: /nil[ea]|hont|نیل[ےا]|ہونٹ|(lips|face|skin).*blue|turned blue/,
    answers: yesNo('ہونٹ نیلے پڑ گئے ہیں۔', 'ہونٹ نیلے نہیں ہیں۔'),
  },
  vomiting: {
    label: 'Vomiting',
    ask: 'کیا الٹی آ رہی ہے',
    icon: '🤮',
    changes: true,
    hint: 'are they vomiting (ulti ho rahi hai?)',
    match: /\bulti|\bqa[iy]\b|الٹی|(^| )قے|vomit|throwing up/,
    answers: yesNo('الٹی آ رہی ہے۔', 'الٹی نہیں آ رہی۔'),
  },
  fever: {
    label: 'Fever',
    ask: 'کیا بخار ہے',
    icon: '🤒',
    hint: 'is there a fever (bukhar hai?)',
    match: /bukhar|بخار|fever|temperature/,
    answers: yesNo('بخار ہے۔', 'بخار نہیں ہے۔'),
  },
  swallowed: {
    label: 'Swallowed',
    ask: 'کیا چیز کھائی یا پی ہے',
    icon: '🧪',
    hint: 'what poison, pills or chemical they ate or drank (kya khaya hai? zeher piya?)',
    match:
      /zeh[ea]?r|(kya|kuch) (khaya|khayi|piya|pia|pi)|زہر|(کیا|کچھ) (کھایا|پیا)|(swallow|poison|eaten|drunk|overdose)/,
    answers: {
      pills: ['💊', 'گولیاں', 'انہوں نے گولیاں بتائی ہیں۔', 'Pills'],
      chemical: ['🧴', 'کیمیکل', 'انہوں نے کیمیکل بتایا ہے۔', 'Chemical'],
      food: ['🍲', 'کھانا', 'انہوں نے خراب کھانا بتایا ہے۔', 'Bad food'],
      none: ['❌', 'کچھ نہیں', 'ایسی کوئی چیز نہیں کھائی یا پی گئی۔', 'Nothing'],
    },
  },
  bitten: {
    label: 'Bitten by',
    ask: 'کس چیز نے کاٹا ہے',
    icon: '🐍',
    hint: 'a bite or sting: snake, dog, insect (saanp ne kaata? kutte ne kaata?)',
    match: /\bkat(a|i|e)\b|sanp|bi(ch)+u|کاٹا|سانپ|بچھو|(bite|bitten|sting|stung|snake)/,
    answers: {
      snake: ['🐍', 'سانپ', 'انہوں نے سانپ کا کاٹنا بتایا ہے۔', 'Snake'],
      dog: ['🐕', 'کتا', 'انہوں نے کتے کا کاٹنا بتایا ہے۔', 'Dog'],
      insect: ['🦂', 'بچھو یا کیڑا', 'انہوں نے بچھو یا کیڑے کا کاٹنا بتایا ہے۔', 'Scorpion or insect'],
      none: ['❌', 'کسی نے نہیں', 'کسی جانور نے نہیں کاٹا۔', 'Nothing'],
    },
  },
  shock: {
    label: 'Touching current',
    ask: 'کیا جسم ابھی بجلی کی تار سے لگا ہوا ہے',
    icon: '⚡',
    changes: true,
    urgent: ['yes'],
    hint: 'electric shock: is the person still touching the wire (current laga hai? taar se laga hua hai?)',
    match: /cur+ent|\bkar[ae]nt|\btar\b.*(lag|chu)|کرنٹ|تار.*(لگ|چھو)|electr\w* shock|touching.*wire/,
    answers: yesNo('جسم ابھی بجلی کی تار سے لگا ہوا ہے۔', 'جسم اب بجلی کی تار سے نہیں لگا ہوا۔'),
  },
  in_water: {
    label: 'In the water',
    ask: 'کیا متاثرہ شخص ابھی پانی میں ہے',
    icon: '🌊',
    changes: true,
    urgent: ['yes'],
    hint: 'drowning: is the person still in the water (pani mein hai? doob raha hai?)',
    match: /\bdo?ub|pani (me|se)|ڈوب|پانی (میں|سے)|drown|in the water/,
    answers: yesNo('متاثرہ شخص ابھی پانی میں ہے۔', 'متاثرہ شخص اب پانی میں نہیں ہے۔'),
  },
  burned: {
    label: 'Burned',
    ask: 'کیا کوئی جلا ہے',
    icon: '♨️',
    hint: 'is anyone burned (koi jala hai? jhulas gaya?)',
    match:
      /(koi|kaun|kitn\w*|jism|hath) (log )?jal(a|i|e|ay)?\b|jhuls|jhulas|(کوئی|کون|جسم|ہاتھ) جل|جھلس|\bburn(s|t|ed)?\b/,
    answers: yesNo('کوئی جلا ہے۔', 'کوئی نہیں جلا۔'),
  },
  broken: {
    label: 'Broken bone',
    ask: 'کیا ہڈی ٹوٹی لگ رہی ہے',
    icon: '🦴',
    hint: 'does a bone look broken (haddi tooti hai? fracture?)',
    match: /hadi|frac|ہڈی|فریکچر|broken|fracture/,
    answers: yesNo('انہیں ہڈی ٹوٹی ہوئی لگ رہی ہے۔', 'انہیں ہڈی ٹوٹی ہوئی نہیں لگ رہی۔'),
  },
  cpr: {
    label: 'Can give CPR',
    ask: 'کیا وہاں کوئی سینہ دبا کر سانس بحال کرنا جانتا ہے',
    icon: '👐',
    hint: 'is anyone there able to give CPR or first aid (koi CPR kar sakta hai?)',
    match: /\bcpr\b|first aid|سی پی آر|فرسٹ ایڈ|ابتدائی طبی/,
    answers: yesNo('وہاں کوئی یہ کرنا جانتا ہے۔', 'وہاں کوئی یہ کرنا نہیں جانتا۔'),
  },

  // --- Fire ------------------------------------------------------------------
  fire_where: {
    label: 'Burning',
    ask: 'آگ کس جگہ لگی ہے',
    icon: '🔥',
    hint: 'what is on fire: kitchen, room, whole building, vehicle, outside (aag kis cheez mein lagi hai? kaunse kamre mein?)',
    match:
      /\bag kis|kis (chiz|jaga|kamre) (me|ko|par) ag|kaunse kamre|(^| )آگ کس|کس (چیز|جگہ|کمرے) (میں|کو|پر) آگ|کون سے کمرے|what.*(on fire|burning)/,
    answers: {
      kitchen: ['🍳', 'باورچی خانہ', 'آگ باورچی خانے میں ہے۔', 'Kitchen'],
      room: ['🛏️', 'کمرہ', 'آگ ایک کمرے میں ہے۔', 'A room'],
      building: ['🏢', 'پوری عمارت', 'آگ پوری عمارت میں ہے۔', 'Whole building'],
      vehicle: ['🚗', 'گاڑی', 'آگ گاڑی میں ہے۔', 'Vehicle'],
      outside: ['🌾', 'باہر', 'آگ عمارت سے باہر ہے۔', 'Outside'],
    },
  },
  fire_cause: {
    label: 'Cause',
    ask: 'آگ کس چیز سے لگی',
    icon: '❓',
    hint: 'how the fire started (aag kaise lagi? short circuit? cylinder phata?)',
    match:
      /\bag (kaise|kaisay|kis vaja)|short circuit|kaise lagi|(^| )آگ (کیسے|کس وجہ)|کیسے لگی|شارٹ سرکٹ|how.*fire.*start|cause/,
    answers: {
      gas: ['🛢️', 'گیس', 'انہوں نے آگ کی وجہ گیس بتائی ہے۔', 'Gas'],
      power: ['⚡', 'بجلی', 'انہوں نے آگ کی وجہ بجلی بتائی ہے۔', 'Electricity'],
      cooking: ['🍳', 'چولہا', 'انہوں نے آگ کی وجہ چولہا بتائی ہے۔', 'Cooking'],
      other: ['🕯️', 'کچھ اور', 'انہوں نے آگ کی وجہ کچھ اور بتائی ہے۔', 'Something else'],
    },
  },
  fire_size: {
    label: 'Fire',
    ask: 'آگ کتنی بڑی ہے',
    icon: '🔥',
    changes: true,
    hint: 'how big the fire is, is it spreading or out (aag kitni hai? phail rahi hai? bujh gayi?)',
    match:
      /\bag\b.*(kitn|phail|bujh|bar[ih]|choti|control)|(^| )آگ.*(کتنی|پھیل|بجھ|بڑی|چھوٹی|قابو)|(how big|spreading|fire out)/,
    answers: {
      small: ['🕯️', 'چھوٹی', 'آگ چھوٹی ہے۔', 'Small'],
      big: ['🔥', 'بڑی', 'آگ بڑی ہے۔', 'Big'],
      spreading: ['🔥🔥', 'پھیل رہی ہے', 'آگ پھیل رہی ہے۔', 'Spreading'],
      out: ['💨', 'بجھ گئی', 'آگ بجھ گئی ہے۔', 'Out'],
    },
  },
  smoke: {
    label: 'Smoke',
    ask: 'کیا دھواں بھر رہا ہے',
    icon: '💨',
    changes: true,
    urgent: ['yes'],
    hint: 'is there smoke where they are (dhuan hai? dhuan nazar aa raha hai?)',
    match: /dh?u(v|w)?an|dhoan|دھواں|دھوئیں|smoke/,
    answers: yesNo('جہاں وہ ہیں وہاں دھواں بھر رہا ہے۔', 'جہاں وہ ہیں وہاں دھواں نہیں ہے۔'),
  },
  got_out: {
    label: 'Got out',
    ask: 'کیا عمارت سے باہر آ گئے ہیں',
    icon: '🏃',
    changes: true,
    hint: 'are they already outside or still inside (bahar aa gaye? abhi andar hain?)',
    match:
      /bahar (a |nikal |hai|he|ho)|(andar|ander) (hi )?(hai|he|ho) (ya|ke)|باہر (آ |نکل |ہیں|ہے)|اندر (ہی )?(ہیں|ہے) یا|(are|still|already).*(outside|inside)/,
    answers: {
      yes: ['🌳', 'باہر', 'وہ باہر آ گئے ہیں۔', 'Outside'],
      no: ['🏠', 'اندر', 'وہ ابھی اندر ہیں۔', 'Still inside'],
    },
  },
  others_inside: {
    label: 'Others inside',
    ask: 'کیا اندر کوئی اور ہے',
    icon: '👥',
    changes: true,
    hint: 'is anyone else still inside (andar koi aur hai?)',
    match:
      /(andar|ander).*(koi|kaun|kon)|(koi|kaun|kon).*(andar|ander)|اندر.*(کوئی|کون)|(کوئی|کون).*اندر|(anyone|anybody|people).*inside/,
    answers: yesNo('اندر اور لوگ بھی ہیں۔', 'اندر کوئی اور نہیں ہے۔'),
  },
  exit_clear: {
    label: 'Way out',
    ask: 'کیا باہر جانے کا راستہ کھلا ہے',
    icon: '🚪',
    changes: true,
    hint: 'is there a clear way out, stairs or exit (rasta khula hai? seerhiyan theek hain?)',
    match: /rasta|sirhi|sidhi|(باہر جانے کا |نکلنے کا )?راستہ|سیڑھی|(way out|exit|stairs)/,
    answers: yesNo('باہر جانے کا راستہ کھلا ہے۔', 'باہر جانے کا راستہ بند ہے۔'),
  },
  window: {
    label: 'Window',
    ask: 'کیا قریب کوئی کھڑکی ہے',
    icon: '🖼️',
    hint: 'is there a window they can reach (khirki hai?)',
    match: /khi[rd]ki|کھڑکی|window/,
    answers: yesNo('قریب ایک کھڑکی ہے۔', 'قریب کوئی کھڑکی نہیں ہے۔'),
  },
  roof: {
    label: 'Roof',
    ask: 'کیا چھت پر جانا ممکن ہے',
    icon: '🏠',
    changes: true,
    hint: 'can they get to the roof (chhat par ja sakte hain?)',
    match: /ch+at\b|چھت|roof/,
    answers: yesNo('وہ چھت پر جا سکتے ہیں۔', 'وہ چھت پر نہیں جا سکتے۔'),
  },
  storeys: {
    label: 'Storeys',
    ask: 'عمارت کتنی منزل کی ہے',
    icon: '🏢',
    hint: 'how many storeys the building has. Not the floor the person is on.',
    match:
      /kitn\w* (manzil|flor|floor)\w*( ki| hai| hain| he|$)(?! (par|pe|pr|per))|(کتنی|کتنے) (منزل|فلور)[^\s]*( کی| ہیں| ہے|$)|how many (floors|storeys|stories)/,
    answers: {
      1: ['1️⃣', 'ایک', 'عمارت ایک منزل کی ہے۔', '1'],
      2: ['2️⃣', 'دو', 'عمارت دو منزل کی ہے۔', '2'],
      3: ['3️⃣', 'تین', 'عمارت تین منزل کی ہے۔', '3'],
      4: ['4️⃣', 'چار', 'عمارت چار منزل کی ہے۔', '4'],
      5: ['5️⃣➕', 'پانچ یا زیادہ', 'عمارت پانچ یا اس سے زیادہ منزلوں کی ہے۔', '5 or more'],
    },
  },
  gas: {
    label: 'Gas smell',
    ask: 'کیا گیس کی بو آ رہی ہے',
    icon: '👃',
    changes: true,
    urgent: ['yes'],
    hint: 'is there a smell of gas or a leak (gas ki boo? gas leak?)',
    match: /\bgas\b(?!.*cylinder)|گیس(?!.*سلنڈر)|smell gas/,
    answers: yesNo('گیس کی بو آ رہی ہے۔', 'گیس کی بو نہیں آ رہی۔'),
  },
  cylinder: {
    label: 'Cylinder or fuel',
    ask: 'کیا آگ کے پاس سلنڈر یا تیل پڑا ہے',
    icon: '🛢️',
    hint: 'a gas cylinder, fuel or something explosive near the fire (cylinder para hai?)',
    match: /c[iy]l[ie]nder|silender|سلنڈر|دھماک|dhamak|explo/,
    answers: yesNo('آگ کے پاس سلنڈر یا تیل ہے۔', 'آگ کے پاس سلنڈر یا تیل نہیں ہے۔'),
  },

  // --- Road accident ---------------------------------------------------------
  crash_type: {
    label: 'Accident',
    ask: 'حادثہ کس چیز کا ہے',
    icon: '💥',
    hint: 'what kind of accident or which vehicle (kis cheez ka accident? gaari thi ya bike?)',
    match:
      /(kais[ae]|kis (chiz|gari)|kis tarah) (ka |ki |se )?(hadsa|acident|accident|takar)|hadsa kais|(gari|car).*\bya\b.*(bike|motor)|(کیسا|کس (چیز|گاڑی|طرح)) (کا |کی |سے )?(حادثہ|ایکسیڈنٹ|ٹکر)|حادثہ کیس|گاڑی.*(^| )یا .*(بائیک|موٹر)|(what kind|type) of accident/,
    answers: {
      car: ['🚗', 'گاڑی', 'یہ گاڑی کا حادثہ ہے۔', 'Car'],
      bike: ['🏍️', 'موٹر سائیکل', 'یہ موٹر سائیکل کا حادثہ ہے۔', 'Motorcycle'],
      bus: ['🚌', 'بس', 'یہ بس کا حادثہ ہے۔', 'Bus'],
      truck: ['🚚', 'ٹرک', 'یہ ٹرک کا حادثہ ہے۔', 'Truck'],
      walker: ['🚶', 'پیدل شخص', 'پیدل چلنے والے شخص کو ٹکر لگی ہے۔', 'Pedestrian hit'],
      fall: ['🧗', 'اونچائی سے گرنا', 'کوئی اونچائی سے گرا ہے۔', 'Fall'],
    },
  },
  vehicles_count: {
    label: 'Vehicles',
    ask: 'کتنی گاڑیاں ہیں',
    icon: '🚗',
    hint: 'how many vehicles are involved (kitni gaariyan?)',
    match: /kitn\w* (gari|bike|vehicle)|کتنی گاڑی|how many (cars|vehicles)/,
    answers: counted('ایک گاڑی ہے۔', 'دو گاڑیاں ہیں۔', 'تین گاڑیاں ہیں۔', 'چار یا اس سے زیادہ گاڑیاں ہیں۔'),
  },
  under_vehicle: {
    label: 'Under a vehicle',
    ask: 'کیا کوئی گاڑی کے نیچے دبا ہے',
    icon: '🚙',
    changes: true,
    urgent: ['yes'],
    hint: 'is someone under or crushed by a vehicle (gaari ke neeche koi hai?)',
    match: /gari ke n[ie]che|\bdaba hua|گاڑی کے نیچے|دبا ہوا|under the (car|vehicle|truck|bus)/,
    answers: yesNo('کوئی گاڑی کے نیچے دبا ہوا ہے۔', 'کوئی گاڑی کے نیچے نہیں دبا۔'),
  },
  vehicle_fire: {
    label: 'Vehicle on fire',
    ask: 'کیا گاڑی میں آگ لگی ہے',
    icon: '🔥🚗',
    changes: true,
    urgent: ['yes'],
    hint: 'is the vehicle on fire (gaari mein aag lagi hai?)',
    match: /gari (me|ko|se) (ag|dhu)|گاڑی (میں|کو) آگ|(car|vehicle).*(fire|burning)/,
    answers: yesNo('گاڑی میں آگ لگی ہے۔', 'گاڑی میں آگ نہیں لگی۔'),
  },
  fuel: {
    label: 'Fuel leaking',
    ask: 'کیا پیٹرول بہہ رہا ہے',
    icon: '⛽',
    changes: true,
    hint: 'is petrol or fuel leaking (petrol beh raha hai? leak?)',
    match: /(petrol|diesel|fuel|tel).*(beh|bah|leak|lik|gir)|(پیٹرول|پٹرول|ڈیزل|تیل).*(بہہ|لیک|گر)|fuel leak/,
    answers: yesNo('پیٹرول بہہ رہا ہے۔', 'پیٹرول نہیں بہہ رہا۔'),
  },
  overturned: {
    label: 'Overturned',
    ask: 'کیا گاڑی الٹ گئی ہے',
    icon: '🙃',
    hint: 'has the vehicle turned over (gaari ulat gayi?)',
    match: /\bulat|الٹ (گئی|گیا|چک)|overturn|flipped|rolled/,
    answers: yesNo('گاڑی الٹ گئی ہے۔', 'گاڑی نہیں الٹی۔'),
  },
  on_road: {
    label: 'Lying in traffic',
    ask: 'کیا زخمی ابھی سڑک پر ہے جہاں گاڑیاں چل رہی ہیں',
    icon: '🛣️',
    changes: true,
    hint: 'is the injured person still on the road among moving traffic (sadak par para hai?)',
    match: /(sa[rd]ak|road) (par|pe|ke bi(ch)+)|سڑک (پر|کے بیچ)|(on|middle of) the road/,
    answers: yesNo('زخمی ابھی سڑک پر ہے جہاں گاڑیاں چل رہی ہیں۔', 'زخمی چلتی گاڑیوں کے بیچ نہیں ہے۔'),
  },
  road_blocked: {
    label: 'Road blocked',
    ask: 'کیا سڑک بند ہے',
    icon: '🚧',
    changes: true,
    hint: 'is the road blocked, can an ambulance get through (road band hai? traffic jam?)',
    match:
      /(sa[rd]ak|road) (bilkul |abhi )?(band|block|khul)|trafic|سڑک (بالکل |ابھی )?(بند|بلاک|کھلی)|ٹریفک|road.*block|traffic/,
    answers: yesNo('سڑک بند ہے۔', 'سڑک بند نہیں ہے۔'),
  },
  driver_fled: {
    label: 'Driver fled',
    ask: 'کیا ٹکر مارنے والا بھاگ گیا ہے',
    icon: '💨🚗',
    hint: 'hit and run: did the other driver leave (driver bhaag gaya?)',
    match: /(driver|takar).*bhag|ڈرائیور.*بھاگ|ٹکر.*بھاگ|hit-and-run|driver.*(fled|left|ran)/,
    answers: yesNo('ٹکر مارنے والا بھاگ گیا ہے۔', 'ٹکر مارنے والا وہیں ہے۔'),
  },
  vehicle_colour: {
    label: 'Vehicle colour',
    ask: 'گاڑی کا رنگ کیا ہے',
    icon: '🎨',
    hint: 'the colour of the vehicle (gaari ka rang?)',
    match:
      /(gari|car|bike).*rang|rang.*(gari|car|bike)|(گاڑی|بائیک).*رنگ|colou?r.*(car|vehicle|bike)|(car|vehicle|bike).*colou?r/,
    answers: {
      white: ['⚪', 'سفید', 'گاڑی کا رنگ سفید ہے۔', 'White'],
      black: ['⚫', 'کالا', 'گاڑی کا رنگ کالا ہے۔', 'Black'],
      red: ['🔴', 'سرخ', 'گاڑی کا رنگ سرخ ہے۔', 'Red'],
      blue: ['🔵', 'نیلا', 'گاڑی کا رنگ نیلا ہے۔', 'Blue'],
      green: ['🟢', 'سبز', 'گاڑی کا رنگ سبز ہے۔', 'Green'],
      other: ['🎨', 'کوئی اور', 'گاڑی کا رنگ ان میں سے کوئی نہیں ہے۔', 'Another colour'],
    },
  },

  // --- Danger from a person --------------------------------------------------
  threat: {
    label: 'Threat',
    ask: 'خطرہ کس قسم کا ہے',
    icon: '⚠️',
    hint: 'what kind of danger from a person: robbery, violence at home, a fight, being followed, kidnapping, shooting (daku hain? kaun maar raha hai?)',
    match:
      /(kis|kais[ea]) (qism |tarah |kism )?(ka |ki |se )?khatra|dak[ua]|chor(i|on)?\b|(کس|کیسا) (قسم |طرح )?(کا |سے )?خطرہ|ڈاکو|ڈاکہ|(^| )چور|(robber|kidnap|kind of (danger|threat))/,
    urgent: ['shooting'],
    answers: {
      robbery: ['🦹', 'ڈاکہ', 'انہوں نے ڈاکہ یا چوری بتائی ہے۔', 'Robbery'],
      home: ['🏠👊', 'گھر میں تشدد', 'انہوں نے گھر میں تشدد بتایا ہے۔', 'Violence at home'],
      fight: ['👊', 'لڑائی', 'انہوں نے لڑائی بتائی ہے۔', 'Fight'],
      followed: ['👣', 'پیچھا', 'انہوں نے بتایا ہے کہ کوئی پیچھا کر رہا ہے۔', 'Being followed'],
      kidnap: ['🚐', 'اغوا', 'انہوں نے اغوا بتایا ہے۔', 'Kidnapping'],
      shooting: ['🔫', 'فائرنگ', 'انہوں نے فائرنگ بتائی ہے۔', 'Shooting'],
    },
  },
  weapon: {
    label: 'Weapon',
    ask: 'حملہ آور کے پاس کیا ہتھیار ہے',
    icon: '🗡️',
    urgent: ['gun', 'knife'],
    hint: 'does the attacker have a weapon, which one (hathiyar hai? bandooq? chaku?)',
    match: /hath?[iy]+ar|banduk|banduq|bandoq|pistol|cha[qk]u|churi\b|ہتھیار|بندوق|پستول|چاقو|چھری|(weapon|gun|knife)/,
    answers: {
      gun: ['🔫', 'بندوق', 'حملہ آور کے پاس بندوق ہے۔', 'Gun'],
      knife: ['🔪', 'چاقو', 'حملہ آور کے پاس چاقو ہے۔', 'Knife'],
      stick: ['🏏', 'ڈنڈا', 'حملہ آور کے پاس ڈنڈا ہے۔', 'Stick'],
      none: ['✋', 'کچھ نہیں', 'انہیں کوئی ہتھیار نظر نہیں آیا۔', 'None seen'],
    },
  },
  shot: {
    label: 'Shot',
    ask: 'کیا کسی کو گولی لگی ہے',
    icon: '🔫',
    urgent: ['yes'],
    hint: 'has anyone been shot (goli lagi hai?)',
    match: /goli.*lag|گولی.*لگ|(anyone|been|he|she|they).*\bshot\b|gunshot/,
    answers: yesNo('کسی کو گولی لگی ہے۔', 'کسی کو گولی نہیں لگی۔'),
  },
  attacker_count: {
    label: 'Attackers',
    ask: 'حملہ آور کتنے ہیں',
    icon: '👥',
    hint: 'how many attackers (hamla awar kitne hain?)',
    match:
      /(hamla|hamle|dak[ua]|chor).*kitn|kitn\w* (hamla|dak[ua]|chor)|(حملہ|ڈاکو|چور).*کتنے|کتنے (حملہ|ڈاکو|چور)|how many (attacker|robber|men)/,
    answers: counted('حملہ آور ایک ہے۔', 'حملہ آور دو ہیں۔', 'حملہ آور تین ہیں۔', 'حملہ آور چار یا اس سے زیادہ ہیں۔'),
  },
  attacker_where: {
    label: 'Attacker is',
    ask: 'حملہ آور اس وقت کہاں ہے',
    icon: '👤',
    changes: true,
    urgent: ['here'],
    hint: 'where the attacker is now, inside, outside or gone (hamla awar kahan hai? banda abhi andar hai ya nikal gaya?)',
    match:
      /(hamla|dak[ua]|chor|admi|vo shakhs).*(kaha|kidhar|chala g|bhag|abhi (bhi )?(vah|yah|maujud))|(حملہ|ڈاکو|چور|آدمی|وہ شخص).*(کہاں|کدھر|چلا گ|بھاگ|موجود)|\b(attacker|robber|he|man)\b.*(where|still there|gone)|where.*(attacker|robber)/,
    answers: {
      here: ['🚨', 'بالکل پاس', 'حملہ آور بالکل پاس ہے۔', 'Right beside them'],
      inside: ['🏠', 'اسی عمارت میں', 'حملہ آور اسی عمارت میں ہے۔', 'In the building'],
      outside: ['🚪', 'باہر', 'حملہ آور باہر ہے۔', 'Outside'],
      gone: ['🏃', 'چلا گیا', 'حملہ آور چلا گیا ہے۔', 'Gone'],
    },
  },
  attacker_known: {
    label: 'Knows attacker',
    ask: 'کیا حملہ آور جان پہچان کا ہے',
    icon: '🤝',
    hint: 'do they know the attacker, is it family (jaante hain usko? kaun hai wo?)',
    match: /jante|pehchan|rishtedar|shohar|جانتے|پہچان|رشتہ دار|شوہر|(know (him|them|the)|husband|relative)/,
    answers: yesNo('وہ حملہ آور کو جانتے ہیں۔', 'وہ حملہ آور کو نہیں جانتے۔'),
  },
  attacker_vehicle: {
    label: 'Attacker travels',
    ask: 'حملہ آور کس چیز پر ہے',
    icon: '🏍️',
    hint: 'how the attacker came or left: on foot, motorbike, car (kis cheez par aaya? gaari thi?)',
    match:
      /kis (chiz|savari|gari) (par|pe)|(کس|کون سی) (چیز|سواری|گاڑی) پر|\b(attacker|robber|he)\b.*(\bcar\b|bike|on foot)/,
    answers: {
      foot: ['🚶', 'پیدل', 'حملہ آور پیدل ہے۔', 'On foot'],
      bike: ['🏍️', 'موٹر سائیکل', 'حملہ آور موٹر سائیکل پر ہے۔', 'Motorcycle'],
      car: ['🚗', 'گاڑی', 'حملہ آور گاڑی میں ہے۔', 'Car'],
    },
  },
  hiding: {
    label: 'Hiding',
    ask: 'کیا چھپنے کی جگہ ملی ہے',
    icon: '🙈',
    changes: true,
    hint: 'are they hiding (chupe hue hain? chup sakte hain?)',
    match: /ch+up(e|a|i|ay|ne)? (hu|sak|ga|hai)|ch+upe|چھپ|\bhid(e|ing|den)\b/,
    answers: yesNo('وہ چھپے ہوئے ہیں۔', 'وہ چھپے ہوئے نہیں ہیں۔'),
  },
};

// --- What to ask next ---------------------------------------------------------

// "What happened?" is answered with the kind of emergency, and this picture question fills in the rest.
export const DETAIL = { medical: 'problem', accident: 'crash_type', fire: 'fire_where', violence: 'threat' };

// What a dispatcher needs for each emergency, most important first: offered on the operator's desk.
// prettier-ignore
export const PROTOCOL = {
  fire: ['got_out', 'trapped', 'others_inside', 'floor', 'smoke', 'people_count', 'breathing', 'burned', 'fire_where', 'exit_clear', 'window', 'fire_size', 'gas', 'cylinder', 'power', 'children', 'storeys', 'roof', 'fire_cause', 'injured', 'place', 'landmark'],
  medical: ['patient', 'conscious', 'breathing', 'bleeding', 'problem', 'age_group', 'started', 'pain_where', 'illness', 'medicine', 'moving', 'condition', 'alone', 'door', 'floor', 'can_walk', 'allergy', 'gender', 'vomiting', 'fever', 'landmark'],
  accident: ['people_count', 'conscious', 'breathing', 'bleeding', 'trapped', 'crash_type', 'hurt_count', 'under_vehicle', 'vehicle_fire', 'fuel', 'on_road', 'vehicles_count', 'wound_where', 'can_walk', 'broken', 'road_blocked', 'driver_fled', 'children', 'overturned', 'landmark'],
  violence: ['attacker_where', 'weapon', 'injured', 'shot', 'hiding', 'threat', 'attacker_count', 'door', 'trapped', 'attacker_known', 'alone', 'children', 'bleeding', 'attacker_vehicle', 'floor', 'safe_now', 'place', 'landmark'],
};

// An answer that raises more questions. The app asks these itself, and the desk offers them first.
// prettier-ignore
export const FOLLOW_UPS = {
  conscious: { no: ['breathing', 'moving', 'cpr', 'started'], yes: ['pain_where'] },
  breathing: { no: ['choking', 'blue', 'illness', 'medicine'] },
  bleeding: { yes: ['wound_where', 'conscious'] },
  problem: {
    chest: ['breathing', 'illness', 'medicine', 'started'],
    breath: ['choking', 'blue', 'illness', 'medicine', 'allergy'],
    faint: ['conscious', 'moving', 'stroke', 'illness'],
    fit: ['seizure', 'started', 'illness'],
    wound: ['wound_where', 'bleeding', 'broken'],
    poison: ['swallowed', 'bitten', 'vomiting', 'age_group'],
    birth: ['baby_coming', 'bleeding', 'started'],
    other: ['pain_where', 'fever', 'vomiting', 'shock', 'in_water', 'burned'],
  },
  pain_where: { chest: ['breathing', 'pain_level', 'illness'], head: ['stroke', 'vomiting'], stomach: ['pregnant', 'vomiting'] },
  pregnant: { yes: ['baby_coming', 'bleeding'] },
  swallowed: { pills: ['conscious', 'started'], chemical: ['breathing', 'started'] },
  bitten: { snake: ['breathing', 'wound_where', 'started'] },
  shock: { yes: ['power'], no: ['conscious', 'breathing', 'burned'] },
  in_water: { no: ['breathing', 'conscious'] },
  age_group: { baby: ['breathing', 'fever'], elderly: ['illness'] },
  condition: { worse: ['conscious', 'breathing'] },
  injured: { yes: ['hurt_count', 'wound_where', 'bleeding', 'conscious'] },
  trapped: { yes: ['smoke', 'under_vehicle', 'floor', 'window', 'door', 'people_count'] },
  got_out: { yes: ['others_inside', 'burned', 'breathing', 'injured'], no: ['trapped', 'exit_clear', 'smoke', 'floor'] },
  others_inside: { yes: ['people_count', 'children', 'floor'] },
  smoke: { yes: ['breathing', 'window'] },
  exit_clear: { no: ['window', 'roof', 'floor'] },
  fire_here: { yes: ['got_out', 'others_inside'] },
  burned: { yes: ['wound_where', 'breathing'] },
  fire_where: { kitchen: ['gas', 'cylinder'], building: ['floor', 'storeys'], vehicle: ['fuel', 'trapped'] },
  crash_type: {
    car: ['trapped', 'vehicles_count', 'fuel'],
    bike: ['wound_where', 'broken'],
    bus: ['hurt_count', 'overturned'],
    truck: ['under_vehicle', 'fuel'],
    walker: ['driver_fled', 'on_road'],
    fall: ['wound_where', 'can_walk', 'broken'],
  },
  driver_fled: { yes: ['vehicle_colour'] },
  threat: {
    robbery: ['weapon', 'attacker_count', 'attacker_where'],
    home: ['attacker_where', 'injured', 'children', 'weapon'],
    fight: ['injured', 'weapon', 'attacker_count'],
    followed: ['attacker_vehicle', 'safe_now', 'place'],
    kidnap: ['attacker_vehicle', 'vehicle_colour', 'attacker_count'],
    shooting: ['shot', 'hiding', 'attacker_where'],
  },
  attacker_where: { inside: ['hiding', 'door'], outside: ['door'], gone: ['injured', 'attacker_vehicle', 'safe_now'] },
};

// What the app asks by itself once the first pictures are done. Nothing for fire or danger: see followUp in call.js.
export const NEXT_QUESTIONS = {
  medical: ['problem', 'age_group'],
  accident: ['crash_type', 'injured'],
};

// Two answers that cannot both be true: the newer one stands.
// prettier-ignore
export const CONTRADICTS = [
  [['got_out', 'yes'], ['trapped', 'yes']],
  [['got_out', 'yes'], ['smoke', 'yes']],
  [['conscious', 'no'], ['can_walk', 'yes']],
  [['attacker_where', 'here'], ['safe_now', 'yes']],
  [['injured', 'no'], ['bleeding', 'yes']],
];
