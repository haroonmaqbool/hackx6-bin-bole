// The family's page: how far help is, for someone who got the link. It shows what /family-status gives and nothing else.

const key = location.pathname.slice('/family/'.length);
const ASK_MS = 5000;

const MESSAGE = [
  'ابھی پیغام بھیجیں، کال نہ کریں',
  "Send a message, don't call. They can't talk on the phone right now.",
];
const CONTACT = ['ان سے خود رابطہ کریں', 'Contact them yourself to ask how they are.'];
// By step: the line in Urdu and in English, then what the family can do.
const STEPS = {
  checking: ['مدد کی ابھی تصدیق نہیں', 'Help is not confirmed right now', MESSAGE],
  approved: ['مدد منظور ہو گئی ہے', 'Help is approved', MESSAGE],
  coming: ['ایمبولینس راستے میں ہے', 'The ambulance is on its way', MESSAGE],
  near: ['ایمبولینس پہنچنے والی ہے', 'The ambulance is about to arrive', MESSAGE],
  arrived: ['مدد پہنچ گئی ہے', 'Help has arrived', CONTACT],
  ended: ['کال ختم ہو گئی ہے', 'The call has ended', CONTACT],
  gone: ['یہ لنک اب کام نہیں کرتا', 'This link no longer works', CONTACT],
};
const STOPS = { approved: 0, coming: 1, near: 1, arrived: 2 }; // the stop help has reached
const OVER = ['arrived', 'ended', 'gone'];

const write = (element, [urdu, english]) => {
  put(element.querySelector('[lang="ur"]'), urdu);
  put(element.querySelector('[lang="en"]'), english);
};

let help = null; // while it drives: { arrivesAt, duration }, on this phone's own clock
let step = 'loading';

function draw() {
  const left = help ? help.arrivesAt - Date.now() : 0;
  const shown = step === 'coming' && left <= 0 ? 'near' : step;
  const [urdu, english, advice] = STEPS[shown];
  const minutes = Math.ceil(left / 60000);
  const far = shown === 'coming' ? [`تقریباً ${minutes} منٹ`, `, about ${minutes} min`] : ['', ''];
  document.body.dataset.step = shown;
  write($('now'), [far[0] ? `${urdu}<em>${far[0]}</em>` : urdu, english + far[1]]);
  write($('advice'), advice);
  const at = STOPS[shown];
  $('road').hidden = at === undefined;
  if (at === undefined) return;
  [...$('road').children].slice(0, 3).forEach((stop, index) => {
    stop.className = index < at || shown === 'arrived' ? 'done' : index === at ? 'here' : '';
    if (index === at) stop.setAttribute('aria-current', 'step');
    else stop.removeAttribute('aria-current');
  });
  // How far down the road, from 0 to 1. Only the operator can say "arrived", so it waits just before the last stop.
  const driven = help ? Math.min(1, 1 - left / help.duration) : 0;
  $('road').style.setProperty('--at', shown === 'arrived' ? 1 : at === 0 ? 0 : 0.24 + 0.52 * Math.max(0, driven));
}

let timer;
async function refresh() {
  const response = await fetch(`/family-status?key=${encodeURIComponent(key)}`).catch(() => null);
  document.body.classList.toggle('offline', !response || response.status >= 500); // the page stays as it was
  if (response && response.status < 500) {
    const card = response.ok ? await response.json() : { step: 'gone' };
    step = card.step;
    help = step === 'coming' ? { arrivesAt: Date.now() + card.duration - card.elapsed, duration: card.duration } : null;
    draw();
  }
  if (OVER.includes(step)) return clearInterval(timer);
}
refresh();
timer = setInterval(refresh, ASK_MS);
setInterval(() => help && draw(), 1000);
document.addEventListener('visibilitychange', () => !document.hidden && !OVER.includes(step) && refresh());
