// What the person has told so far, as pictures, and the way to put a wrong tap right.
// Nobody is asked "are you sure?": that would slow down every right tap. Instead, the last thing pressed stays at the top
// of the screen as its picture, for as long as it takes, and one touch there opens that question again.
// user.js decides what is shown; this file only draws and reports what was pressed.

// The question in a word or two, for answers that are only yes or no.
const TOPICS = {
  bleeding: 'زیادہ خون',
  injured: 'کوئی زخمی',
  trapped: 'پھنسے ہیں',
  breathing: 'سانس ٹھیک',
  attacker_near: 'وہ قریب ہے',
  safe_place: 'محفوظ جگہ',
};
const SIGNS = { yes: 'check', no: 'cross', unsure: 'question' };
const markOf = (value) => (value == null ? 'unsure' : SIGNS[value] ? value : null);

// One answer: { picture, mark, word }. mark: yes, no or unsure, a small sign on the picture.
function answerTo(slot, value) {
  const { text, picture, scene, choices } = PICTURE_QUESTIONS[slot];
  const subject = scene ? drawPicture(scene) : icon(picture);
  if (value == null) return { picture: subject, mark: 'unsure', word: TOPICS[slot] ?? text };
  if (TOPICS[slot]) return { picture: subject, mark: value, word: TOPICS[slot] };
  const answer = choices([value]).answers.find((one) => one.value === value);
  if (slot === 'floor') return { picture: subject + answer.picture, word: 'منزل' };
  if (slot === 'people_count') return { picture: answer.picture, word: 'لوگ' };
  return {
    picture: answer.picture.replace(/<small.*$/, ''),
    word: answer.picture.match(/<small[^>]*>(.*?)<\/small>/)[1],
  };
}
function answerInWords({ question, answer, value, buttons }) {
  const option = buttons.options?.[value];
  const picture = option
    ? drawPicture(option.icon)
    : typeof value === 'number'
      ? `<b>${value + 1}${value === 3 ? '+' : ''}</b>`
      : buttons.icons?.[0]
        ? drawPicture(buttons.icons[0])
        : icon('headset');
  return {
    picture,
    mark: markOf(option ? 'chosen' : typeof value === 'number' ? 'chosen' : value),
    word: option ? answer : question,
  };
}

// Everything that can be changed, in the order it was told: { key, picture, mark, word }.
function answersOf({ facts, skipped, answers, message, fall }) {
  // After a fall the phone called as a medical call by itself: that is not something they told (kindUnknown).
  const told = Object.entries(facts).filter(([slot]) => slot !== 'emergency_type' || !fall?.auto || fall.tapped);
  return [
    ...told.map(([slot, value]) => ({ key: slot, ...answerTo(slot, value) })),
    ...skipped
      .filter((slot, i) => !(slot in facts) && fitsNow(slot, facts) && skipped.indexOf(slot) === i)
      .map((slot) => ({ key: slot, ...answerTo(slot, null) })),
    ...answers.map((answer, i) => ({ key: i, ...answerInWords(answer) })),
    // The operator's last words, or a question answered with "don't know": they can be seen again.
    ...(message?.read && message.from !== 'ai' && message.answer == null
      ? [{ key: 'message', picture: icon('headset'), mark: message.answers && 'unsure', word: message.lines.at(-1) }]
      : []),
  ];
}
// A question of another emergency cannot be opened: the server would refuse the answer.
const ONLY_FOR = { fire: 'fire_kind', medical: 'medical_kind', accident: 'accident_kind', violence: 'danger_kind' };
const IN_DANGER = ['attacker_near', 'weapon', 'safe_place'];
const fitsNow = (slot, { emergency_type: kind }) =>
  slot.endsWith('_kind') ? ONLY_FOR[kind] === slot : !IN_DANGER.includes(slot) || kind === 'violence';

const shot = ({ picture, mark }) =>
  `<span class="shot">${picture}${mark ? `<i class="${mark}">${icon(SIGNS[mark])}</i>` : ''}</span>`;
const wordOf = ({ word }) =>
  `<span class="word" dir="auto">${/^[\x20-\x7e]*$/.test(word) ? escapeHtml(word) : `<span lang="ur">${escapeHtml(word)}</span>`}</span>`;

// The bar at the top. onChange(key): change this one. onAll: show everything. onBack: leave it as it is.
function makeMyAnswers({ onChange, onAll, onBack }) {
  const bar = $('mine');
  let last = null;
  bar.onclick = ({ target }) => {
    const pressed = target.closest('button');
    if (!pressed) return;
    if (pressed.id === 'mineBack') onBack();
    else if (pressed.id === 'mineAll') onAll();
    else onChange(last);
  };
  return {
    // shown: is there room for it now? changing: they are putting something right, so the bar is the way back.
    render(call, { shown, changing }) {
      const all = shown ? answersOf(call) : [];
      const now = all.find(({ key }) => String(key) === String(call.last)) ?? all.at(-1);
      last = now?.key;
      bar.hidden = !now;
      document.body.classList.toggle('withMine', !!now);
      if (!now) return;
      const again = now.key === 'message' && !now.mark;
      put(
        bar,
        changing
          ? `<button id="mineBack" aria-label="leave it as it is">${icon('cross')}<span lang="ur">واپس</span></button>`
          : `<button id="mineLast" aria-label="change your last answer">${shot(now)}${wordOf(now)}<span class="change">${icon(again ? 'awake' : 'reset')}<span lang="ur">${again ? 'دیکھیں' : 'بدلیں'}</span></span></button>` +
              `<button id="mineAll" aria-label="everything you told">${icon('list')}<span lang="ur">سب</span></button>`,
        { y: -5 },
      );
    },
    // Everything they told, large enough for a shaking hand. The newest comes first: that is what they are looking for.
    drawAll(overlay, call) {
      const readyAt = Date.now() + SETTLE_MS;
      const box = document.createElement('div');
      box.className = 'told-all';
      for (const one of answersOf(call).reverse())
        box.append(
          button({ html: shot(one) + wordOf(one), onClick: () => Date.now() >= readyAt && onChange(one.key) }),
        );
      overlay.innerHTML = `<div class="asked all"><span lang="ur">کیا بدلنا ہے؟</span></div>`;
      overlay.append(box);
      overlay.style.display = 'flex';
    },
  };
}
