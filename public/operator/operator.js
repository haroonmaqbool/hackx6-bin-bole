// The operator's desk: answer the call, talk to the AI, see the facts, approve help.

const KINDS = {
  fire: 'Fire',
  medical: 'Medical emergency',
  accident: 'Accident',
  violence: 'Danger from a person',
  fall: 'Hard fall, felt by the phone', // the phone placed the call and nobody has said what happened (kindUnknown)
};
const STATUS = {
  idle: 'No call',
  preparing: 'Caller is answering',
  ringing: 'Incoming call',
  active: 'On call',
  approved: 'Help approved',
  rejected: 'Rejected',
};
const LOG_ICON = { ai: 'voice', operator: 'headset', user: 'tap', gate: 'shield' };

// The facts card. words: how to show an answer (else as it is). urgent: the answer to show in red.
const YES_NO = { yes: 'Yes', no: 'No' };
const FACTS = {
  patient: { label: 'Needs help', words: { me: 'The caller', other: 'Someone else' } },
  conscious: { label: 'Conscious', words: YES_NO, urgent: 'no' },
  breathing: { label: 'Breathing', words: { yes: 'Normal', no: 'Not normal' }, urgent: 'no' },
  bleeding: { label: 'Bleeding', words: { yes: 'Heavy', no: 'Not heavy' }, urgent: 'yes' },
  floor: { label: 'Floor', words: { 0: 'Ground', 6: '6 or above' } },
  people_count: { label: 'People', words: { 4: '4 or more' } },
  injured: { label: 'Injured', words: YES_NO },
  trapped: { label: 'Trapped', words: YES_NO },
  age_group: { label: 'Age', words: { child: 'Child', adult: 'Adult', elderly: 'Elderly' } },
  fire_kind: {
    only: 'fire',
    label: 'Burning',
    words: {
      building: 'House or building',
      gas: 'Gas or cylinder',
      electric: 'Electrical',
      vehicle: 'Vehicle',
      smoke: 'Smoke only',
    },
  },
  medical_kind: {
    only: 'medical',
    label: 'Problem',
    words: {
      chest: 'Chest pain',
      collapse: 'Collapsed',
      seizure: 'Seizure',
      birth: 'Childbirth',
      poison: 'Poisoning',
      burn: 'Burn',
    },
  },
  accident_kind: {
    only: 'accident',
    label: 'Accident',
    words: {
      road: 'Road crash',
      fall: 'Fall from height',
      drowning: 'Drowning',
      shock: 'Electric shock',
      collapse: 'Building collapse',
      machine: 'Machine',
    },
  },
  danger_kind: {
    only: 'violence',
    label: 'Danger',
    words: {
      harassment: 'Harassment or being followed',
      robbery: 'Robbery or theft',
      home: 'Violence at home',
      attack: 'Attack',
      kidnap: 'Kidnapping attempt',
      breakin: 'Break-in',
    },
  },
  attacker_near: { only: 'violence', label: 'Attacker near', words: YES_NO, urgent: 'yes' },
  weapon: {
    only: 'violence',
    label: 'Weapon',
    words: { none: 'None seen', knife: 'Knife', gun: 'Gun', other: 'Other' },
  },
  safe_place: { only: 'violence', label: 'In a safe place', words: YES_NO },
};

// --- Talking to the AI -----------------------------------------------------

let current = { status: 'idle' }; // the call, as last sent by the server
let microphone = null; // open only during a call
let micCall; // the id of the call it was opened for
let stopListening;
let muted = false;

const onTheLine = () => ['active', 'approved', 'rejected'].includes(current.status);

const hint = (text, failed = false) => {
  $('hint').textContent = text;
  $('hint').classList.toggle('failed', failed);
};

// What the operator presses must arrive, or they must be told that it did not. Returns the server's answer, or null
// after saying what failed. tries: more than one only for what may arrive twice without harm.
const SEND_WAIT_MS = 30000; // the server may be making a voice clip before it answers
async function send(path, body, failed, tries = 3) {
  let why = '';
  for (let left = tries; left > 0; left--) {
    if (left < tries) await new Promise((next) => setTimeout(next, 700));
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout?.(SEND_WAIT_MS),
      });
      const answer = await response.json().catch(() => ({}));
      if (response.ok) return answer;
      why = answer.error ?? '';
      if (response.status < 500 && ![404, 429].includes(response.status)) break; // asking again cannot help
    } catch {
      why = '';
    }
  }
  if (failed) hint(`${failed} ${why || 'No answer from the server.'}`, true);
  return null;
}

let retellCall = null;
let retellFor; // the id of the call it was started for

// Also behind "Turn on microphone": a reloaded page has lost its microphone, but the call goes on.
async function accept() {
  const { id } = current;
  const { voice, retell } = await getConfig().catch(() => ({})); // never leave a call unanswered
  // Retell carries one call at a time. While another operator is using it, this one gets the built-in voice.
  if (voice === 'retell' && retell && window.startRetellCall) {
    if (retellCall && retellCall.status !== 'ended') return;
    const line = await send('/retell', { id }, 'NOT ACCEPTED. Press Accept again.');
    if (!line || current.id !== id) return;
    if (!line.busy) return acceptWithRetell(retell, id);
  }
  try {
    if (!microphone) {
      const opened = await openMicrophone();
      // The call ended while the browser asked for permission, or a second press got here first.
      if (current.id !== id || microphone) return release(opened);
      [microphone, micCall] = [opened, id];
      setMuted(false); // a new call always starts with a microphone that is on
      stopListening = listen();
      renderMicrophone();
    }
  } catch {
    hint('No microphone. You can still type your questions.'); // never leave a call unanswered
  }
  // id: never the caller who came to the desk meanwhile
  const answer = await send('/accept', { id }, 'NOT ACCEPTED. Press Accept again.');
  if (answer?.taken) hint(takenBy(answer.taken));
}

const takenBy = (name) => `${name} has taken that call.`;
const release = (stream) => stream.getTracks().forEach((track) => track.stop());

// The call is over: what is said in the room now is nobody's business, and must not start a turn.
function closeMicrophone() {
  stopListening();
  release(microphone);
  microphone = null;
  $('mic').classList.remove('on', 'rec', 'muted');
  $('meter').style.transform = 'scaleX(0)';
  $('micState').textContent = 'Microphone turns on when you accept';
}

function renderMicrophone() {
  $('micOn').hidden = !onTheLine() || !!microphone || !!retellCall;
  $('mute').hidden = !microphone && !retellCall;
}

// Retell hears the operator and speaks the AI's Urdu; picking up its call answers ours (server.js).
function acceptWithRetell(retell, id) {
  if (retellCall && retellCall.status !== 'ended') return;
  retellFor = id;
  hint('Connecting the call');
  $('mic').classList.add('on');
  $('micState').textContent = 'Retell call: just speak';
  retellCall = window.startRetellCall(retell, {
    onStatus: (status) => {
      hint(status === 'live' ? 'Call connected. Just speak.' : `Call ${status}`);
      if (status === 'live') applyAiVoice();
    },
    onEnd: () => {
      retellCall = null;
      $('micState').textContent = 'Call ended';
      renderMicrophone();
    },
    onError: (error) => hint(`Retell: ${error.message}. Switch Voice to uplift to use the built-in call.`),
  });
}

// Returns how to stop.
function listen() {
  // Talking over the AI pauses it. Words make it an interruption (sendSpoken); without any it was only a noise,
  // and the AI goes on where it was.
  const NO_WORDS_MS = 2500;
  let quietSince = 0;
  let words = null; // the operator's words so far: { overAi, said }, what the AI was saying when they began
  const goOn = setInterval(() => {
    if (speaker.held && performance.now() - quietSince > NO_WORDS_MS) speaker.release();
  }, 250);
  const onHearing = (hearing) => {
    if (hearing) speaker.hold();
    quietSince = performance.now();
    $('mic').classList.toggle('rec', hearing);
    if (!muted) $('micState').textContent = hearing ? 'Hearing you' : 'Listening, just speak';
  };
  $('mic').classList.add('on');
  onHearing(false);
  let stopped = false;
  let stopLive;
  let live = false; // Azure is hearing the words as they are spoken (listenLive), so no clip is sent
  const ears = listenHandsFree(microphone, {
    isMuted: () => muted,
    // Higher while the AI is speaking, so its own voice from the speaker doesn't start a turn.
    threshold: () => (0.11 - $('sensitivity').value * 0.01) * (speaker.sounding() ? 3 : 1),
    onLevel: (level) => {
      $('meter').style.transform = `scaleX(${Math.min(1, level * 10)})`;
    },
    onHearing,
    onTurn: (blob) => live || !onTheLine() || sendTurn(blob),
  });
  // While the AI is speaking, words count only if the operator's own voice was loud: not the AI heard back.
  const mine = () => onTheLine() && !muted && (!speaker.sounding() || ears.heardVoice());
  const began = () => {
    const justNow = performance.now() - speaker.endedAt < 1500; // Azure returns words about a second after they are spoken
    if (speaker.line) lastSaid = speaker.line.text;
    return { overAi: !!speaker.line || justNow, said: lastSaid };
  };
  let lastSaid = '';
  const ownVoice = (heard) => words?.overAi && isEcho(heard, words.said);
  listenLive(microphone, {
    onWords: (heard) => {
      words ??= began();
      if (!mine() || ownVoice(heard)) return;
      quietSince = performance.now();
      hint(`Hearing: ${heard}`);
    },
    onTurn: (heard) => {
      words ??= began();
      const echo = ownVoice(heard);
      words = null;
      if (echo) return hint("Heard the AI's own voice from the speaker, so nothing was sent.");
      if (!mine()) return;
      speaker.interrupted();
      sendSpoken(heard);
    },
    onStop: () => (live = false),
  }).then((stop) => {
    if (stopped) return stop && stop(); // the call ended while it was starting
    live = !!stop;
    stopLive = stop;
  });
  return () => {
    stopped = true;
    clearInterval(goOn);
    ears.stop();
    if (stopLive) stopLive();
  };
}

const NOT_CLEAR = 'Could not make that out, so nothing was sent to the caller. Say it again, or type it.';

async function sendSpoken(text) {
  const started = Date.now();
  hint(`Heard "${text}"`);
  const answer = await send('/ask', { text, spoken: true }, 'NOT SENT. Say it again.', 1);
  if (!answer) return;
  const { error, unclear } = answer;
  hint(error ?? (unclear ? NOT_CLEAR : `Heard "${text}" (${Date.now() - started} ms)`));
}

async function sendTurn(blob) {
  const started = Date.now();
  hint('Thinking');
  const answer = await fetch('/talk', { method: 'POST', headers: { 'content-type': blob.type }, body: blob })
    .then((response) => response.json())
    .catch(() => null);
  if (!answer) return hint('NOT SENT. Say it again. No answer from the server.', true);
  const { error, text = '', sound, unclear } = answer;
  if (sound === 'noise')
    return hint('Only noise, no voice. If this keeps happening, lower the microphone sensitivity in Settings.');
  if (!error && !unclear) speaker.interrupted();
  hint(error ?? (unclear ? NOT_CLEAR : `Heard "${text}" (${Date.now() - started} ms)`));
}

let sendingTyped = false;
async function sendTyped(event) {
  event.preventDefault();
  const text = $('question').value;
  if (!text.trim() || sendingTyped) return; // an empty Enter is not a question, and a second Enter is not a second one
  sendingTyped = true;
  const started = Date.now();
  try {
    const answer = await send('/ask', { text }, 'NOT SENT. Your words are still in the box.', 1);
    if (!answer) return;
    const { error, slot } = answer;
    hint(error ?? `Understood as ${slot} (${Date.now() - started} ms)`);
    if ($('question').value === text) $('question').value = ''; // what was typed meanwhile is kept
  } finally {
    sendingTyped = false;
  }
}

// --- Buttons ---------------------------------------------------------------

$('accept').onclick = $('micOn').onclick = accept;
$('typed').onsubmit = sendTyped;
// Muted means that nothing leaves this room: the microphone's own track is switched off, so the listening service
// hears silence too.
function setMuted(on) {
  muted = on;
  if (retellCall) muted ? retellCall.mute() : retellCall.unmute();
  microphone?.getAudioTracks().forEach((track) => (track.enabled = !muted));
  $('mic').classList.toggle('muted', muted);
  $('mic').querySelector('.icon').outerHTML = icon(muted ? 'micOff' : 'mic');
  $('micState').textContent = muted ? 'Muted: the AI cannot hear you' : 'Listening, just speak';
  $('mute').innerHTML = `${icon(muted ? 'mic' : 'micOff')}${muted ? 'Unmute' : 'Mute'}`;
  $('mute').setAttribute('aria-pressed', muted);
  if (muted) speaker.release();
  hint('');
}
$('mute').onclick = () => setMuted(!muted);
// M, as in every calling app, but not while typing.
addEventListener('keydown', ({ key, target, repeat, ctrlKey, metaKey, altKey }) => {
  if (key.toLowerCase() !== 'm' || repeat || ctrlKey || metaKey || altKey) return;
  if (!$('mute').hidden && !target.closest('input, textarea, select')) setMuted(!muted);
});
// Hang up: the AI stops mid-sentence, the Retell call ends and the phone shows the call has ended.
// Someone who waited is on the desk at once, so a double click must not hang up on them too.
const hangUp =
  (path) =>
  ({ detail: clicks }) => {
    if (clicks > 1) return;
    speaker.stop();
    retellCall?.end();
    send(path, { id: current.id }, 'THE CALL IS STILL OPEN. Press again.');
  };
$('newCall').onclick = $('endCall').onclick = hangUp('/reset');
$('resolve').onclick = hangUp('/resolve'); // help has arrived: the city view counts it as resolved
// The crew's own phones open this link without signing in. It shows this one call, also after it closes.
$('copyCrew').onclick = async () => {
  const link = new URL(current.crewLink, location.origin).href;
  const copied = await navigator.clipboard.writeText(link).then(
    () => true,
    () => false,
  );
  hint(copied ? 'Crew link copied. Send it to the crew.' : `Crew link: ${link}`);
};
$('approve').onclick = () =>
  send('/decision', { approve: true, id: current.id }, 'HELP IS NOT APPROVED YET. Press Approve again.');
$('reject').onclick = async () => {
  speaker.stop();
  const done = await send(
    '/decision',
    { approve: false, id: current.id },
    'NOT REJECTED: the call is still open. Press again.',
  );
  if (done) hint('Call rejected and ended');
};
$('mode').onchange = () => send('/mode', { mode: $('mode').value }, 'Mode not changed.');
$('voice').onchange = () => send('/voice', { provider: $('voice').value }, 'Voice not changed.');

// --- The call, as the server sees it ---------------------------------------

const map = makeMap('map', { zoomControl: true });

// "people_count: 2" becomes "People: 2"
const readable = (text) =>
  text
    .replace(/^(\w+):/, (_, slot) => `${FACTS[slot]?.label ?? slot[0].toUpperCase() + slot.slice(1)}:`)
    .replace(/^location/, 'Location');

// "Trapped – Yes": the tap a spoken sentence came from.
function tapLabel(slot, facts) {
  if (slot === 'location') return 'Location';
  if (slot === 'emergency_type') return `Emergency – ${KINDS[facts[slot]] ?? facts[slot]}`;
  const { label, words } = FACTS[slot] ?? { label: slot, words: {} };
  return `${label} – ${words[facts[slot]] ?? facts[slot]}`;
}

function logLine({ who, text, from = [], unsaid }, facts) {
  // What the safety check stopped: the operator sees it was never said, and why.
  if (who === 'gate')
    return `<li class="gate">${icon('shield')}<span><b>Stopped by the safety check.</b> The AI wanted to say <q lang="ur">${escapeHtml(text)}</q> The caller never tapped that, so it was not spoken.</span></li>`;
  const direction = who === 'ai' ? 'lang="ur"' : 'dir="auto"';
  const taps = from.length
    ? `<span class="from" dir="ltr">${icon('tap')}From taps: ${from.map((slot) => escapeHtml(tapLabel(slot, facts))).join(' · ')}</span>`
    : '';
  // Which tap this is, so that it goes once its sentence is there (renderLog).
  const [, slot, question] = (who === 'user' && text.match(/^(?:(\w+): |answer to "(.+)": )/)) || [];
  const tap = slot ? ` data-slot="${slot}"` : question ? ` data-question="${escapeHtml(question)}"` : '';
  return `<li class="${who}${unsaid ? ' unsaid' : ''}"${tap}>${icon(LOG_ICON[who])}<span ${direction}>${escapeHtml(who === 'user' ? readable(text) : text)}</span>${taps}</li>`;
}

// Under an answer that was changed after the operator heard it: what it was. key: a slot, or an answer's number.
const wordFor = (key, value) =>
  value == null ? "They don't know" : ((key === 'emergency_type' ? KINDS : FACTS[key]?.words)?.[value] ?? value);
const wasBefore = (call, key) =>
  call.changed?.[key]
    ? `<small class="was">Changed. Was: <s>${escapeHtml(wordFor(key, call.changed[key].was))}</s></small>`
    : '';

// Something changed after help was approved: it stays on top until the operator has pressed the button.
function renderLate(call) {
  const late = Object.entries(call.changed ?? {}).filter(([, { late, noted }]) => late && !noted);
  $('late').hidden = !late.length;
  put(
    $('late'),
    late
      .map(([key, { was }]) => {
        const name = key === 'emergency_type' ? 'Emergency' : (FACTS[key]?.label ?? call.answers[key].question);
        const now = call.facts[key] ?? call.answers[key]?.answer;
        return (
          `<li>${icon('warning')}<span><b>Changed after you approved help. Tell the crew.</b>` +
          `<span dir="auto">${escapeHtml(name)}: <strong>${escapeHtml(wordFor(key, now))}</strong>, not <s>${escapeHtml(wordFor(key, was))}</s></span></span>` +
          `<button data-key="${key}">Crew told</button></li>`
        );
      })
      .join(''),
  );
}
$('late').onclick = ({ target }) => {
  const { key } = target.closest('button')?.dataset ?? {};
  if (key) send('/noted', { key, id: current.id }, 'Not saved. Press again.');
};

function factCell(call, slot) {
  const { label, words, urgent } = FACTS[slot];
  const value = call.facts[slot];
  let style = value !== undefined && value === urgent ? 'urgent' : '';
  let text = words[value] ?? value;
  if (value === undefined) text = wordFor(slot, null);
  if (call.asks.includes(slot) || call.pending === slot) [style, text] = ['asking', 'Asking'];
  return `<div class="${style}"><dt>${label}</dt><dd>${escapeHtml(text)}</dd>${wasBefore(call, slot)}</div>`;
}

function locationCell({ location }) {
  if (!location) return '<div class="place none"><span><dt>Location</dt><dd>Not known</dd></span></div>';
  const { lat, lng, accuracy, confirmed } = location;
  const within = accuracy ? `, within ${Math.round(accuracy)} m` : '';
  const tag = confirmed
    ? '<span class="tag">Confirmed by the user</span>'
    : `<span class="tag unsure">GPS only${within}</span>`;
  const link = `<a target="_blank" rel="noopener" href="https://maps.google.com/?q=${lat},${lng}">${lat.toFixed(5)}, ${lng.toFixed(5)}</a>`;
  return `<div class="place"><span><dt>Location</dt><dd>${link}</dd></span>${tag}</div>`;
}

function renderIncident(call) {
  const kind = call.facts.emergency_type;
  const fell = call.fall?.auto && !call.fall.tapped; // the call runs as medical, but nobody tapped that
  if (kind) $('incident').dataset.kind = kind;
  else delete $('incident').dataset.kind;
  put($('kindIcon'), fell ? icon('phone') : kind ? drawing(kind) : icon('shield'), { y: 6 });
  put($('kind'), (KINDS[fell ? 'fall' : kind] ?? 'No incident') + wasBefore(call, 'emergency_type'), {
    y: 6,
    delay: 60,
  });
  $('doNotCall').hidden = !call.silent;
  $('firstDanger').hidden = !call.wasDanger || kind === 'violence';
  // What is known or being asked gets a cell. The rest is one quiet line, so the facts stand out.
  const showing = (slot) =>
    call.facts[slot] !== undefined || !!call.changed?.[slot] || call.asks.includes(slot) || call.pending === slot;
  // only: a question for one kind of emergency, as ONLY_IN in agent/facts.js.
  const slots = Object.keys(FACTS).filter((slot) => !FACTS[slot].only || FACTS[slot].only === kind);
  const cells = slots.filter(showing).map((slot) => factCell(call, slot));
  // What they answered on a screen of words: the question as they saw it, and the button they pressed.
  (call.answers ?? []).forEach(({ question, answer }, i) =>
    cells.push(
      `<div class="answered"><dt dir="auto">${escapeHtml(question)}</dt><dd dir="auto">${escapeHtml(answer)}</dd>${wasBefore(call, i)}</div>`,
    ),
  );
  if (call.status !== 'idle') cells.push(locationCell(call));
  putFacts($('card'), cells.join(''));
  // Only what matters for this emergency: a fire call is not asked about bleeding.
  const matters = call.matters ?? slots;
  const unknown = slots.filter((slot) => !showing(slot) && matters.includes(slot)).map((slot) => FACTS[slot].label);
  $('unknown').textContent = call.status !== 'idle' && unknown.length ? `Not known yet: ${unknown.join(', ')}` : '';
}

// The AI's boxes on the photo: a hint where to look.
const MARK_NAMES = { person: 'Person', blood: 'Blood', fire: 'Fire', smoke: 'Smoke', vehicle: 'Vehicle' };
const percent = (n) => `${n * 100}%`;
function markBox({ kind, x, y, w, h }) {
  const box = document.createElement('span');
  box.className = 'mark';
  box.dataset.kind = kind;
  box.innerHTML = `<b>${MARK_NAMES[kind]}</b>`;
  Object.assign(box.style, { left: percent(x), top: percent(y), width: percent(w), height: percent(h) });
  return box;
}

// What the caller is looking at. An instruction shows whether they have read it.
function renderTheirScreen({ status, screen, message, changing, stillThere }) {
  $('theySee').hidden = status === 'idle';
  // "Are you with us?" covers everything else on their phone (stayOn in agent/call.js), an instruction too.
  if (stillThere) {
    put($('theirScreen'), drawPicture(stillThere.picture) + escapeHtml(screen), { y: 4 });
    $('messageRead').textContent = 'Asking if they are still there';
    return $('theySee').classList.add('unread');
  }
  const unread = !!message && !message.read;
  const pictures = unread && message.icons?.length ? message.icons.map(drawPicture).join('') : '';
  put($('theirScreen'), pictures + escapeHtml(unread ? message.lines.join(' / ') : screen), { y: 4 });
  const waiting = message?.answers ? 'Waiting for their answer' : 'Not seen yet';
  const unanswered = message?.expired ? 'no answer in time' : "they don't know";
  // The strip shows their screen now, which has moved on: this is about the message before it.
  const done = message?.answers
    ? `Last question: ${message.answer == null ? unanswered : 'answered'}`
    : 'Last message: seen';
  $('messageRead').textContent = changing ? 'Changing an earlier answer' : unread ? waiting : message ? done : '';
  $('theySee').classList.toggle('unread', unread || !!changing);
}

// What the AI would ask next. The operator leads: a question reaches the phone only when it is pressed.
function renderSuggestions({ suggestions = [] }) {
  const button = ({ slot = '', question }) =>
    `<button data-slot="${slot}" lang="ur" dir="rtl">${escapeHtml(question)}</button>`;
  $('suggest').hidden = !suggestions.length;
  put($('suggest'), suggestions.length ? `<span>You could ask</span>${suggestions.map(button).join('')}` : '', {
    y: 3,
  });
}
$('suggest').onclick = async ({ target, detail: clicks }) => {
  const button = target.closest('button');
  if (!button || clicks > 1) return; // a double click must not ask the one that moves into its place too
  const asked = { id: current.id, slot: button.dataset.slot || undefined, question: button.textContent };
  if (await send('/suggestion', asked, 'Not asked.', 1)) hint('');
};

// Callers behind this one, the most urgent first: that one rings when this call ends.
function renderWaiting({ waiting }) {
  const kinds = waiting.map(({ type }) => KINDS[type]).join(', ');
  const critical = waiting.filter(({ level }) => level === 'critical').length;
  const count = `${waiting.length} waiting${critical ? `, ${critical} critical` : ''}`;
  put($('waiting'), waiting.length ? `${count}: ${kinds}` : '', { y: 3 });
}

// The other operators on duty, and whether they are free.
function renderTeam({ team = [] }) {
  const one = ({ name, type }) =>
    `<li class="${type ? 'busy' : 'free'}">${escapeHtml(name)}<small>${type ? KINDS[type] : 'Free'}</small></li>`;
  $('team').hidden = !team.length;
  put($('team'), team.map(one).join(''));
}

// Everyone who is calling, the most urgent first, with where they are and why they are urgent: the operator chooses whom to take. Only until a call is
// picked up (canPick, checked by the server too), so nobody is left in the middle of a call.
const waitedFor = (ms) => (ms < 60000 ? 'just now' : `${Math.floor(ms / 60000)} min`);
const whereIs = ({ place, location }) =>
  place ?? (location ? `${location.lat.toFixed(3)}, ${location.lng.toFixed(3)}` : 'No location yet');
const LEVELS = { critical: 'Critical', urgent: 'Urgent', less: 'Less urgent' }; // agent/urgency.js decides
async function pick(id) {
  const answer = await send('/pick', { id }, 'Not chosen. Press again.');
  if (answer?.taken) hint(takenBy(answer.taken));
}
const otherPins = L.layerGroup();
function renderIncoming({ id, incoming = [], canPick }) {
  const rows = canPick || incoming.length > 1 ? incoming : []; // one call that is already picked up needs no list
  put(
    $('incoming'),
    rows
      .map(
        (call) =>
          `<li><button data-id="${call.id}"${call.id === id ? ' aria-current="true"' : ''}${canPick ? '' : ' disabled'}>` +
          `<i class="level ${call.level}">${LEVELS[call.level]}</i>` +
          (call.dropped ? '<em>Operator disconnected</em>' : '') +
          `<b>${KINDS[call.type]}</b><span>${escapeHtml(whereIs(call))}</span>` +
          call.why.map((fact) => `<em>${escapeHtml(fact)}</em>`).join('') +
          `<small>${call.id === id ? 'On your desk' : `Waiting ${waitedFor(call.waited)}`}</small></button></li>`,
      )
      .join('') + (rows.length && !canPick ? '<li class="note">End this call to take another.</li>' : ''),
  );
  $('incoming').hidden = !rows.length;
  // The others are dots on the map; the call on the desk has the pin.
  otherPins.clearLayers().addTo(map.map);
  for (const call of incoming) {
    if (call.id === id || !call.location) continue;
    L.circleMarker(call.location, { radius: 9, weight: 3, color: '#fff', fillColor: '#ff785f', fillOpacity: 1 })
      .bindTooltip(escapeHtml(`${KINDS[call.type]} · ${whereIs(call)}`))
      .on('click', () => canPick && pick(call.id))
      .addTo(otherPins);
  }
}
$('incoming').onclick = ({ target }) => {
  const row = target.closest('button[data-id]');
  if (row) pick(row.dataset.id);
};

// What the camera seems to see in the marked area (photo.sees in agent/call.js).
const SEEMS = {
  person: 'a person on the ground',
  blood: 'blood',
  fire: 'fire or smoke',
  smoke: 'fire or smoke',
  vehicle: 'a crashed vehicle',
};
// Keep the full image unobstructed. Only the ring and flag remain after the guide plants them.
// Drawn again when its place arrives: the AI may mark a photo seconds after it came.
let shownPhoto;
function renderPhoto({ photo }) {
  const drawn = photo && `${photo.id} ${photo.x}`;
  if (drawn === shownPhoto) return;
  shownPhoto = drawn;
  $('photo').hidden = !photo;
  $('where').classList.toggle('withPhoto', !!photo);
  map.map.invalidateSize();
  const large = $('bigPhoto');
  if (!photo) {
    large.close();
    large.replaceChildren();
    return;
  }
  const image = $('photo').querySelector('img');
  const frame = image.parentElement;
  frame.hidden = true;
  if (large.open) large.replaceChildren();
  const caption = $('photo').querySelector('.caption');
  caption.textContent = 'Loading photo…';
  image.onerror = () => {
    caption.textContent = 'Photo unavailable';
    large.close();
  };
  image.onload = () => {
    if (shownPhoto !== drawn) return;
    const aspect = image.naturalWidth / image.naturalHeight;
    frame.style.setProperty('--aspect', aspect);
    const flagged = photo.x !== undefined; // the caller need not show a place
    const region = !flagged ? null : (photo.region ?? focusRegion(photo, null, aspect, photo.x < 0.5 ? 1 : -1, false));
    const highlight = flagged ? photoHighlight() : '';
    if (flagged) {
      placeHighlight(highlight, region, photo);
      highlight.classList.add('planted');
    }
    if (flagged && photo.match) {
      const match = document.createElement('b');
      match.className = region.y < 0.08 ? 'match inside' : 'match';
      match.textContent = `${photo.match}%`;
      highlight.append(match);
    }
    // One place to look at: the other boxes show only when nothing is marked.
    frame.querySelector('.marks').replaceChildren(...(photo.region ? [] : photo.marks.map(markBox)), highlight);
    const label = !flagged
      ? 'No place marked'
      : !photo.region
        ? 'Photo marker'
        : region.manual
          ? 'Caller marked this area'
          : 'Suggested area';
    $('photo').setAttribute('aria-label', `Enlarge photo. ${label}${flagged ? ' in mint' : ''}.`);
    const guessed = region && !region.manual && !photo.sees && "Camera's guess. Not confirmed.";
    const seems =
      photo.sees && `Looks like ${SEEMS[photo.sees]}${photo.match ? `, ${photo.match}% match` : ''}. Not confirmed.`;
    caption.innerHTML = `<strong>${label}</strong>${seems || guessed || (photo.marks.length && !photo.region ? 'AI boxes unverified' : 'Tap to enlarge')}`;
    image.alt = `Photo from the caller. ${label}${flagged ? ' in mint' : ''}.`;
    frame.hidden = false;
    if (large.open) large.replaceChildren(frame.cloneNode(true));
    map.map.invalidateSize();
  };
  image.src = `/photo/${photo.id}.jpg`;
}
$('photo').onclick = () => {
  const frame = $('photo').querySelector('.frame');
  if (frame.hidden) return;
  $('bigPhoto').replaceChildren(frame.cloneNode(true));
  $('bigPhoto').showModal();
};
$('bigPhoto').onclick = () => $('bigPhoto').close();

// The note comes first: it changes the map's height, and the map must measure itself after that.
function renderMap(call) {
  const approved = call.status === 'approved';
  const missing = call.status !== 'idle' && !call.location;
  const warning = approved ? 'Approved, but there is no location to send help to yet.' : 'No location yet.';
  $('mapNote').className = missing ? 'warn' : '';
  if (call.help) $('mapNote').textContent = 'Demo: the ambulance is simulated. The route follows real roads.';
  else $('mapNote').innerHTML = missing ? icon('warning') + warning : '';
  map.show(call.location, { follow: !call.help });
  map.drive(call.help);
}

// Several sentences may be waiting for the voice: the one being said now stands out.
let spoken = null;
function markSpoken() {
  const lines = [...$('log').querySelectorAll('.ai')];
  const now = spoken && lines.findLast((line) => line.querySelector('[lang="ur"]').textContent === spoken);
  for (const line of lines) line.classList.toggle('spoken', line === now);
}

// Only new lines are added, so they can slide in while the rest stays still.
let shownCall;
function renderLog({ id, log, facts }) {
  if (id !== shownCall || log.length < $('log').childElementCount) $('log').replaceChildren();
  shownCall = id;
  const from = $('log').childElementCount;
  [...$('log').children].forEach((line, i) => {
    line.classList.toggle('unsaid', !!log[i].unsaid);
    // The only line whose words change: the photo's, once the AI has marked its place.
    if (line.dataset.slot === 'photo') line.querySelector('span').textContent = readable(log[i].text);
  });
  if (log.length === from) return;
  $('log').insertAdjacentHTML(
    'beforeend',
    log
      .slice(from)
      .map((line) => logLine(line, facts))
      .join(''),
  );
  // A tap and the sentence made from it say the same thing. When someone taps fast, showing both buries the rest, so
  // the tap goes once its sentence is there: "From taps" under the sentence still names it.
  log.forEach(({ who, text, from: slots = [] }, i) => {
    if (i < from || who !== 'ai') return;
    const before = [...$('log').children].slice(0, i).filter((line) => line.matches('.user:not(.told)'));
    const told = [
      ...slots.map((slot) => before.findLast((line) => line.dataset.slot === slot)),
      ...before.filter((line) => line.dataset.question && text.includes(line.dataset.question)),
    ];
    told.forEach((line) => line?.classList.add('told'));
  });
  markSpoken();
  // A reconnect can bring an entire transcript. Only ease in the last few new lines.
  [...$('log').children].slice(Math.max(from, log.length - 3)).forEach((line, i) => {
    if (!line.matches('.gate')) glide(line, { y: 7, delay: i * 35 });
  });
  $('log').scrollTo({ top: $('log').scrollHeight, behavior: from && !calm.matches ? 'smooth' : 'auto' });
}

function render(call) {
  if (current.id && call.id !== current.id) speaker.stop(); // the last call's voice must not talk into this one
  // The server started again and knows nothing of the call that was here.
  if (current.id && call.server !== current.server)
    hint('CALL LOST: the server started again. The caller is told to call once more.', true);
  // While this page was away, or a moment before Accept, another operator took the call that was here.
  if (current.id && call.id !== current.id && call.moved?.id === current.id) hint(takenBy(call.moved.by), true);
  if (retellCall && call.id !== retellFor) retellCall.end();
  // The call went back in the line while this page was away. Accept takes it again.
  const givenBack = onTheLine() && call.id === current.id && ['ringing', 'preparing'].includes(call.status);
  if (givenBack) {
    speaker.stop();
    retellCall?.end();
    hint('You were disconnected and the call went back in the line. Press Accept to take it again.', true);
  }
  current = call;
  if (microphone && (call.id !== micCall || givenBack)) closeMicrophone();
  renderMicrophone();
  $('status').textContent = STATUS[call.status];
  $('status').dataset.status = call.status;
  $('ring').style.display = ['ringing', 'preparing'].includes(call.status) ? 'flex' : 'none'; // may pick up while the caller still answers
  renderWaiting(call);
  renderTeam(call);
  renderIncoming(call);
  renderTheirScreen(call);
  renderSuggestions(call);
  renderLog(call);
  // The operator picks up and hears what happened before deciding. The server checks this too (canDecide).
  $('approve').disabled = $('reject').disabled = ['idle', 'preparing', 'ringing'].includes(call.status);
  $('endCall').hidden = call.status === 'idle';
  $('resolve').hidden = call.status !== 'approved';
  $('crewCard').hidden = call.status === 'idle';
  $('copyCrew').hidden = !call.crewLink;
  if (call.crewLink) $('crewCard').href = call.crewLink; // the same link the crew gets
  $('crewCard').classList.toggle('ready', call.status === 'approved'); // the moment to send it
  $('approve').lastChild.textContent = call.status === 'approved' ? 'Help approved' : 'Approve help';
  renderLate(call);
  renderIncident(call);
  renderPhoto(call);
  renderMap(call);
}

async function fillChoices() {
  const { modes, mode, voices, voice } = await getConfig();
  $('mode').replaceChildren(...modes.map((name) => new Option(name, name, false, name === mode)));
  $('voice').replaceChildren(...voices.map((name) => new Option(name, name, false, name === voice)));
}

const fillWhenReady = () => fillChoices().catch(() => setTimeout(fillWhenReady, 3000));
fillWhenReady();
// A quiet desk: the AI's words still appear in the log, only the sound is skipped.
// ponytail: transport.audioEl is the Retell SDK's own <audio>, not public API; recheck if the SDK updates.
const applyAiVoice = () => {
  if (!$('aiVoice').checked) speaker.stop();
  const retellAudio = retellCall?.transport?.audioEl;
  if (retellAudio) retellAudio.muted = !$('aiVoice').checked;
};
$('aiVoice').onchange = applyAiVoice;
const valueNow = (key) => current.facts?.[key] ?? current.answers?.[key]?.answer ?? null;
speaker.stillTrue = ({ facts = {} }) => Object.entries(facts).every(([key, value]) => valueNow(key) === value);
speaker.onOutdated = ({ id }) => send('/outdated', { id });
speaker.onLine = (line) => {
  spoken = line?.text ?? null;
  markSpoken();
  if (line) told(line);
};
// The operator hears this line now, or reads it with the voice switched off: if an answer in it changes, they are told.
const told = ({ id, urgent, facts = {} }) => (urgent || Object.keys(facts).length) && send('/told', { id });
// After a lost connection the server sends urgent lines again that were never begun. One still waiting here is not said twice.
const received = new Set();
function sayLine(line) {
  if (received.has(line.id)) return;
  received.add(line.id);
  if ($('aiVoice').checked) speaker.say(line);
  else told(line);
}
// The desk checks in, so a laptop that froze or lost its signal is noticed and its caller gets another operator.
setInterval(() => fetch('/beat', { method: 'POST', body: '{}' }).catch(() => {}), 5000);
const listenToServer = () => connect({ state: render, say: sayLine });
let updates = listenToServer();
// A page that is left can stay frozen in the browser with its connection open, so the server would think that the
// operator is still here. Leaving hangs up; the Back button brings the page and its updates back.
addEventListener('pagehide', () => updates.close());
addEventListener('pageshow', ({ persisted }) => {
  if (persisted) updates = listenToServer();
});
