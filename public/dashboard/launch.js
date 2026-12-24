// The way into the demo: the PIN, then the code a phone scans, then the operator desk once that phone is there.
const $ = (id) => document.getElementById(id);
const page = document.body;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const asked = new URLSearchParams(location.search);
const POLL = 1000; // how often to look for a new phone, in ms
const DRIVE = 2200; // the ambulance's way to the phone before the desk opens, in ms

// --- The city, and how much of the road is lit --------------------------------
const { big, mid, small, route } = LAHORE_ROADS;
$('city').innerHTML =
  `<g fill="none"><path class="small" d="${small}"/><path class="mid" d="${mid}"/><path class="main" d="${big}"/>` +
  `<path class="way glow" pathLength="1" d="${route}"/><path class="way" pathLength="1" d="${route}"/></g>` +
  `<g class="van"><g class="box"><rect x="-19" y="-9.5" width="38" height="19" rx="5" fill="#fff"/><path fill="#c4231a" d="M-7-2h4v-4h4v4h4v4H1v4h-4V2h-4z"/><path fill="#20333f" d="M9-7h5q3 7 0 14H9z"/></g></g>`;
const road = document.querySelector('.way');
const van = document.querySelector('.van');

function light(part) {
  page.dataset.lit = part;
  page.style.setProperty('--lit', part);
}
function place(part) {
  const length = road.getTotalLength();
  const here = road.getPointAtLength(length * part);
  const ahead = road.getPointAtLength(Math.min(length, length * part + 4));
  const angle = (Math.atan2(ahead.y - here.y, ahead.x - here.x) * 180) / Math.PI;
  van.setAttribute('transform', `translate(${here.x} ${here.y}) rotate(${angle})`);
}

// --- The PIN -------------------------------------------------------------------
let typed = '';
let digits = 0; // how long the PIN is
let checking = false;
let waiting; // the countdown after too many wrong tries

function showDots() {
  $('dots').innerHTML = Array.from({ length: digits }, (_, i) => `<i class="${i < typed.length ? 'on' : ''}"></i>`).join('');
  $('dots').setAttribute('aria-label', `${typed.length} of ${digits} digits entered`);
  light(typed ? 0.3 + (typed.length / digits) * 0.35 : 0); // the first third of the road is off the screen
}
const lock = (locked) => document.querySelectorAll('.keys button').forEach((key) => (key.disabled = locked));

function holdOff(seconds) {
  clearInterval(waiting);
  const until = Date.now() + seconds * 1000;
  const tell = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    lock(left > 0);
    if (left <= 0) {
      clearInterval(waiting);
      waiting = null;
      $('wrong').textContent = '';
    } else {
      const time = left > 90 ? `${Math.ceil(left / 60)} minutes` : left === 1 ? '1 second' : `${left} seconds`;
      $('wrong').textContent = `Too many wrong PINs. Try again in ${time}.`;
    }
  };
  waiting = setInterval(tell, 1000);
  tell();
}

async function press(key) {
  if (page.dataset.step !== 'pin' || checking || waiting) return;
  $('wrong').textContent = '';
  typed = key === 'back' ? typed.slice(0, -1) : (typed + key).slice(0, digits);
  showDots();
  if (typed.length < digits || key === 'back') return;
  checking = true;
  try {
    const response = await fetch('/pin', {
      method: 'POST',
      body: JSON.stringify({ pin: typed, next: asked.get('next') }),
    });
    const answer = await response.json();
    typed = '';
    if (response.ok) return answer.next ? location.replace(answer.next) : await look();
    showDots();
    $('dots').classList.remove('shake');
    void $('dots').offsetWidth; // so the shake plays again
    $('dots').classList.add('shake');
    if (answer.wait) holdOff(answer.wait);
    else $('wrong').textContent = 'Wrong PIN. Try again.';
  } catch {
    typed = '';
    showDots();
    $('wrong').textContent = 'No connection. Try again.';
  } finally {
    checking = false;
  }
}

for (const key of [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 'back']) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = key === 'back' ? 'Delete' : key;
  if (key === 'back') button.className = 'back';
  if (key === 0) button.className = 'zero';
  button.onclick = () => press(String(key));
  $('keys').append(button);
}
addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^\d$/.test(event.key)) press(event.key);
  else if (event.key === 'Backspace') press('back');
});

// --- The code, and the phone that scans it --------------------------------------
let phones = null; // how many were connected at the last look; null before the first
let next; // the timer for the next look

function showCode({ url, local, size, path }) {
  $('noLink').hidden = Boolean(url);
  $('qr').toggleAttribute('hidden', !url);
  $('address').hidden = !url;
  $('warning').hidden = !url || !local;
  if (!url || $('address').href === url) return;
  $('address').href = url;
  $('address').textContent = url.replace(/^https?:\/\//, '');
  $('qr').setAttribute('viewBox', `-2 -2 ${size + 4} ${size + 4}`);
  $('qr').innerHTML = `<path fill="#101d3a" d="${path}"/>`;
}

function joined() {
  page.dataset.step = 'joined';
  page.classList.add('coming');
  light(1);
  const start = performance.now();
  const drive = (now) => {
    if (page.dataset.step !== 'joined') return;
    const part = still.matches ? 1 : Math.min(1, Math.max(0, now - start) / DRIVE);
    place(0.25 + 0.36 * (1 - (1 - part) ** 1.6)); // slows down and stops beside the phone
    if (part < 1) requestAnimationFrame(drive);
  };
  requestAnimationFrame(drive);
  next = setTimeout(() => location.assign('/operator.html'), DRIVE);
}

async function look() {
  clearTimeout(next);
  try {
    const response = await fetch('/launch', { cache: 'no-store' });
    const answer = await response.json();
    if (response.status === 401) {
      digits = answer.length;
      page.dataset.step = 'pin';
      showDots();
      if (answer.wait) holdOff(answer.wait);
      return;
    }
    if (!response.ok) throw Error(answer.error);
    const isNew = phones !== null && answer.phones > phones;
    phones = answer.phones;
    if (isNew) return joined();
    showCode(answer);
    if (page.dataset.step !== 'code') light(1);
    page.dataset.step = 'code';
  } catch {
    // The server is away for a moment: keep the code on the screen and look again.
  }
  next = setTimeout(look, POLL);
}

if (asked.has('expired'))
  $('why').textContent = 'That code has expired. Scan the one on the demo screen again, or enter the PIN here.';
// Back from the desk: the page comes back as it was left, so it starts again with the code.
addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  page.classList.remove('coming');
  page.dataset.step = 'wait';
  phones = null;
  look();
});
showDots();
look();
