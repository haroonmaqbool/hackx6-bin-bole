// What the operator wants the user to know, do or answer, in their own words, large, with the AI's pictures.
// An instruction stays until the user taps the tick; a question until they tap an answer.
// showMessage(message) returns true when there is something new to see.
const messageScreen = document.createElement('div');
messageScreen.id = 'operatorMessage';
messageScreen.setAttribute('role', 'alertdialog');
messageScreen.setAttribute('aria-label', 'message from the operator');
messageScreen.hidden = true;
document.body.append(messageScreen);

const send = (path, body = {}) => fetch(path, { method: 'POST', headers: asPhone(), body: JSON.stringify(body) });

// The answer buttons for a question: [{ value, className, html }].
function answerButtons({ answers, options }) {
  if (answers === 'yes_no')
    return [
      { value: 'no', className: 'no', html: icon('cross') },
      { value: 'yes', className: 'yes', html: icon('check') },
    ];
  if (answers === 'number') return ['1', '2', '3', '4+'].map((n, value) => ({ value, html: `<b>${n}</b>` }));
  return options.map(({ icon: picture, label }, value) => ({
    value,
    className: 'pictured',
    html: `<span class="picture">${drawPicture(picture)}</span><small lang="ur">${escapeHtml(label)}</small>`,
  }));
}

let messageShown = '';
function showMessage(message) {
  const unread = message && !message.read ? message : null;
  const key = unread ? JSON.stringify([unread.lines, unread.icons, unread.answers]) : '';
  if (key === messageShown) return false;
  messageShown = key;
  messageScreen.hidden = !unread;
  if (!unread) return false;
  const { lines, icons = [], answers } = unread;
  const text = lines.join('\n');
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
    button.onclick = () => (showMessage(null), onClick());
    box.append(button);
  };
  box.classList.toggle('many', unread.options?.length > 4);
  if (!answers) {
    box.classList.add('one');
    const tick = { className: 'yes', html: icon('check'), onClick: () => send('/read') };
    add(tick);
    box.lastChild.ariaLabel = 'I have seen this';
    return true;
  }
  for (const { value, className, html } of answerButtons(unread))
    add({ className, html, onClick: () => send('/reply', { value }) });
  const dontKnow = `${icon('question')}<span lang="ur">معلوم نہیں</span>`;
  add({ className: 'unsure', html: dontKnow, onClick: () => send('/reply', { value: null }) });
  return true;
}
