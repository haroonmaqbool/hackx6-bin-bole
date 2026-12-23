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
function showQuestion(overlay, slot, allowed, { onAnswer, onSkip }) {
  const { text, picture, choices } = PICTURE_QUESTIONS[slot];
  const { layout, answers } = choices(allowed);
  overlay.innerHTML = `<div class="asked">${icon(picture)}<span lang="ur">${text}</span></div>`;

  const box = document.createElement('div');
  box.className = layout;
  for (const { value, className, label = value, picture: html } of answers) {
    box.append(button({ className, label, html, onClick: () => onAnswer(value) }));
  }
  const dontKnow = `${icon('question')}<span lang="ur">معلوم نہیں</span>`;
  overlay.append(box, button({ className: 'unsure', html: dontKnow, onClick: onSkip }));
  overlay.style.display = 'flex';
}
