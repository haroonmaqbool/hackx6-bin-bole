// --- Voice out: a queue of clips; an urgent line cuts off whatever is playing.
let queue = [],
  playing = null;
function play() {
  if (playing || !queue.length) return;
  const { text, audio } = queue.shift();
  if (audio) {
    playing = new Audio(audio);
    playing.onended = playing.onerror = () => {
      playing = null;
      play();
    };
    playing.play().catch(() => {
      playing = null;
      play();
    });
  } else {
    // no voice configured: try the browser's own Urdu voice, if it has one
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ur-PK';
    playing = { pause: () => speechSynthesis.cancel() };
    u.onend = u.onerror = () => {
      playing = null;
      play();
    };
    speechSynthesis.speak(u);
  }
}
function stopVoice() {
  queue = [];
  playing?.pause();
  playing = null;
}

// --- Voice in: hands-free. The mic stays on; when the operator stops talking, the turn is sent.
let stream,
  muted = false,
  busy = false;
const SILENCE_MS = 900; // a pause this long ends the operator's turn
async function accept() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    alert('Microphone unavailable. Choose Text only.');
    return;
  }
  if (callState !== 'ringing') {
    release();
    return;
  }
  post('/accept');
  listen();
}
function listen() {
  const ctx = (audioContext = new AudioContext());
  const meter = ctx.createAnalyser();
  meter.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(meter);
  const buf = new Float32Array(meter.fftSize);
  let rec = null,
    lastLoud = 0,
    startedAt = 0;
  $('micState').textContent = 'Listening… just speak';
  window.listener = setInterval(() => {
    meter.getFloatTimeDomainData(buf);
    const level = Math.sqrt(buf.reduce((a, x) => a + x * x, 0) / buf.length);
    $('meter').style.width = Math.min(100, level * 1000) + '%';
    if (muted && !rec) return;
    // Louder bar while the AI is speaking, so its own voice from the speaker doesn't trigger a turn.
    const loud = (0.11 - $('sens').value * 0.01) * (playing ? 3 : 1);
    const now = performance.now();
    if (!muted && level > loud) {
      lastLoud = now;
      if (!rec) {
        stopVoice(); // the operator talking over the AI stops it, like on a real call
        const chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.onstop = () =>
          !muted &&
          callState === 'active' &&
          lastLoud - startedAt > 300 &&
          send(new Blob(chunks, { type: chunks[0]?.type })); // skip clicks and coughs
        rec.start();
        startedAt = now;
        $('mic').classList.add('rec');
        $('micState').textContent = 'Hearing you…';
      }
    } else if (rec && now - lastLoud > SILENCE_MS) {
      const r = rec;
      rec = null;
      r.stop();
      $('mic').classList.remove('rec');
      $('micState').textContent = 'Listening… just speak';
    }
  }, 50);
}
async function send(blob) {
  const t = Date.now();
  $('hint').textContent = 'Processing…';
  const r = await fetch('/talk', { method: 'POST', headers: { 'content-type': blob.type }, body: blob }).then((r) =>
    r.json(),
  );
  $('hint').textContent = r.error ?? `Heard "${r.text ?? ''}" (${Date.now() - t} ms)`;
}
$('typed').onsubmit = async (e) => {
  e.preventDefault();
  if (!$('q').value.trim()) return;
  const r = await post('/ask', { text: $('q').value });
  if (!r) return;
  $('hint').textContent = r.error || (r.slot ? 'Asked · ' + (fieldNames[r.slot] || r.slot) : 'Question sent');
  $('q').value = '';
};

fetch('/config')
  .then((r) => r.json())
  .then((c) => {
    $('mode').innerHTML = c.modes.map((m) => `<option${m === c.mode ? ' selected' : ''}>${m}</option>`).join('');
    $('voice').innerHTML = c.voices.map((v) => `<option${v === c.voice ? ' selected' : ''}>${v}</option>`).join('');
  });

let callState = 'idle',
  audioContext;
function release() {
  clearInterval(window.listener);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  audioContext?.close();
  audioContext = null;
  stopVoice();
  $('micState').textContent = 'Microphone off';
  muted = false;
  $('mute').textContent = 'Mute';
  $('meter').style.width = '0';
  $('mic').classList.remove('rec');
}
$('mute').onclick = () => {
  muted = !muted;
  stream?.getAudioTracks().forEach((t) => (t.enabled = !muted));
  $('mute').textContent = muted ? 'Unmute' : 'Mute';
  $('micState').textContent = muted ? 'Microphone muted' : 'Listening…';
};
const map = dashboardMap('map', { zoomControl: true });
const drawFlags = flagsOnMap(map);
const es = new EventSource('/events');
es.onerror = () => {
  $('status').textContent = 'Reconnecting…';
  document.querySelectorAll('.actions button,#typed button,#ring button').forEach((b) => (b.disabled = true));
};
es.addEventListener('say', (e) => {
  const line = JSON.parse(e.data);
  if (!['active', 'approved'].includes(callState)) return;
  if (line.urgent) stopVoice();
  queue.push(line);
  play();
});
es.addEventListener('state', (e) => {
  const s = JSON.parse(e.data);
  callState = s.status;
  const idle = s.status === 'idle',
    active = s.status === 'active';
  if (!active) release();
  $('status').className = 'badge ' + s.status;
  $('status').textContent = statusLabel[s.status];
  $('ring').hidden = s.status !== 'ringing';
  $('reset').disabled = idle;
  $('mute').disabled = !stream;
  $('case').textContent = idle
    ? 'No active call'
    : names[s.facts.emergency_type][0] + ' · ' + s.id.slice(0, 6).toUpperCase();
  document.querySelectorAll('.actions button,#typed button,#q').forEach((b) => (b.disabled = !active));
  document.querySelectorAll('#ring button').forEach((b) => (b.disabled = false));
  if (idle) {
    $('hint').textContent = '';
    $('q').value = '';
    map.map.setView(LAHORE, 11);
  }
  $('empty').hidden = s.log.length > 0;
  $('log').replaceChildren();
  for (const l of s.log) {
    const li = document.createElement('li'),
      body = document.createElement('p'),
      by = document.createElement('b');
    by.textContent = { ai: 'Urdu assistant', operator: 'Operator', user: 'Caller', gate: 'Safety check' }[l.who];
    li.className = l.who;
    body.textContent = l.text;
    body.dir = 'auto';
    if (l.who === 'ai') body.lang = 'ur';
    li.append(by, body);
    $('log').append(li);
  }
  $('log').scrollTop = 1e9;
  $('card').replaceChildren();
  for (const [key, label] of Object.entries(fieldNames)) {
    const cell = document.createElement('div'),
      v = document.createElement('strong');
    const fact = s.facts[key];
    v.textContent =
      s.pending === key
        ? 'Asking…'
        : ({ me: 'Caller', other: 'Other person', yes: 'Yes', no: 'No' }[fact] ?? fact ?? '—');
    if (
      (['breathing', 'conscious'].includes(key) && fact === 'no') ||
      (['injured', 'trapped', 'bleeding'].includes(key) && fact === 'yes')
    )
      v.className = 'urgent';
    cell.textContent = label;
    cell.append(v);
    $('card').append(cell);
  }
  map.show(s.location, { follow: !s.help });
  map.drive(s.help);
  drawFlags(s.flags, s.location, s.help);
  $('mapNote').textContent = s.location
    ? (s.location.confirmed ? 'Confirmed · ' : 'GPS only · ') + coordinates(s.location)
    : 'Caller location unavailable';
  $('simulation').textContent = s.help
    ? 'Simulated ambulance · Demo only'
    : s.status === 'approved'
      ? 'Awaiting caller location'
      : '';
  flagList($('flags'), s.flags, (f) => map.map.setView(f, 18));
  $('locate').disabled = !s.location;
  $('locate').onclick = () => map.map.setView(s.location, 17);
});
