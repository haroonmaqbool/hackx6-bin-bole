// What the operator wants the user to know, do or answer, in their own words, large, with the AI's pictures.
// An instruction stays until the user taps the tick; a question until they tap an answer.
// showMessage(message) returns true when there is something new to see.
const messageScreen = document.createElement('div');
messageScreen.id = 'operatorMessage';
messageScreen.setAttribute('role', 'alertdialog');
messageScreen.setAttribute('aria-label', 'message from the operator');
messageScreen.hidden = true;
document.body.append(messageScreen);

// A message may appear while a finger is on its way down to something else: that tap must not answer it.
const MESSAGE_SETTLE_MS = 400;

// The answer buttons for a question: [{ value, className, html }].
function answerButtons({ answers, options }) {
  if (answers === 'yes_no')
    return [
      { value: 'no', className: 'no', html: `${icon('cross')}<small lang="ur">نہیں</small>` },
      { value: 'yes', className: 'yes', html: `${icon('check')}<small lang="ur">ہاں</small>` },
    ];
  if (answers === 'number') return ['1', '2', '3', '4+'].map((n, value) => ({ value, html: `<b>${n}</b>` }));
  return options.map(({ icon: picture, label }, value) => ({
    value,
    className: 'pictured',
    html: `<span class="picture">${drawPicture(picture)}</span><small lang="ur">${escapeHtml(label)}</small>`,
  }));
}

let messageShown = '';
// onAnswer(value, label): where the answer goes, when it is not a new one. chosen: the answer they gave before.
function showMessage(message, { onAnswer, chosen } = {}) {
  const unread = message && !message.read ? message : null;
  const key = unread ? JSON.stringify([unread.lines, unread.icons, unread.answers, unread.options, !!onAnswer]) : '';
  if (key === messageShown) return false;
  messageShown = key;
  messageScreen.hidden = !unread;
  if (!unread) return false;
  const { lines, icons = [], answers } = unread;
  const text = lines.join('\n');
  const readyAt = Date.now() + MESSAGE_SETTLE_MS;
  messageScreen.innerHTML = `${icon('headset')}<div class="pictures"></div><div class="words"></div><div class="answers"></div>`;
  messageScreen.querySelector('.pictures').innerHTML = icons.map(drawPicture).join('');
  const words = messageScreen.querySelector('.words');
  words.classList.toggle('long', text.length > 60);
  for (const line of lines) {
    const p = document.createElement('p');
    p.dir = 'auto';
    if (/[\u0600-\u06ff]/.test(line)) p.lang = 'ur';
    p.textContent = line;
    words.append(p);
  }
  const box = messageScreen.querySelector('.answers');
  const add = ({ className = '', html, onClick }) => {
    const button = document.createElement('button');
    button.className = className;
    button.innerHTML = html;
    button.onclick = () => {
      if (Date.now() < readyAt) return;
      showMessage(null);
      onClick();
    };
    box.append(button);
  };
  box.classList.toggle('many', unread.options?.length > 4);
  if (!answers) {
    box.classList.add('one');
    const seen = onAnswer ?? (() => deliver('/read', { lines }));
    const tick = { className: 'yes', html: icon('check'), onClick: () => seen() };
    add(tick);
    box.lastChild.ariaLabel = 'I have seen this';
    return true;
  }
  const question = lines.at(-1); // sent along, so the answer can only count for the question they saw
  const send = onAnswer ?? ((value, label) => deliver('/reply', { value, question, label }));
  for (const { value, className, html } of answerButtons(unread)) {
    const label = unread.options?.[value]?.label; // and only for the button they saw
    add({ className, html, onClick: () => send(value, label) });
    if (onAnswer && value === chosen) box.lastChild.classList.add('chosen');
  }
  const dontKnow = `${icon('question')}<span lang="ur">معلوم نہیں</span>`;
  add({ className: 'unsure', html: dontKnow, onClick: () => send(null) });
  return true;
}
