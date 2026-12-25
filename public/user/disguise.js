// The disguise, for someone hiding from a person who is a danger to them: the phone looks like a calculator while the
// call goes on underneath. A thumbs-up to the front camera puts the calculator up, and a thumbs-up takes it away again.
// The camera's picture is looked at on this phone and never leaves it: nothing is sent, kept or shown to anyone.
// Without the camera (refused, a dark room, an old phone, a slow line) nothing breaks: pressing and holding the
// calculator's number brings the call back, and the hide button works as before (silent-mode.js).

// The numbers to tune on a real phone: user.html?hand shows what the camera sees.
const THUMB = 'Thumb_Up'; // the model's name for the sign
const THUMB_SURE = 0.5; // how sure the model must be, from 0 to 1. Its own sample photo of a thumb scores 0.74 here
const THUMB_HOLD_MS = 700; // held this long: a hand passing by is not a sign
const THUMB_GONE_MS = 500; // away this long before a thumb counts again. A look the model missed is shorter
const LOOK_EVERY_MS = 250; // four looks a second: enough for a held sign, and easy on the battery

// A ready-made hand model, MediaPipe's gesture recognizer. About 18 MB the first time; the browser then keeps it.
const HAND_LIBRARY = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21'; // always the exact one we tried
const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';

// One look at a time, oldest first: { t: time in ms, sign: what the model sees, score: how sure, from 0 to 1 }.
// Returns true once when a thumbs-up has been held long enough, and not again until the thumb has gone away:
// one long thumbs-up changes the screen once, not back and forth.
function makeThumbWatcher() {
  let since = null; // when this thumb was first seen
  let lastSeen = -Infinity;
  let counted = false;
  return ({ t, sign, score }) => {
    if (sign === THUMB && score >= THUMB_SURE) {
      since ??= t;
      lastSeen = t;
      if (counted || t - since < THUMB_HOLD_MS) return false;
      return (counted = true);
    }
    if (t - lastSeen >= THUMB_GONE_MS) [since, counted] = [null, false];
    return false;
  };
}

// The calculator works: someone who picks up the phone and tries it sees nothing odd.
// One key at a time: digits, the point, + − × ÷, = and C. Returns what the display says.
// Each sum is worked out as it is typed, as a pocket calculator does: 2 + 3 × 4 = 20.
function makeCalculator() {
  const sums = { '+': (a, b) => a + b, '−': (a, b) => a - b, '×': (a, b) => a * b, '÷': (a, b) => a / b };
  let shown = '0';
  let kept = null; // the number before the sign
  let sign = null;
  let fresh = true; // the next digit starts a new number
  const clear = () => ([shown, kept, sign, fresh] = ['0', null, null, true]);
  // Ten digits, so 0.1 + 0.2 is 0.3. Dividing by zero is an error, as on any calculator.
  const workOut = () => {
    if (!sign || fresh) return;
    const answer = sums[sign](kept, +shown);
    shown = Number.isFinite(answer) ? String(+answer.toPrecision(10)) : 'Error';
  };
  return (key) => {
    if (key === 'C' || shown === 'Error') clear();
    if (/^\d$/.test(key)) {
      if (fresh || shown === '0') shown = key;
      else if (shown.length < 12) shown += key;
      fresh = false;
    } else if (key === '.') {
      if (fresh) shown = '0.';
      else if (!shown.includes('.')) shown += '.';
      fresh = false;
    } else if (key in sums) {
      workOut();
      [kept, sign, fresh] = [+shown, key, true];
    } else if (key === '=') {
      workOut();
      [sign, fresh] = [null, true];
    }
    return shown;
  };
}

async function loadHandModel() {
  const { FilesetResolver, GestureRecognizer } = await import(`${HAND_LIBRARY}/vision_bundle.mjs`);
  return GestureRecognizer.createFromOptions(await FilesetResolver.forVisionTasks(`${HAND_LIBRARY}/wasm`), {
    baseOptions: { modelAssetPath: HAND_MODEL },
    runningMode: 'VIDEO',
    numHands: 1,
  });
}

// Watches the front camera for the sign and calls onThumb each time it is given. onLook hears every look, or
// { problem } when there is nothing to look with. Never fails: no camera, no model or no permission is no sign,
// and nothing more.
function makeHandWatch(onThumb, onLook = () => {}) {
  const video = document.createElement('video');
  video.muted = video.playsInline = true;
  video.setAttribute('playsinline', '');
  // On the page, though nobody can see it: an iPhone keeps a camera picture moving only in a video that is on the page.
  video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.append(video);
  let model; // a promise of the hand model, kept for the rest of the visit
  let run = 0; // each start has its own number: one that was stopped meanwhile gives its camera back
  let on = false;
  let stream;
  let timer;

  function giveBack() {
    clearInterval(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = video.srcObject = null;
  }
  function stop() {
    on = false;
    run += 1;
    giveBack();
  }

  // Fetches the hand model, once. Not on a connection that is very slow or saving data (false): the call itself
  // needs it. A phone's guess of its own speed is not asked, as sight.js does for its 90 MB: it is often too low on
  // good Wi-Fi, and this is 18 MB once.
  function load() {
    const line = navigator.connection;
    if (line?.saveData || /2g/.test(line?.effectiveType ?? '')) return false;
    model ??= loadHandModel().catch((e) => {
      model = undefined; // the next try may have a better connection
      throw e;
    });
    model.catch(() => {}); // heard in start, unless the camera fails first
    return true;
  }

  async function start() {
    if (on) return;
    on = true;
    const mine = ++run;
    try {
      // A phone gives the camera only to a page on https. Said out loud: it fails without a word otherwise.
      if (!navigator.mediaDevices) return onLook({ problem: 'needs https' });
      if (!load()) return onLook({ problem: 'slow line' });
      onLook({ wait: 'camera' });
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 320, height: 240 },
      });
      if (mine !== run) return camera.getTracks().forEach((track) => track.stop());
      stream = video.srcObject = camera;
      await video.play();
      onLook({ wait: 'hand model' });
      const hands = await model;
      if (mine !== run) return;
      const held = makeThumbWatcher();
      timer = setInterval(() => {
        try {
          if (video.readyState < 2) return;
          const t = performance.now();
          const top = hands.recognizeForVideo(video, t).gestures[0]?.[0];
          const look = { t, sign: top?.categoryName ?? 'None', score: top?.score ?? 0 };
          onLook(look);
          if (held(look)) onThumb();
        } catch (e) {
          onLook({ problem: e.message });
        }
      }, LOOK_EVERY_MS);
    } catch (e) {
      if (mine !== run) return;
      giveBack(); // it stays "on", so the same call does not ask for the camera again and again
      onLook({ problem: e.name === 'NotAllowedError' ? 'camera not allowed' : `${e.name}: ${e.message}` });
    }
  }

  return { start, stop, load };
}

// The calculator on the page, and the camera that watches for the sign while someone is hiding.
function makeDisguise() {
  const KEYS = ['C', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '='];
  const tuning = new URLSearchParams(location.search).has('hand');
  const press = makeCalculator();
  let hiding = false; // a danger call is on

  $('keys').innerHTML = KEYS.map((key) => `<button data-key="${key}">${key}</button>`).join('');
  // On the way down, as a calculator does. (A click would also be held back between two keys by calm-taps.js.)
  $('keys').onpointerdown = ({ target }) => {
    if (target.dataset.key) $('sum').textContent = press(target.dataset.key);
  };

  // The hide button shows a thumb once the camera is really watching: the hand model takes a while to arrive the
  // first time, and until then the sign does nothing.
  const readout = tuning ? showHand() : () => {};
  const hand = makeHandWatch(
    () => set(!silentMode.disguised),
    (look) => {
      $('hide').classList.toggle('watching', !look.problem && !look.wait);
      // Until then, what it waits for, or why the sign can't be used on this phone.
      // ponytail: in the browser's own words. For real users: a picture.
      $('hide').dataset.hand = look.problem ?? (look.wait ? `… ${look.wait}` : '');
      readout(look);
    },
  );
  // The hand model is fetched as soon as the page is open, so the sign works from the first moment of a danger call.
  // ponytail: 18 MB for everyone who opens the page, also those who never hide. With real users: only on Wi-Fi, or
  // kept on the phone by a service worker.
  addEventListener('load', () => setTimeout(hand.load, 2000));
  // The camera is on only while it has something to do: in a danger call, and for someone still behind the
  // calculator after it, so the sign brings them back too.
  function watch() {
    if ((hiding || silentMode.disguised || tuning) && !document.hidden) return hand.start();
    hand.stop();
    $('hide').classList.remove('watching');
    $('hide').dataset.hand = '';
  }
  function set(disguised) {
    silentMode.disguise(disguised);
    watch();
  }
  // A phone takes the camera away from a page that is not on the screen: ask again when it is back.
  document.addEventListener('visibilitychange', watch);

  // The way back that needs no camera: press and hold the number, as on the black screen.
  let holding;
  const endHold = () => clearTimeout(holding);
  $('sum').onpointerdown = () => {
    endHold();
    holding = setTimeout(() => set(false), HOLD_MS);
  };
  $('sum').onpointerup = $('sum').onpointercancel = $('sum').onpointerleave = endHold;
  // And the way in that needs no camera: press and hold the hide button. A short tap is the black screen, as before.
  $('hide').onpointerdown = () => {
    endHold();
    holding = setTimeout(() => set(true), HOLD_MS);
  };
  $('hide').onpointerup = $('hide').onpointercancel = $('hide').onpointerleave = endHold;
  $('hide').oncontextmenu = (event) => event.preventDefault();
  $('disguise').oncontextmenu = (event) => event.preventDefault(); // a long press must not open a menu

  if (tuning) watch();
  return {
    // With every piece of news from the call.
    render(call, live) {
      hiding = live && call.silent;
      // The one thing the calculator gives away: a small dot when the real screen waits for their answer.
      const waits = call.pending || (call.message && !call.message.read) || call.stillThere;
      $('disguise').classList.toggle('waiting', live && !!waits);
      watch();
    },
  };
}

// user.html?hand shows what the camera sees, to tune the numbers above on a real phone, and watches for the sign
// without a danger call. Returns what to tell it.
function showHand() {
  const box = document.body.appendChild(document.createElement('pre'));
  box.style.cssText =
    'position:fixed;left:0;right:0;top:0;z-index:30;white-space:pre-wrap;margin:0;padding:8px;font:13px monospace;color:#0f0;background:#000d;pointer-events:none';
  box.textContent = 'hand: waiting for the camera and the model';
  const held = makeThumbWatcher(); // its own, counting what the page is told
  let looks = 0;
  let thumbs = 0;
  let best = 0;
  return (look) => {
    if (look.problem || look.wait) return (box.textContent = `hand: ${look.problem ?? `waiting for the ${look.wait}`}`);
    looks += 1;
    if (look.sign === THUMB) best = Math.max(best, look.score);
    if (held(look)) thumbs += 1;
    box.textContent = [
      `secure ${isSecureContext}  looks ${looks}  now ${look.sign} ${look.score.toFixed(2)}`,
      `best thumb ${best.toFixed(2)} (needs ${THUMB_SURE})  thumbs counted ${thumbs}`,
    ].join('\n');
  };
}
