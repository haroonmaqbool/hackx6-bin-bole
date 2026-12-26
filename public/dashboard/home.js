// The landing page. The first screen is one whole example call: tap a picture, hear it, approve it, see help arrive.
const CALLS = {
  fire: ['10ae69a4cef438a9eec783a921fa009c211da499', 'یہاں آگ لگی ہے۔', 'There’s a fire here.', 'آگ'],
  medical: ['627e0abfed06a721f3709e242e9995fa967b268d', 'یہاں طبی ایمرجنسی ہے۔', 'There’s a medical emergency here.', 'طبیعت خراب'],
  accident: ['5587ffc373926b0035b8801d801ee0125b8a62b4', 'یہاں حادثہ ہوا ہے۔', 'There’s been an accident here.', 'حادثہ'],
  violence: ['85d32d5647b9c46279624cfe0a58e4b8c7ada4d9', 'انہیں کسی سے خطرہ ہے۔', 'Someone is threatening them.', 'خطرہ'],
};
const ENGLISH = { fire: 'Fire', medical: 'Medical', accident: 'Accident', violence: 'Danger' };
const DRIVE = 7000; // how long the ambulance takes, in ms
const voice = $('voice');
const still = matchMedia('(prefers-reduced-motion: reduce)');
let frame;

// --- The city: real roads, and one way through them to the phone ------------
const { big, mid, small, route } = LAHORE_ROADS;
$('city').innerHTML =
  `<g fill="none"><path class="small" d="${small}"/><path class="mid" d="${mid}"/><path class="main" d="${big}"/>` +
  `<path class="way glow" d="${route}"/><path class="way" d="${route}"/></g>` +
  `<g class="van"><g class="box"><rect x="-19" y="-9.5" width="38" height="19" rx="5" fill="#fff"/><path fill="#c4231a" d="M-7-2h4v-4h4v4h4v4H1v4h-4V2h-4z"/><path fill="#20333f" d="M9-7h5q3 7 0 14H9z"/></g></g>`;
const ways = [...document.querySelectorAll('.way')];
const van = document.querySelector('.van');
const length = ways[0].getTotalLength();

// How much of the road is driven, 0 to 1.
function place(part) {
  const at = length * part;
  const here = ways[0].getPointAtLength(at);
  const ahead = ways[0].getPointAtLength(Math.min(length, at + 4));
  const angle = (Math.atan2(ahead.y - here.y, ahead.x - here.x) * 180) / Math.PI;
  van.setAttribute('transform', `translate(${here.x} ${here.y}) rotate(${angle})`);
}
// The road ends under the phone. The ambulance stops just before it, where it can still be seen.
function stopAt() {
  const phone = $('phone').getBoundingClientRect();
  const toScreen = ways[0].getScreenCTM();
  const room = 30 * toScreen.a; // half an ambulance and a small gap
  for (let part = 1; part > 0; part -= 0.005) {
    const { x, y } = ways[0].getPointAtLength(length * part).matrixTransform(toScreen);
    if (x > phone.right + room || x < phone.left - room || y < phone.top - room || y > phone.bottom + room) return part;
  }
  return 0.7;
}
function sendHelp() {
  $('city').classList.add('coming');
  const stop = stopAt();
  if (still.matches) return place(stop);
  const start = performance.now();
  const step = (now) => {
    const part = Math.min(1, Math.max(0, now - start) / DRIVE);
    place(stop * (1 - (1 - part) ** 1.6)); // slows down as it nears the phone
    if (part < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

// --- The call ----------------------------------------------------------------
function step(name, status, english) {
  $('phone').dataset.step = $('desk').dataset.step = name;
  $('status').textContent = status;
  $('statusEnglish').textContent = english;
}

async function listen() {
  voice.currentTime = 0;
  try {
    await voice.play();
  } catch (e) {
    if (e.name !== 'AbortError') notify('Voice preview unavailable. The Urdu text is shown on screen.');
  }
}

function call(kind) {
  reset();
  const [id, text, translation, name] = CALLS[kind];
  $('phone').dataset.kind = $('desk').dataset.kind = kind;
  $('chosen').innerHTML = `${drawing(kind)}<strong lang="ur">${name}</strong>`;
  $('phrase').textContent = text;
  $('translation').textContent = translation;
  $('pick').hidden = true;
  $('live').hidden = $('acts').hidden = false;
  step('talking', 'اے آئی آپ کی طرف سے بات کر رہا ہے', 'The AI is speaking for you');
  $('approve').focus({ preventScroll: true });
  voice.src = `/audio/${id}.mp3`;
  listen();
}

function approve() {
  voice.pause();
  $('acts').hidden = true;
  $('restart').hidden = false;
  $('phrase').textContent = '';
  $('translation').textContent = 'Help is approved. The caller’s phone shows it at once.';
  step('approved', 'مدد منظور ہو گئی ہے', 'Help is approved');
  $('restart').focus({ preventScroll: true });
  sendHelp();
}

function reset() {
  voice.pause();
  cancelAnimationFrame(frame);
  $('city').classList.remove('coming');
  delete $('phone').dataset.kind;
  delete $('desk').dataset.kind;
  $('live').hidden = $('acts').hidden = $('restart').hidden = true;
  $('pick').hidden = false;
  $('phrase').textContent = '';
  $('translation').textContent = 'Tap a picture on the phone.';
  step('pick', '', '');
}

for (const kind of Object.keys(CALLS)) {
  const sign = document.createElement('button');
  sign.className = 'sign';
  sign.dataset.kind = kind;
  sign.innerHTML = `${drawing(kind)}<span><b lang="ur">${CALLS[kind][3]}</b><small>${ENGLISH[kind]}</small></span>`;
  sign.onclick = () => call(kind);
  $('pick').append(sign);
}
$('hear').onclick = () => {
  call('fire');
  $('phone').scrollIntoView({ block: 'nearest' });
};
$('replay').onclick = listen;
$('approve').onclick = approve;
$('restart').onclick = () => {
  reset();
  document.querySelector('.sign').focus({ preventScroll: true });
};
voice.onplay = voice.onpause = voice.onended = () => $('phone').classList.toggle('playing', !voice.paused);
document.querySelector('.wave').innerHTML = [0.4, 0.7, 1, 0.55, 0.85, 1, 0.5, 0.75, 0.4]
  .map((loud, i) => `<i style="--loud:${loud};animation-delay:-${i * 0.17}s"></i>`)
  .join('');

// --- The problems: choosing one shows its screen --------------------------------
$('cases').onclick = ({ target }) => {
  const chosen = target.closest('button')?.parentElement;
  if (!chosen) return;
  for (const item of $('cases').children) {
    item.classList.toggle('on', item === chosen);
    item.firstElementChild.setAttribute('aria-pressed', item === chosen);
  }
};
