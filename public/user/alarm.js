// The phone listens for a smoke alarm, for someone who is deaf and cannot hear it beeping.
// ponytail: a pattern check on the loudest note, not a trained sound classifier. It knows the common 3 kHz smoke
// and CO alarms, and any other 3 kHz beeper (an alarm clock, an oven timer) sounds the same to it. Move to a
// classifier (MediaPipe audio / YAMNet) if other alarms matter, such as the 520 Hz ones made for bedrooms.

const ALARM_FRAME_MS = 25; // how often it listens: a CO alarm's beeps and gaps are 0.1 s each, 50 ms would blur them
const ALARM_WINDOW_MS = 6000; // a smoke alarm repeats every 4 s, so 6 s holds one round and the start of the next

// A home alarm is one piezo note near 3100 Hz. These are the numbers to tune against a real phone and a real alarm.
const TONE_LOW_HZ = 2500;
const TONE_HIGH_HZ = 4200;
const ROOM_LOW_HZ = 300; // the note is compared with everything else a room holds: speech, a television, traffic
const ROOM_HIGH_HZ = 8000;
const TONE_SKIRT_HZ = 150; // the analyser smears one pure note over this much to each side
const TONE_MIN_DB = -80; // fainter than this is the microphone's own hiss. An alarm in the next room is near -65
const TONE_ABOVE_REST_DB = 20; // noise never has one slice this far above its average. An alarm is all one slice
const TONE_SHARP_DB = 15; // how far the sound must fall just beside the note: a hump of noise does not fall

const BEEP_MIN_MS = 75; // a CO alarm's 0.1 s beep, less the frame at each edge
const BEEP_MAX_MS = 1200; // longer is a kettle or a microphone squeal, not a beep
const BEEP_DROP_DB = 6; // in an echoing room the note never quite stops, so a gap is where it falls to half
const BEEPS_NEEDED = 4; // one T3 round is three beeps, so four means it came round again. CO alarms beep in fours
const SAME_PITCH_HZ = 150;

// db: what analyser.getFloatFrequencyData fills, one loudness in decibels for each slice of pitch.
function toneOf(db, sampleRate) {
  const hzPerBin = sampleRate / (2 * db.length);
  const bin = (hz) => Math.min(Math.round(hz / hzPerBin), db.length - 1);
  // The loudest note in the room. A voice's is always low down, so a voice is never taken for an alarm.
  let peak = bin(ROOM_LOW_HZ);
  for (let i = peak; i <= bin(ROOM_HIGH_HZ); i += 1) if (db[i] > db[peak]) peak = i;

  const skirt = bin(TONE_SKIRT_HZ);
  let rest = 0;
  let bins = 0;
  let beside = -Infinity; // the loudest thing just outside the note
  for (let i = bin(ROOM_LOW_HZ); i <= bin(ROOM_HIGH_HZ); i += 1) {
    const away = Math.abs(i - peak);
    if (away < skirt) continue;
    rest += db[i];
    bins += 1;
    if (away < 2 * skirt) beside = Math.max(beside, db[i]);
  }
  const hz = peak * hzPerBin;
  const pitched = hz >= TONE_LOW_HZ && hz <= TONE_HIGH_HZ;
  const loud = db[peak] >= TONE_MIN_DB;
  const alone = db[peak] - rest / bins >= TONE_ABOVE_REST_DB;
  const sharp = db[peak] - beside >= TONE_SHARP_DB;
  return { tone: pitched && loud && alone && sharp, hz, db: db[peak] };
}

// frames: what toneOf returned, one every ALARM_FRAME_MS, oldest first.
function alarmBeeps(frames) {
  const recent = frames.slice(-ALARM_WINDOW_MS / ALARM_FRAME_MS);
  const loudest = Math.max(...recent.map((frame) => (frame.tone ? (frame.db ?? 0) : -Infinity)));
  const sounding = recent.map((frame) => frame.tone && (frame.db ?? 0) >= loudest - BEEP_DROP_DB);

  const pitches = []; // of each good beep, in the order they came
  let beep = [];
  const endBeep = () => {
    const ms = beep.length * ALARM_FRAME_MS;
    const steady = Math.max(...beep) - Math.min(...beep) <= SAME_PITCH_HZ; // a siren or a whistle slides
    if (ms >= BEEP_MIN_MS && ms <= BEEP_MAX_MS && steady) pitches.push(beep[0]);
    beep = [];
  };
  sounding.forEach((on, i) => {
    if (on) beep.push(recent[i].hz);
    // One quiet frame is a frame the microphone dropped. Two in a row are the gap that ends a beep.
    else if (!sounding[i - 1] || !sounding[i + 1]) endBeep();
  });
  endBeep();

  // Four beeps in a row at one pitch. A two-note beeper never has them in a row.
  return pitches.some((_, i) => {
    const run = pitches.slice(i, i + BEEPS_NEEDED);
    return run.length === BEEPS_NEEDED && Math.max(...run) - Math.min(...run) <= SAME_PITCH_HZ;
  });
}

// Calls onAlarm once. The returned function stops listening.
function hearAlarm(stream, onAlarm) {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0; // any smoothing carries a beep on into the gap after it
  context.createMediaStreamSource(stream).connect(analyser); // and no further: the room is not played back
  context.resume(); // a phone keeps it paused until the user has touched the page

  const db = new Float32Array(analyser.frequencyBinCount);
  const frames = [];
  const timer = setInterval(() => {
    analyser.getFloatFrequencyData(db);
    frames.push(toneOf(db, context.sampleRate));
    if (frames.length > ALARM_WINDOW_MS / ALARM_FRAME_MS) frames.shift();
    if (!alarmBeeps(frames)) return;
    clearInterval(timer);
    onAlarm();
  }, ALARM_FRAME_MS);

  return () => {
    clearInterval(timer);
    if (context.state !== 'closed') context.close();
  };
}

// Never fails: with no microphone, no permission or an old browser, the app goes on without this.
async function listenForAlarm(onAlarm) {
  let stream;
  try {
    // The phone's own clean-up is off: noise suppression treats a steady note as noise and removes it.
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    stream = await navigator.mediaDevices.getUserMedia({ audio });
    const stopHearing = hearAlarm(stream, onAlarm);
    return () => {
      stopHearing();
      stream.getTracks().forEach((track) => track.stop());
    };
  } catch {
    stream?.getTracks().forEach((track) => track.stop());
    return () => {};
  }
}
