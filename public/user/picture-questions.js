// The picture questions, full screen on the user's phone. The server decides which one to show.

const yes = { value: 'yes', className: 'yes', label: 'yes', picture: icon('check') };
const no = { value: 'no', className: 'no', label: 'no', picture: icon('cross') };
const yesOrNo = () => ({ layout: 'pair', answers: [no, yes] });

// The person holding the phone, and someone beside them. The one who needs help is solid.
const twoPeople = (callerNeedsHelp) => {
  const caller = `<span class="${callerNeedsHelp ? '' : 'faint'}">${icon('person')}${icon('phoneInHand')}</span>`;
  const other = `<span class="${callerNeedsHelp ? 'faint' : ''}">${icon('person')}</span>`;
  return `<span class="who">${caller}${other}</span>`;
};

// Several picture answers in two columns: for each value the server allows, an emoji and one or two words.
const pictures = (shown) => (values) => ({
  layout: 'grid',
  answers: values.map((value) => ({
    value,
    label: value,
    picture: `<span class="picture">${shown[value][0]}</span><small lang="ur">${shown[value][1]}</small>`,
  })),
});

// Few words, in Urdu: the user may not read, but someone beside them might.
// choices(values): how to lay out the answers the server allows for this question.
const PICTURE_QUESTIONS = {
  patient: {
    text: 'مدد کس کو چاہیے؟',
    picture: 'medical',
    choices: () => ({
      layout: 'crowd two',
      answers: [
        { value: 'me', label: 'me', picture: twoPeople(true) },
        { value: 'other', label: 'someone else', picture: twoPeople(false) },
      ],
    }),
  },
  conscious: {
    text: 'کیا ہوش میں ہے؟',
    picture: 'lying',
    choices: () => ({
      layout: 'pair',
      answers: [
        { ...no, label: 'unconscious', picture: icon('unconscious') },
        { ...yes, label: 'awake', picture: icon('awake') },
      ],
    }),
  },
  bleeding: { text: 'کیا خون زیادہ بہہ رہا ہے؟', picture: 'bleeding', choices: yesOrNo },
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
  injured: { text: 'کیا کوئی زخمی ہے؟', picture: 'injured', choices: yesOrNo },
  trapped: { text: 'کیا آپ پھنسے ہوئے ہیں؟', picture: 'trapped', choices: yesOrNo },
  breathing: { text: 'کیا سانس ٹھیک ہے؟', picture: 'lungs', choices: yesOrNo },
  age_group: {
    text: 'مریض کون ہے؟',
    picture: 'people',
    choices: pictures({ child: ['🧒', 'بچہ'], adult: ['🧑', 'بڑا'], elderly: ['🧓', 'بزرگ'] }),
  },
  fire_kind: {
    text: 'آگ کہاں لگی ہے؟',
    picture: 'fire',
    choices: pictures({
      building: ['🏠', 'گھر یا عمارت'],
      gas: ['🛢️', 'گیس یا سلنڈر'],
      electric: ['⚡', 'بجلی'],
      vehicle: ['🚗', 'گاڑی'],
      smoke: ['💨', 'صرف دھواں'],
    }),
  },
  medical_kind: {
    text: 'کیا تکلیف ہے؟',
    picture: 'medical',
    choices: pictures({
      chest: ['💔', 'سینے میں درد'],
      collapse: ['😵', 'گر گئے'],
      seizure: ['🥴', 'دورہ یا جھٹکے'],
      birth: ['🤰', 'بچے کی پیدائش'],
      poison: ['☠️', 'زہریلی چیز'],
      burn: ['🔥', 'جل گئے'],
    }),
  },
  accident_kind: {
    text: 'کیسا حادثہ ہے؟',
    picture: 'accident',
    choices: pictures({
      road: ['🚗', 'سڑک کا حادثہ'],
      fall: ['🧗', 'اونچائی سے گرے'],
      drowning: ['🌊', 'پانی میں ڈوبے'],
      shock: ['⚡', 'کرنٹ لگا'],
      collapse: ['🏚️', 'چھت یا عمارت گری'],
      machine: ['⚙️', 'مشین'],
    }),
  },
  danger_kind: {
    text: 'کیا خطرہ ہے؟',
    picture: 'violence',
    choices: pictures({
      harassment: ['👀', 'پیچھا یا ہراسانی'],
      robbery: ['💰', 'ڈکیتی یا چوری'],
      home: ['🏠', 'گھر میں مار پیٹ'],
      attack: ['👊', 'حملہ'],
      kidnap: ['🚐', 'اغوا'],
      breakin: ['🚪', 'گھر میں گھس آیا'],
    }),
  },
  attacker_near: { text: 'کیا وہ شخص ابھی قریب ہے؟', picture: 'violence', choices: yesOrNo },
  weapon: {
    text: 'کیا اس کے پاس ہتھیار ہے؟',
    picture: 'shield',
    choices: pictures({ none: ['🚫', 'نہیں'], knife: ['🔪', 'چاقو'], gun: ['🔫', 'بندوق'], other: ['🏏', 'کچھ اور'] }),
  },
  safe_place: { text: 'کیا آپ محفوظ جگہ پر ہیں؟', picture: 'door', choices: yesOrNo },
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
// A new question may replace one while a finger is on its way down: that tap must not answer the new one.
const SETTLE_MS = 400;

function showQuestion(overlay, slot, allowed, { onAnswer, onSkip }) {
  const { text, picture, choices } = PICTURE_QUESTIONS[slot];
  const { layout, answers } = choices(allowed);
  const readyAt = overlay.style.display === 'flex' ? Date.now() + SETTLE_MS : 0;
  const settled = (act) => () => Date.now() >= readyAt && act();
  overlay.innerHTML = `<div class="asked">${icon(picture)}<span lang="ur">${text}</span></div>`;

  const box = document.createElement('div');
  box.className = layout;
  for (const { value, className, label = value, picture: html } of answers) {
    box.append(button({ className, label, html, onClick: settled(() => onAnswer(value)) }));
  }
  const dontKnow = `${icon('question')}<span lang="ur">معلوم نہیں</span>`;
  overlay.append(box, button({ className: 'unsure', html: dontKnow, onClick: settled(onSkip) }));
  overlay.style.display = 'flex';
}
