// The user's phone: pick the emergency, confirm the place, then answer pictures during the call.

const KINDS = {
  fire: { urdu: 'آگ', english: 'Fire' },
  medical: { urdu: 'طبیعت خراب', english: 'Medical' },
  accident: { urdu: 'حادثہ', english: 'Accident' },
  violence: { urdu: 'خطرہ', english: 'Danger' },
};

// News worth one tap during the call.
const UPDATES = {
  breathing: {
    value: 'no',
    urdu: 'سانس',
    label: 'cannot breathe properly',
    picture: drawPicture('choking'),
  },
  conscious: { value: 'no', urdu: 'بے ہوش', label: 'unconscious', picture: drawPicture('faint') },
  bleeding: { value: 'yes', urdu: 'خون', label: 'heavy bleeding', picture: drawPicture('bleeding') },
  injured: { value: 'yes', urdu: 'زخمی', label: 'someone is injured', picture: drawPicture('wound') },
  trapped: { value: 'yes', urdu: 'پھنس گئے', label: 'trapped', picture: drawPicture('door_locked') },
};
const UPDATES_FOR = {
  fire: ['breathing', 'injured', 'trapped'],
  medical: ['breathing', 'conscious', 'bleeding'],
  accident: ['conscious', 'bleeding', 'trapped'],
  violence: ['injured', 'bleeding', 'trapped'],
};

let call = { status: 'idle' }; // the latest state from the server
let questions; // the answers the server accepts, by question
let chosen; // the emergency picked, before the call starts
let shownQuestion;
let pin = null; // where the user is, as far as this phone knows: { lat, lng, accuracy, byHand }
let editing = false; // correcting the pin during a call
let watch; // the running GPS search
let alarmEars; // a promise of how to stop listening for an alarm, or undefined
let fixing = null; // the answer being changed: a slot, the number of an answer, 'message', or 'all' to choose which

const caption = (urdu) => `<small lang="ur">${urdu}</small>`;
const inCall = () => call.status !== 'idle';
const needsSilence = (kind) => kind === 'violence';

// --- Screens ---------------------------------------------------------------

const pinMap = makeMap('pinMap', {
  onPick: ({ lat, lng }) => {
    pin = { lat, lng, byHand: true };
    drawPin();
  },
});
const liveMap = makeMap('liveMap');
const MAPS = { confirm: pinMap, live: liveMap };

function show(screen) {
  for (const id of ['pick', 'confirm', 'live', 'ended']) $(id).hidden = id !== screen;
  MAPS[screen]?.resize();
}

const titleOf = (kind) => `<span lang="ur">${KINDS[kind].urdu}</span>${KINDS[kind].english}`;

function showConfirm(kind) {
  $('confirm').dataset.kind = kind;
  $('confirmIcon').innerHTML = drawing(kind);
  $('confirmTitle').innerHTML = titleOf(kind);
  show('confirm');
}

// --- Where the user is -----------------------------------------------------

function drawPin() {
  pinMap.show(pin && { ...pin, confirmed: pin.byHand });
  $('gps').innerHTML = icon(pin ? 'pin' : 'tap'); // no GPS: tap the map to say where you are
  $('confirm').classList.remove('searching');
}

// Keep improving the fix until the user confirms a pin. GPS never moves one placed by hand.
function findMe() {
  if (watch !== undefined || !navigator.geolocation) return;
  $('gps').innerHTML = icon('pin');
  $('confirm').classList.add('searching');
  watch = navigator.geolocation.watchPosition(
    onFix,
    () => {
      if (!pin) drawPin();
    },
    { enableHighAccuracy: true, timeout: 10000 },
  );
}

function onFix({ coords: { latitude: lat, longitude: lng, accuracy } }) {
  const settled = pin?.byHand || call.location?.confirmed;
  if (settled || (pin && accuracy >= pin.accuracy)) return;
  pin = { lat, lng, accuracy };
  drawPin();
  if (inCall()) deliver('/location', pin); // found after the call started: send it now
}

function stopFinding() {
  navigator.geolocation?.clearWatch(watch);
  watch = undefined;
}

// --- Listening for an alarm ------------------------------------------------

// A smoke alarm is no use to someone who can't hear it, so the phone listens during the call (alarm.js).
// The sound never leaves the phone: only "I heard an alarm" does. Not in danger, where a permission
// question or a microphone light could give someone away.
function startListening(kind) {
  stopListening();
  if (needsSilence(kind)) return;
  alarmEars = listenForAlarm(() => {
    deliver('/heard');
    stopListening(); // once is enough: let go of the microphone
  });
}

function stopListening() {
  alarmEars?.then((stop) => stop()); // also when the user has not answered the permission question yet
  alarmEars = undefined;
}

// --- A hard fall -----------------------------------------------------------

// The phone feels a hard fall (fall.js). Outside a call it asks whether they are all right, and calls by itself if
// nobody answers: for someone who fell and can't reach the phone. In a call it only tells the operator, who leads.
const FALL_WAIT_MS = 30000; // LINES.fallAuto in agent/facts.js says "thirty seconds"
const FALL_FRESH_MS = 5 * 60000; // a call started this soon after "help" is told that the phone felt a fall
let fellAt = -Infinity; // when they answered a fall with "help"
let fallTimer;
let foundForFall = false; // the GPS search began with the fall, so "I'm fine" ends it
let fallAwake; // a promise of the screen's lock: a screen that sleeps stops the count, and the call with it

function onFall() {
  if (!inCall()) return $('fallAlert').hidden && askAfterFall();
  if (!call.fall) deliver('/fell').then(showFallTold);
}

// In a call the fall changes nothing on the screen, so a short note says that it was felt and passed on.
// Not in a Danger call: nothing lights up for someone who is hiding.
function showFallTold() {
  if (document.body.classList.contains('silent')) return;
  $('fallTold').hidden = false;
  setTimeout(() => ($('fallTold').hidden = true), 5000);
}

function askAfterFall() {
  foundForFall = watch === undefined;
  findMe(); // the call may have to go without them: where they are now
  const until = Date.now() + FALL_WAIT_MS;
  $('fallAlert').hidden = false;
  fallAwake = navigator.wakeLock?.request('screen').catch(() => null);
  (function count() {
    const left = Math.ceil((until - Date.now()) / 1000);
    if (left <= 0) return callAfterFall();
    $('fallCount').textContent = left;
    buzz(300); // every second: for them, and for anyone near
    fallTimer = setTimeout(count, 1000);
  })();
}

function closeFallAlert() {
  clearTimeout(fallTimer);
  fallAwake?.then((lock) => lock?.release());
  $('fallAlert').hidden = true;
}

// Nobody answered, so the phone calls. The operator hears only what it felt, and the person can say what happened
// when they are able. It runs as a medical call so that the news buttons fit someone who fell (kindUnknown).
function callAfterFall() {
  closeFallAlert();
  if (!$('confirm').hidden) {
    fellAt = Date.now(); // they had already tapped what happened: that call goes, and says the phone felt a fall
    return confirmPin();
  }
  chosen = 'medical';
  silentMode.set(false);
  const place = pin && { lat: pin.lat, lng: pin.lng, accuracy: pin.accuracy, confirmed: !!pin.byHand };
  deliver('/start', { emergency_type: chosen, fall: 'auto', ...place }).then(listen);
  startListening(chosen);
}

$('fallOk').onclick = () => {
  closeFallAlert();
  if (foundForFall) stopFinding();
};
$('fallHelp').onclick = () => {
  closeFallAlert();
  fellAt = Date.now(); // the call they start now says that the phone felt a fall
  show('pick');
};

// The phone feels a fall from the first screen on. An iPhone sends nothing until the person says yes after a tap,
// so the button shows only when no readings come. Not by the browser alone: some that never ask have the function too.
function watchFalls() {
  watchForFalls(onFall);
  if (new URLSearchParams(location.search).has('motion')) showMotion();
  if (!motionNeedsAsking() || !matchMedia('(pointer: coarse)').matches) return; // a laptop has nothing to feel
  const allow = async () => {
    if (await askForMotion()) $('fallWatch').hidden = true; // the readings now reach watchForFalls
  };
  addEventListener('click', allow, { once: true }); // the first tap anywhere asks; the button stays for a "no"
  let feels = false;
  const reading = ({ accelerationIncludingGravity: push }) => (feels ||= push?.x != null);
  addEventListener('devicemotion', reading);
  setTimeout(() => {
    removeEventListener('devicemotion', reading);
    $('fallWatch').hidden = feels;
  }, 2000);
  $('fallWatch').onclick = allow;
}

// user.html?motion shows what the phone feels, to tune the numbers in fall.js on a real phone. Tap it to start over.
function showMotion() {
  const box = document.body.appendChild(document.createElement('pre'));
  box.style.cssText =
    'position:fixed;left:0;right:0;bottom:0;z-index:30;white-space:pre-wrap;margin:0;padding:8px;font:13px monospace;color:#0f0;background:#000d';
  let count, low, high, air, airSince, now;
  const reset = () => ([count, low, high, air, airSince, now] = [0, Infinity, -Infinity, 0, null, 0]);
  reset();
  box.onclick = reset;
  addEventListener('devicemotion', ({ accelerationIncludingGravity: p }) => {
    if (p?.x == null) return;
    const t = performance.now();
    now = Math.hypot(p.x, p.y, p.z) / 9.81;
    [count, low, high] = [count + 1, Math.min(low, now), Math.max(high, now)];
    if (now < FREE_FALL_G) air = Math.max(air, t - (airSince ??= t));
    else airSince = null;
  });
  let falls = 0;
  watchForFalls(() => falls++); // its own detector, counting what onFall is told
  setInterval(() => {
    box.textContent = [
      `secure ${isSecureContext}  readings ${count}  now ${now.toFixed(2)} g  falls felt ${falls}`,
      `lowest ${low.toFixed(2)} g  highest ${high.toFixed(2)} g  longest in the air ${Math.round(air)} ms`,
    ].join('\n');
  }, 250);
}

// --- What the user taps ----------------------------------------------------

function choose(kind) {
  chosen = kind;
  silentMode.set(needsSilence(kind)); // before the next screen lights up
  showConfirm(kind);
  if (pin) drawPin();
  else findMe();
}

// Tick: start the call, or send the corrected pin.
// Works without a location too: help must never wait for GPS.
function confirmPin() {
  const place = pin && { lat: pin.lat, lng: pin.lng, accuracy: pin.accuracy, confirmed: true };
  if (place) stopFinding();
  if (!editing) {
    // first: help must not wait for the microphone. Then a new connection: the old one may have died while the phone slept.
    const fell = Date.now() - fellAt < FALL_FRESH_MS && { fall: true };
    deliver('/start', { emergency_type: chosen, ...place, ...fell }).then(listen);
    return startListening(chosen);
  }
  editing = false;
  show('live');
  if (place) deliver('/location', place);
}

function editPin() {
  editing = true;
  if (call.location && !pin?.byHand) pin = { ...call.location };
  showConfirm(call.facts.emergency_type);
  drawPin();
}

function cancel() {
  if (!editing) {
    forgetUnsent(); // a call that could not be placed yet is no longer wanted
    silentMode.set(false);
    return show('pick');
  }
  editing = false;
  pin = call.location && { ...call.location }; // forget the move
  show('live');
}

function tap(slot, value) {
  buzz(80);
  deliver('/tap', { slot, value }, { key: `answer ${slot}` });
}

// --- Putting a wrong tap right ----------------------------------------------

const FIX_IDLE_MS = 15000; // opened by accident, or forgotten: the call comes back by itself
let fixIdle;
function fix(what) {
  const was = fixing;
  fixing = what;
  clearTimeout(fixIdle);
  if (what !== null) fixIdle = setTimeout(() => fix(null), FIX_IDLE_MS);
  shownQuestion = shownFix = undefined;
  renderQuestions();
  if ((was === null) !== (what === null)) checkIn(); // the server holds the time of the open question
}
addEventListener('pointerdown', () => fixing !== null && fixIdleAgain(), true);
function fixIdleAgain() {
  clearTimeout(fixIdle);
  fixIdle = setTimeout(() => fix(null), FIX_IDLE_MS);
}

const mine = makeMyAnswers({ onChange: (key) => fix(key), onAll: () => fix('all'), onBack: () => fix(null) });

// Sends the changed answer, unless it is the one they had, and returns to the call.
function sendFix(changed, path, body, key) {
  if (changed) {
    buzz(80);
    deliver(path, body, { key });
  }
  fix(null);
}

let shownFix; // drawn already: an update from the server must not draw it again under the finger
function renderFix() {
  const words = fixing === 'message' ? call.message : call.answers[fixing];
  const key = fixing === 'all' ? JSON.stringify([call.facts, call.answers, call.skipped]) : String(fixing);
  if (key === shownFix) return;
  shownFix = key;
  const overlay = $('overlay');
  overlay.classList.add('changing');
  if (fixing === 'all') {
    showMessage(null);
    return mine.drawAll(overlay, call);
  }
  if (!words) {
    showMessage(null);
    const slot = fixing;
    const chosen = call.facts[slot];
    const isKind = slot === 'emergency_type';
    return showQuestion(overlay, slot, isKind ? Object.keys(KINDS) : questions[slot], {
      chosen,
      onAnswer: (value) => sendFix(value !== chosen, '/tap', { slot, value, fixed: true }, `answer ${slot}`),
      onSkip: isKind
        ? undefined
        : () => sendFix(chosen !== undefined, '/tap', { slot, value: null, fixed: true }, `answer ${slot}`),
    });
  }
  overlay.style.display = 'none';
  if (fixing === 'message') {
    const { lines, icons, answers, options } = words;
    const question = lines.at(-1);
    return showMessage(
      { lines, icons, answers, options },
      {
        onAnswer: (value, label) =>
          sendFix(!!answers && value !== null, '/reply', { value, question, label }, `answer ${question}`),
      },
    );
  }
  const change = fixing;
  const { question, value: chosen, buttons } = words;
  showMessage(
    { lines: [question], ...buttons },
    {
      chosen,
      onAnswer: (value, label) =>
        sendFix(value !== chosen, '/reply', { change, value, question, label }, `answer ${question}`),
    },
  );
}

const NOT_SEEN = { looked: false, marks: [], wait: 3000 };
const disguise = makeDisguise();
const sight = makeSight();
const camera = makeCamera({
  // What the AI sees in the live picture. If it can't answer, the camera works without boxes.
  find: (jpeg) =>
    fetch('/look', {
      method: 'POST',
      headers: asPhone({ 'content-type': 'image/jpeg' }),
      body: jpeg,
      signal: AbortSignal.timeout?.(10000), // a connection that hangs must not stop the camera from looking again
    })
      .then((response) => (response.ok ? response.json() : NOT_SEEN))
      .catch(() => NOT_SEEN),
  confirm: sight.confirm,
  // Later, not now: it may close in the middle of drawing the call.
  onToggle: () =>
    setTimeout(() => {
      renderQuestions();
      checkIn(); // the server stops the clock of the questions held back
    }),
  send(jpeg, { x, y, marks, region, sees, match, look }) {
    buzz(80);
    const place = new URLSearchParams({ ...(x !== undefined && { x, y }), marks: JSON.stringify(marks) });
    if (look) place.set('look', look);
    if (region) place.set('region', JSON.stringify(region));
    if (sees) place.set('sees', sees);
    if (sees) place.set('match', Math.min(99, Math.round(match * 100))); // never 100%: it is still a guess
    deliver(`/photo?${place}`, jpeg, { key: '/photo', type: 'image/jpeg' });
  },
});

$('openCamera').onclick = camera.open;
$('back').onclick = cancel;
$('confirmPin').onclick = confirmPin;
$('fixPin').onclick = editPin;
$('updates').onclick = (event) => {
  const slot = event.target.closest('button')?.dataset.slot;
  if (!slot) return;
  // Already sent: the phone answers the finger, but the same news is not sent again.
  if (call.facts[slot] === UPDATES[slot].value) buzz(80);
  else tap(slot, UPDATES[slot].value);
};

// --- The call, as the server sees it ---------------------------------------

function renderUpdates(kind) {
  // Preserve focus and earlier checkmarks when just one answer changes.
  const updates = $('updates');
  if (updates.dataset.kind !== kind) {
    updates.dataset.kind = kind;
    updates.innerHTML = UPDATES_FOR[kind]
      .map((slot) => `<button data-slot="${slot}" aria-label="${UPDATES[slot].label}"></button>`)
      .join('');
  }
  for (const button of updates.children) {
    const { slot } = button.dataset;
    const { value, picture, urdu } = UPDATES[slot];
    const sent = call.facts[slot] === value;
    button.classList.toggle('sent', sent);
    button.setAttribute('aria-pressed', sent);
    // Always with its word: in tests, people misread pictures that stood alone, "unconscious" most of all.
    put(button, picture + caption(urdu) + (sent ? `<span class="told">${icon('check')}</span>` : ''));
  }
}

// The user can't hear the call, so show the last thing said as text.
function lastLine() {
  const line = call.log.findLast(({ who }) => who === 'operator' || who === 'ai');
  return line ? `${icon(line.who === 'ai' ? 'voice' : 'headset')}<span lang="ur">${escapeHtml(line.text)}</span>` : '';
}

// Not knowing what happens next is the worst part of waiting: calling, talking, help approved.
const STEP = { preparing: 1, ringing: 1, active: 2, approved: 3, rejected: 2 };
function renderProgress() {
  [...$('progress').children].forEach((part, index) => {
    part.className = index < STEP[call.status] - 1 || call.status === 'approved' ? 'done' : '';
    if (index === STEP[call.status] - 1 && call.status !== 'approved') part.className = 'here';
  });
  $('progress').setAttribute('aria-label', `step ${STEP[call.status]} of 3`);
}

// How long until help, counted on the phone. The server says how far the simulated ambulance is.
let etaTimer;
let arrivesAt;
function renderEta({ help }) {
  clearInterval(etaTimer);
  $('eta').hidden = !help;
  if (!help) return;
  arrivesAt = Date.now() + help.duration - help.elapsed;
  const count = () => {
    const minutes = Math.ceil((arrivesAt - Date.now()) / 60000);
    const text = minutes > 0 ? `مدد ${minutes} منٹ دور ہے` : 'مدد پہنچنے والی ہے';
    put($('eta').lastElementChild, text);
  };
  count();
  etaTimer = setInterval(count, 1000);
}

// The current step glows while the AI speaks, for a user who can't hear it. The sound plays on the
// operator's side, so how long it lasts is judged from the length of the text.
const MS_PER_LETTER = 75;
let quietAgain;
let speakingUntil = 0;
function showSpeaking({ text, urgent }) {
  const now = Date.now();
  speakingUntil = (urgent ? now : Math.max(now, speakingUntil)) + text.length * MS_PER_LETTER;
  $('progress').classList.add('speaking');
  $('talking').hidden = false;
  clearTimeout(quietAgain);
  quietAgain = setTimeout(() => {
    $('progress').classList.remove('speaking');
    $('talking').hidden = true;
  }, speakingUntil - now);
}

// A kind close instead of a sudden first screen. It only praises: it promises nothing.
const FAREWELL = {
  approved: 'آپ نے بہت ہمت سے کام لیا۔ آپ اکیلے نہیں ہیں۔',
  other: 'دوبارہ مدد چاہیے تو نیچے دبائیں۔',
};
function sayGoodbye(lastCall) {
  const { status } = lastCall;
  $('endedTitle').textContent = 'کال ختم ہو گئی ہے';
  showFarewellPortrait($('farewell'), lastCall);
  $('endedText').textContent = FAREWELL[status] ?? FAREWELL.other;
  show('ended');
}
// The server started again and no longer knows this call. Nobody is coming because of it, so never a kind goodbye.
function sayLost() {
  $('farewell').replaceChildren();
  $('endedTitle').textContent = 'کال کٹ گئی ہے';
  $('endedText').textContent = 'آپریٹر کو اب آپ کی کال نظر نہیں آ رہی۔ مدد کے لیے دوبارہ کال کریں۔';
  show('ended');
  buzz([120, 90, 120]); // not in silent mode
}
$('again').onclick = () => show('pick');

// The way into the camera. In a row of its own, in the same place for the whole call: it is not one more piece of news.
// Which calls have it is decided in one place, mayPhotograph in agent/call.js.
function renderCamera() {
  const { photo } = call;
  if (!call.camera) camera.close();
  else sight.load(); // only in a call that may use the camera, and never before help is called
  $('openCamera').hidden = !call.camera;
  $('openCamera').className = photo ? 'sent' : '';
  // Sent: the photo itself, a tick, and that another one may follow.
  const shown = photo ? `<img src="/photo/${photo.id}.jpg" alt="">${icon('check')}` : icon('camera');
  put($('openCamera'), shown + caption(photo ? 'ایک اور تصویر بھیجیں' : 'تصویر بھیجیں'));
}

// Someone who can't speak can't phone home either. Once help is approved, their phone's own share menu sends the family
// a link that shows how far help is (agent/family.js decides when). We never see whom they choose.
// The words are in family-message.js. Their place is in them only when they tick it, and a new call starts unticked.
let placeFor = null; // the call whose place they ticked to send too
function renderFamily({ family, id, location: place }) {
  const button = $('tellFamily');
  button.hidden = !family;
  $('familyPlace').hidden = !family || !place;
  $('familyPlace').setAttribute('aria-pressed', placeFor === id);
  if (!family) return;
  button.classList.toggle('opened', family.opened);
  button.setAttribute('aria-label', family.opened ? 'your family opened the message, send again' : 'tell my family');
  const words = family.opened ? 'پیغام کھل گیا ہے' : 'گھر والوں کو بتائیں';
  const seen = family.opened ? `<span class="told">${icon('check')}</span>` : '';
  put(button, `<span class="picture">${drawPicture('family')}${seen}</span><span lang="ur">${words}</span>`);
}
$('familyPlace').onclick = () => {
  buzz(40);
  placeFor = placeFor === call.id ? null : call.id;
  renderFamily(call);
};
$('tellFamily').onclick = async () => {
  if (!call.family) return;
  buzz(80);
  const url = new URL(call.family.link, location.origin).href;
  const text = familyMessage(placeFor === call.id && call.location);
  try {
    await navigator.share({ text, url });
  } catch (e) {
    if (e.name === 'AbortError') return; // they closed the menu: nothing was sent, and the button is still there
    // No share menu here, such as on an address without https: WhatsApp is opened instead.
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`);
  }
};

function renderCall() {
  const kind = call.facts.emergency_type;
  silentMode.set(call.silent); // a danger call stays dark, also when the emergency is changed
  if (call.silent) stopListening();
  if (!editing && $('live').hidden) show('live');
  $('live').dataset.kind = $('overlay').dataset.kind = kind;
  $('live').className = call.status;
  // Once the place is confirmed the map shrinks and the call gets the room; the map re-measures itself.
  const placed = String(!!call.location?.confirmed);
  if ($('live').dataset.placed !== placed) {
    $('live').dataset.placed = placed;
    requestAnimationFrame(liveMap.resize);
  }
  // A call the phone placed after a fall is not "medical" to them: nobody said what happened yet.
  const fell = call.fall?.auto && !call.fall.tapped;
  put($('liveIcon'), fell ? drawPicture('fall') : drawing(kind));
  put($('liveTitle'), fell ? `<span lang="ur">${'گر گئے'}</span>Fall` : titleOf(kind));
  // While talking there is nothing to do, so no picture: the line says enough.
  put(
    $('todoIcons'),
    call.screenIcons[0] === 'call'
      ? ''
      : call.screenIcons.map((name) => (name === 'escape' ? drawPicture(name) : icon(name))).join(''),
    { y: 6 },
  );
  put($('screen'), escapeHtml(call.screen), { y: 4 });
  put($('said'), lastLine(), { y: 5 });
  renderProgress();
  renderEta(call);
  renderUpdates(kind);
  renderCamera();
  renderFamily(call);
  $('fixPin').className = call.location?.confirmed ? '' : 'wait'; // glows until the place is confirmed
  // Last, because the text above decides how much room the map has.
  liveMap.show(call.location, { follow: !call.help });
  liveMap.drive(call.help);
}

function renderIdle(lastCall) {
  if (lastCall.status !== 'idle') {
    forgetUnsent();
    camera.close();
    stopFinding();
    stopListening();
    pin = null;
    editing = false;
    fixing = null;
    clearTimeout(fixIdle);
    pinMap.show(null);
    // After a danger call the screen stays dark: the person may still be hiding. Picking another emergency lights it.
    if (lastCall.server !== call.server) {
      if (!lastCall.silent) silentMode.set(false);
      sayLost();
    } else if (lastCall.silent) show('pick');
    else {
      silentMode.set(false);
      sayGoodbye(lastCall);
    }
  }
  renderEta({});
  liveMap.show(null);
  liveMap.drive(null);
}

function ask(slot, again) {
  // "What happened?" after the phone called by itself: the four emergencies, as on the first screen.
  showQuestion($('overlay'), slot, slot === 'emergency_type' ? Object.keys(KINDS) : questions[slot], {
    onAnswer: (value) => tap(slot, value),
    onSkip: () => deliver('/skip', { slot }, { key: `answer ${slot}` }),
  });
  if (!again) buzz([120, 90, 120]); // enough to notice, not enough to startle
}

function render(state) {
  const before = call;
  call = state;
  if (inCall()) renderCall();
  else renderIdle(before);

  renderQuestions();
  renderStillThere();
  disguise.render(call, inCall());
  stayAwake();
}

// While the user points the camera, only what the operator asked may cover it. The set pictures wait.
// While they change an answer, everything else waits behind it.
let askedFor; // the question that was on the screen before they went to change an answer
function renderQuestions() {
  const aiming = camera.isOpen();
  mine.render(call, { shown: inCall() && !aiming && !editing, changing: fixing !== null });
  if (fixing !== null) return renderFix();
  $('overlay').classList.remove('changing');
  if (showMessage(call.message)) buzz([120, 90, 120]);
  const pending = aiming && !call.asks?.includes(call.pending) ? null : call.pending;
  if (pending === shownQuestion) return;
  shownQuestion = pending;
  if (pending) ask(pending, pending === askedFor);
  else $('overlay').style.display = 'none';
  askedFor = pending;
}

// --- Staying with them until help is there ----------------------------------

// Help is on the way and nobody asks anything now. After a while without a touch the phone asks whether they are
// still with us, with a kind picture (stayOn in agent/call.js). Any touch answers it; silence is told to the operator.
let stillAnswered; // the one they touched already: it must not come back while the server hears of it
let stillAsked;
function renderStillThere() {
  const asked = inCall() && call.stillThere?.at !== stillAnswered ? call.stillThere : null;
  $('checkIn').hidden = !asked;
  if (!asked) return;
  put(
    $('checkIn'),
    `${drawPicture(asked.picture)}<b lang="ur">${escapeHtml(asked.text)}</b><span lang="ur">${escapeHtml(call.screen)}</span>` +
      `<span class="here">${icon('check')}<span lang="ur">میں یہاں ہوں</span></span>`,
  );
  if (stillAsked !== asked.at) buzz([120, 90, 120]); // asked again: felt again
  stillAsked = asked.at;
}
$('checkIn').onclick = () => {
  stillAnswered = call.stillThere?.at;
  $('checkIn').hidden = true;
  buzz(80);
  deliver('/alive'); // sent until it arrives: this touch must not be lost to a weak signal
};

// A screen that switched itself off can ask nothing, so it stays awake while the phone stays with them.
let awake; // a promise of the screen's lock
function stayAwake() {
  if (!(inCall() && call.stays && !document.hidden)) {
    awake?.then((lock) => lock?.release());
    awake = undefined;
  } else if (!awake && navigator.wakeLock) {
    const mine = navigator.wakeLock.request('screen').catch(() => null); // refused: the call goes on without it
    awake = mine;
    // The browser lets go of it when the page is hidden: it is taken again when the page is back.
    mine.then((lock) => lock?.addEventListener('release', () => awake === mine && (awake = undefined)));
  }
}
document.addEventListener('visibilitychange', stayAwake);

// --- Still here ------------------------------------------------------------

let events;
const listen = () => {
  events?.close();
  events = connect({ state: render, say: showSpeaking }, 'user');
};

onSignalBack = () => {
  onRefused();
  listen();
};

// Any touch during the call, on any part of the screen, tells the operator someone is there.
const TOUCH_EVERY_MS = 1000;
let touchedAt = 0;
function noticeTouch() {
  if (!inCall() || Date.now() - touchedAt < TOUCH_EVERY_MS) return;
  touchedAt = Date.now();
  post('/alive').catch(() => {});
}
for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, noticeTouch, true);

// The phone checks in during the call. A frozen connection looks open from both ends: this is how the operator
// learns that the phone is gone, and how the person learns that nobody can hear them.
const CHECK_IN_MS = 4000;
let cutOff = false;
async function checkIn() {
  if (!inCall()) return;
  try {
    const response = await fetch('/here', {
      method: 'POST',
      headers: asPhone(),
      body: JSON.stringify({ hidden: document.hidden, camera: camera.isOpen(), changing: fixing !== null }),
      signal: AbortSignal.timeout?.(6000),
    });
    if (!response.ok) throw new Error('no answer');
    if (cutOff) listen(); // the old connection may be dead without knowing it
    cutOff = false;
  } catch {
    cutOff = true;
    document.body.classList.add('offline');
  }
}
setInterval(checkIn, CHECK_IN_MS);
document.addEventListener('visibilitychange', checkIn);
// Before a call nothing checks in: a phone that wakes up takes a new connection, or it would miss its own call.
document.addEventListener('visibilitychange', () => !document.hidden && !inCall() && listen());

// What the page says while nothing gets through. An expired pass is not a bad signal: the code must be scanned again.
const NO_SIGNAL = $('offlineText').textContent;
const SCAN_AGAIN = 'کوڈ دوبارہ سکین کریں';
onRefused = (status) => ($('offlineText').textContent = status === 401 ? SCAN_AGAIN : NO_SIGNAL);

// Without the settings there are no signs to press, so they are asked for until they come.
async function settings() {
  for (;;) {
    try {
      const config = await getConfig();
      onRefused();
      return config;
    } catch ({ status }) {
      onRefused(status);
      document.body.classList.add('offline');
      await new Promise((next) => setTimeout(next, RETRY_MS));
    }
  }
}

async function start() {
  const config = await settings();
  questions = config.questions;
  for (const kind of config.emergencies) {
    const sign = document.createElement('button');
    sign.className = 'sign';
    sign.dataset.kind = kind;
    sign.innerHTML = `${drawing(kind)}<span class="name"><span lang="ur">${KINDS[kind].urdu}</span><small>${KINDS[kind].english}</small></span>`;
    sign.onclick = () => choose(kind);
    $('signs').append(sign);
  }
  watchFalls();
  // Asked as the page opens, and the answer thrown away: after a fall nobody may be able to say yes.
  navigator.geolocation?.getCurrentPosition(
    () => {},
    () => {},
  );
  listen();
}
// The server may be restarting as the page opens: try again, never a blank first screen.
start().catch(() => setTimeout(() => location.reload(), 2000));
