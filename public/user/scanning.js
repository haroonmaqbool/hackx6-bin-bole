// Answer with a blink, or with one touch anywhere: for someone who cannot hit a small target, or cannot use
// their hands at all. The answers light up one at a time, and one signal picks the lit one.

// ponytail: one speed for everyone (make SCAN_MS a setting if real users need it), and a blink is only seen
// while this page is open and the face is lit.
const SCAN_MS = 1800; // how long each answer stays lit
const REST_MS = 700; // after a pick, so one signal cannot pick twice
const TICK_MS = 150; // how often the page is checked for new buttons
const LOOK_MS = 80; // how often the camera is checked: about 12 times a second, so the phone stays cool
const SHUT = 0.5; // eyes this closed count as closed. Raise it if looking down at the phone picks by itself.
const SCAN_KEY = 'binbole-scanning';
const MEDIAPIPE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
const FACE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// --- Which buttons, and which one is lit -------------------------------------

// The buttons to step through right now: whatever is on top. During the call with no question showing there
// are none on purpose, so a stray touch or blink can never send urgent news.
function scanTargets() {
  if (!$('cover').hidden) return [];
  const all = (selector) => [...document.querySelectorAll(selector)];
  const layers = [
    all('#checkIn:not([hidden])'),
    all('#operatorMessage:not([hidden]) .answers button'),
    $('overlay').style.display === 'flex' ? all('#overlay button') : [],
    all('#pick:not([hidden]) #signs .sign'),
    $('confirm').hidden ? [] : [$('confirmPin'), $('back')], // yes first: help must not wait a turn
    all('#ended:not([hidden]) #again'),
  ];
  return layers.find((buttons) => buttons.length) ?? [];
}

let lit = null; // the button lit now
let listed = []; // the buttons as last seen
let turnAt = 0; // when the light moves on
let restUntil = 0;
let ticking;

function light(button) {
  lit?.classList.remove('lit');
  lit = button ?? null;
  lit?.classList.add('lit');
  turnAt = Date.now() + SCAN_MS;
}

// Runs often, so a new question starts from its first answer at once; the light itself moves every SCAN_MS.
// Returns false when the buttons have just changed, or just after a pick.
function scan(moveOn = true) {
  if (Date.now() < restUntil) return false;
  const buttons = scanTargets();
  const same = buttons.length === listed.length && buttons.every((button, index) => button === listed[index]);
  listed = buttons;
  if (!same) light(buttons[0]);
  else if (moveOn && Date.now() >= turnAt) light(buttons[(buttons.indexOf(lit) + 1) % buttons.length]);
  return same;
}

// The signal. If the buttons changed under the finger, nothing is picked: the user never saw them lit.
function pick() {
  if (!scanning.on || !scan(false) || !lit) return;
  const button = lit;
  light(null);
  listed = [];
  restUntil = Date.now() + REST_MS;
  button.click();
}

// Any real tap is the signal, wherever it lands. The click that pick() makes is not a real tap.
function onTap(event) {
  if (!event.isTrusted || event.target.closest('#scanToggle, #hide, #cover')) return;
  event.stopPropagation();
  event.preventDefault();
  pick();
}

// --- Blinks -------------------------------------------------------------------

// feed(closed, now) is true once when the eyes have stayed closed for holdMs, and not again until they open.
// An ordinary blink is over in 300 ms. closed: 0 to 1, or null when no face is seen.
function blinkSwitch(holdMs = 600) {
  let since = null; // when the eyes closed
  let fired = false;
  return (closed, now) => {
    if (!(closed > SHUT)) {
      since = null;
      fired = false;
      return false;
    }
    since ??= now;
    if (fired || now - since < holdMs) return false;
    fired = true;
    return true;
  };
}

// Watches the front camera for long blinks. Returns how to stop. With no camera, no permission or no
// network it does nothing, and touch still works.
async function watchBlinks(onBlink) {
  const toggle = $('scanToggle');
  const video = document.createElement('video');
  let looking;
  let landmarker;
  const stop = () => {
    clearInterval(looking);
    landmarker?.close();
    video.srcObject?.getTracks().forEach((track) => track.stop());
    video.remove();
    toggle.classList.remove('seen');
  };
  try {
    // The camera first: without it there is no reason to download the model.
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: 320, height: 240 },
    });
    video.playsInline = true;
    video.muted = true;
    video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
    document.body.append(video); // some phones only play a video that is on the page
    await video.play();
    const { FilesetResolver, FaceLandmarker } = await import(`${MEDIAPIPE}/vision_bundle.mjs`);
    landmarker = await FaceLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${MEDIAPIPE}/wasm`), {
      baseOptions: { modelAssetPath: FACE_MODEL },
      runningMode: 'VIDEO',
      outputFaceBlendshapes: true,
    });
    const feed = blinkSwitch();
    looking = setInterval(() => {
      if (video.readyState < 2) return;
      const now = performance.now();
      const face = landmarker.detectForVideo(video, now).faceBlendshapes[0]?.categories;
      const eye = (side) => face.find(({ categoryName }) => categoryName === `eyeBlink${side}`)?.score ?? 0;
      const closed = face ? (eye('Left') + eye('Right')) / 2 : null;
      toggle.classList.toggle('seen', !!face); // shows the user that the camera sees them
      // The light waits while the eyes are closed, so a long blink picks the answer the user was looking at.
      if (closed > SHUT) turnAt = Math.max(turnAt, Date.now() + 300);
      if (!feed(closed, now)) return;
      toggle.classList.add('blinked');
      setTimeout(() => toggle.classList.remove('blinked'), 400);
      onBlink();
    }, LOOK_MS);
    return stop;
  } catch {
    stop();
    return () => {};
  }
}

// --- On and off -----------------------------------------------------------------

const scanning = {
  on: false,
  onChange: null, // user.js tells the server
  watching: null, // a promise of how to stop the camera

  start() {
    if (this.on) return;
    this.on = true;
    document.body.classList.add('scanning');
    $('scanToggle').setAttribute('aria-pressed', 'true');
    document.addEventListener('click', onTap, true);
    ticking = setInterval(scan, TICK_MS);
    scan();
    this.watching = watchBlinks(pick);
    this.onChange?.(true);
    localStorage.setItem(SCAN_KEY, '1'); // last: a phone that refuses to store anything still scans
  },

  stop() {
    if (!this.on) return;
    this.on = false;
    document.body.classList.remove('scanning');
    $('scanToggle').setAttribute('aria-pressed', 'false');
    document.removeEventListener('click', onTap, true);
    clearInterval(ticking);
    light(null);
    listed = [];
    this.watching.then((stop) => stop()); // also when the camera was still starting
    this.onChange?.(false);
    localStorage.removeItem(SCAN_KEY);
  },

  toggle() {
    if (this.on) this.stop();
    else this.start();
  },
};

// Remembered, so a carer can set the phone up beforehand.
if (typeof document !== 'undefined') {
  $('scanToggle').onclick = () => scanning.toggle();
  if (localStorage.getItem(SCAN_KEY)) scanning.start();
}
