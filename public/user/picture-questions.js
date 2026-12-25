// The picture questions, full screen on the user's phone. The server decides which one to show.

// Every answer has its word: a tick or a face alone can mean more than one thing.
const word = (urdu) => `<small lang="ur">${urdu}</small>`;
const yes = { value: 'yes', className: 'yes', label: 'yes', picture: icon('check') + word('ہاں') };
const no = { value: 'no', className: 'no', label: 'no', picture: icon('cross') + word('نہیں') };
const yesOrNo = () => ({ layout: 'pair', answers: [no, yes] });

// The person holding the phone, and someone beside them. The one who needs help is solid.
const twoPeople = (callerNeedsHelp) => {
  const caller = `<span class="${callerNeedsHelp ? '' : 'faint'}">${icon('person')}${icon('phoneInHand')}</span>`;
  const other = `<span class="${callerNeedsHelp ? 'faint' : ''}">${icon('person')}</span>`;
  return `<span class="who">${caller}${other}</span>`;
};

// Several picture answers in two columns: for each value the server allows, a picture from the library and one or two words.
const pictures = (shown) => (values) => ({
  layout: 'grid',
  answers: values.map((value) => ({
    value,
    label: value,
    picture: `<span class="picture">${drawPicture(shown[value][0])}</span><small lang="ur">${shown[value][1]}</small>`,
  })),
});

// Few words, in Urdu: the user may not read, but someone beside them might.
// choices(values): how to lay out the answers the server allows for this question.
const PICTURE_QUESTIONS = {
  // The emergency itself: asked again only when they change it.
  emergency_type: {
    text: 'کیا ہوا؟',
    picture: 'warning',
    choices: (kinds) => ({
      layout: 'grid',
      answers: kinds.map((value) => ({
        value,
        label: value,
        picture: `<span class="picture">${drawing(value)}</span>${word(KINDS[value].urdu)}`,
      })),
    }),
  },
  patient: {
    text: 'مدد کس کو چاہیے؟',
    picture: 'medical',
    choices: () => ({
      layout: 'crowd two',
      answers: [
        { value: 'me', label: 'me', picture: twoPeople(true) + word('مجھے') },
        { value: 'other', label: 'someone else', picture: twoPeople(false) + word('کسی اور کو') },
      ],
    }),
  },
  conscious: {
    text: 'کیا ہوش میں ہے؟',
    scene: 'eye',
    choices: () => ({
      layout: 'pair',
      answers: [
        { ...no, label: 'unconscious', className: 'pictured', picture: drawPicture('faint') + word('بے ہوش') },
        { ...yes, label: 'awake', className: 'pictured', picture: drawPicture('face_awake') + word('ہوش میں') },
      ],
    }),
  },
  bleeding: { text: 'کیا خون زیادہ بہہ رہا ہے؟', scene: 'bleeding', choices: yesOrNo },
  floor: {
    text: 'کون سی منزل؟',
    picture: 'building',
    choices: (floors) => ({
      layout: 'tower',
      answers: [...floors].reverse().map((value) => ({ value, picture: `<b>${value === '6' ? '6+' : value}</b>` })),
    }),
  },
  people_count: {
    text: 'کتنے لوگ ہیں؟',
    picture: 'people',
    choices: (counts) => ({
      layout: 'crowd',
      answers: counts.map((value) => ({
        value,
        picture: icon('person').repeat(value) + (value === '4' ? '<b>+</b>' : ''),
      })),
    }),
  },
  injured: { text: 'کیا کوئی زخمی ہے؟', scene: 'wound', choices: yesOrNo },
  trapped: { text: 'کیا آپ پھنسے ہوئے ہیں؟', scene: 'door_locked', choices: yesOrNo },
  breathing: { text: 'کیا سانس ٹھیک ہے؟', scene: 'breathing', choices: yesOrNo },
  age_group: {
    text: 'مریض کون ہے؟',
    picture: 'people',
    choices: pictures({ child: ['child', 'بچہ'], adult: ['adults', 'بڑا'], elderly: ['elderly', 'بزرگ'] }),
  },
  fire_kind: {
    text: 'آگ کہاں لگی ہے؟',
    picture: 'fire',
    choices: pictures({
      building: ['house_fire', 'گھر یا عمارت'],
      gas: ['gas_leak', 'گیس یا سلنڈر'],
      electric: ['electricity', 'بجلی'],
      vehicle: ['car_fire', 'گاڑی'],
      smoke: ['smoke', 'صرف دھواں'],
    }),
  },
  medical_kind: {
    text: 'کیا تکلیف ہے؟',
    picture: 'medical',
    choices: pictures({
      chest: ['chest_pain', 'سینے میں درد'],
      collapse: ['faint', 'گر گئے'],
      seizure: ['seizure', 'دورہ یا جھٹکے'],
      birth: ['pregnant', 'بچے کی پیدائش'],
      poison: ['poison', 'زہریلی چیز'],
      burn: ['burn', 'جل گئے'],
    }),
  },
  accident_kind: {
    text: 'کیسا حادثہ ہے؟',
    picture: 'accident',
    choices: pictures({
      road: ['crash', 'سڑک کا حادثہ'],
      fall: ['fall', 'اونچائی سے گرے'],
      drowning: ['drowning', 'پانی میں ڈوبے'],
      shock: ['electrocuted', 'کرنٹ لگا'],
      collapse: ['collapsed_house', 'عمارت گری'],
      machine: ['machine', 'مشین'],
    }),
  },
  danger_kind: {
    text: 'کیا خطرہ ہے؟',
    picture: 'violence',
    choices: pictures({
      harassment: ['followed', 'پیچھا یا ہراسانی'],
      robbery: ['robbery', 'ڈکیتی یا چوری'],
      home: ['violence_at_home', 'گھر میں مار پیٹ'],
      attack: ['beaten', 'حملہ'],
      kidnap: ['hostage', 'اغوا'],
      breakin: ['kick_door', 'گھر میں گھس آیا'],
    }),
  },
  attacker_near: { text: 'کیا وہ شخص ابھی قریب ہے؟', scene: 'attacker_close', choices: yesOrNo },
  weapon: {
    text: 'کیا اس کے پاس ہتھیار ہے؟',
    picture: 'warning',
    choices: pictures({
      none: ['no_weapon', 'نہیں'],
      knife: ['knife', 'چاقو'],
      gun: ['pistol', 'بندوق'],
      other: ['stick', 'کچھ اور'],
    }),
  },
  safe_place: { text: 'کیا آپ محفوظ جگہ پر ہیں؟', scene: 'hiding', choices: yesOrNo },
};

function button({ className = '', label, html, onClick }) {
  const element = document.createElement('button');
  element.className = className;
  if (label) element.ariaLabel = label;
  element.innerHTML = html;
  element.onclick = onClick;
  return element;
}

// Fill the overlay with one question and show it. allowed: the answers the server accepts.
// A question may appear while a finger is on its way down to something else: that tap must not answer it.
// Someone tapping the same spot again and again is held back in calm-taps.js.
const SETTLE_MS = 400;

// chosen: the answer they gave before, when they are changing it. No onSkip: "don't know" is no answer to this one.
function showQuestion(overlay, slot, allowed, { onAnswer, onSkip, chosen }) {
  const { text, picture, scene, choices } = PICTURE_QUESTIONS[slot];
  const { layout, answers } = choices(allowed);
  const readyAt = Date.now() + SETTLE_MS;
  const settled = (act) => () => Date.now() >= readyAt && act();
  overlay.innerHTML = `<div class="asked">${scene ? drawPicture(scene) : icon(picture)}<span lang="ur">${text}</span></div>`;

  const box = document.createElement('div');
  box.className = layout;
  for (const { value, className, label = value, picture: html } of answers) {
    const answer = button({ className, label, html, onClick: settled(() => onAnswer(value)) });
    if (value === chosen) {
      answer.classList.add('chosen');
      answer.ariaPressed = 'true';
    }
    box.append(answer);
  }
  const dontKnow = `${icon('question')}<span lang="ur">معلوم نہیں</span>`;
  overlay.append(box);
  if (onSkip) overlay.append(button({ className: 'unsure', html: dontKnow, onClick: settled(onSkip) }));
  overlay.style.display = 'flex';
}
