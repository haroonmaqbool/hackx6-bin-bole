// What the operator wants the user to know or do, in their own words, large, until the user taps the tick.
// showMessage(message) returns true when there is something new to read.
const messageScreen = document.createElement('div');
messageScreen.id = 'operatorMessage';
messageScreen.setAttribute('role', 'alertdialog');
messageScreen.setAttribute('aria-label', 'message from the operator');
messageScreen.hidden = true;
document.body.append(messageScreen);

let messageShown = '';
function showMessage(message) {
  const lines = message && !message.read ? message.lines : [];
  const text = lines.join('\n');
  if (text === messageShown) return false;
  messageShown = text;
  messageScreen.hidden = !text;
  if (!text) return false;
  messageScreen.innerHTML = `${icon('headset')}<div class="words"></div><button aria-label="I have seen this">${icon('check')}</button>`;
  const words = messageScreen.querySelector('.words');
  words.classList.toggle('long', text.length > 60);
  for (const line of lines) {
    const p = document.createElement('p');
    p.dir = 'auto';
    if (/[\u0600-\u06ff]/.test(line)) p.lang = 'ur';
    p.textContent = line;
    words.append(p);
  }
  messageScreen.querySelector('button').onclick = () => {
    showMessage(null);
    fetch('/read', { method: 'POST', body: '{}' });
  };
  return true;
}
