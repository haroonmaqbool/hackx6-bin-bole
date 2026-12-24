// Hearing a smoke alarm for someone who is deaf: real alarms are heard, and nothing else in a home is taken for one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

// The page's script is not a module, so it is run the way a browser runs it and its functions are picked up after.
const script = readFileSync(new URL('../public/user/alarm.js', import.meta.url), 'utf8');
const load = (browser = {}) =>
  vm.runInNewContext(`${script}; ({ toneOf, alarmBeeps, hearAlarm, listenForAlarm, ALARM_FRAME_MS })`, browser);
const { toneOf, alarmBeeps, ALARM_FRAME_MS: FRAME_MS } = load();

const RATE = 48000;
const ALARM_HZ = 3100;
const QUIET = { tone: false, hz: 0 };
const frames = (ms, frame) => Array(Math.round(ms / FRAME_MS)).fill(frame);
const beep = (ms, hz = ALARM_HZ) => frames(ms, { tone: true, hz });
const quiet = (ms) => frames(ms, QUIET);

// Three half-second beeps, then a second and a half of nothing: the pattern every home smoke alarm uses.
const t3 = () => [...beep(500), ...quiet(500), ...beep(500), ...quiet(500), ...beep(500), ...quiet(1500)];
// A CO alarm: four beeps of a tenth of a second, then five seconds of nothing.
const t4 = () => [
  ...Array(4)
    .fill([...beep(100), ...quiet(100)])
    .flat(),
  ...quiet(4900),
];

test('a smoke alarm is heard once it comes round a second time', () => {
  assert.equal(alarmBeeps([...quiet(1000), ...t3()]), false);
  assert.equal(alarmBeeps([...quiet(1000), ...t3(), ...beep(500)]), true);
});

test("a CO alarm's four short beeps are heard", () => {
  assert.equal(alarmBeeps([...quiet(1000), ...t4()]), true);
});

test('one long note is a kettle, not an alarm', () => {
  assert.equal(alarmBeeps(beep(6000)), false);
  assert.equal(alarmBeeps([...quiet(2000), ...beep(3000), ...quiet(1000)]), false);
});

test('four long notes in a row are not beeps', () => {
  assert.equal(
    alarmBeeps(
      Array(4)
        .fill([...beep(1400), ...quiet(100)])
        .flat(),
    ),
    false,
  );
});

test('three beeps and no more are not enough', () => {
  assert.equal(alarmBeeps([...t3(), ...quiet(2000)]), false);
});

test('a beeper with two notes is not an alarm', () => {
  const twoNotes = [...beep(200, 2700), ...quiet(200), ...beep(200, 3900), ...quiet(200)];
  assert.equal(alarmBeeps(Array(7).fill(twoNotes).flat()), false);
});

test('a note that slides, like a siren, is not a beep', () => {
  const slide = Array.from({ length: 8 }, (_, i) => ({ tone: true, hz: 2800 + 60 * i }));
  assert.equal(
    alarmBeeps(
      Array(6)
        .fill([...slide, ...quiet(300)])
        .flat(),
    ),
    false,
  );
});

test('scattered notes, as speech and music make, are not an alarm', () => {
  let seed = 1;
  const random = () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const noise = Array.from({ length: 6000 / FRAME_MS }, () => ({ tone: random() < 0.5, hz: 2500 + 1700 * random() }));
    assert.equal(alarmBeeps(noise), false);
  }
});

test('one frame the microphone dropped does not break a beep in two', () => {
  // Each half alone is too short to be a beep, so this is only an alarm if the halves are joined.
  const dropped = [...beep(50), ...frames(FRAME_MS, QUIET), ...beep(50), ...quiet(200)];
  assert.equal(alarmBeeps(Array(4).fill(dropped).flat()), true);
  // And a long note with dropped frames is still one long note, not a row of beeps.
  assert.equal(
    alarmBeeps(
      Array(20)
        .fill([...beep(250), ...frames(FRAME_MS, QUIET)])
        .flat(),
    ),
    false,
  );
});

test('only the last six seconds count', () => {
  assert.equal(alarmBeeps([...t3(), ...beep(500), ...quiet(6000)]), false);
});

test('beeps that fade to an echo between them are still beeps', () => {
  const loud = frames(500, { tone: true, hz: ALARM_HZ, db: -40 });
  const echo = frames(500, { tone: true, hz: ALARM_HZ, db: -55 });
  assert.equal(
    alarmBeeps(
      Array(4)
        .fill([...loud, ...echo])
        .flat(),
    ),
    true,
  );
});

// What an analyser reports: the loudness of each slice of pitch, here drawn by hand.
const spectrum = (floorDb, shape = () => 0) => {
  const hzPerBin = RATE / 2048;
  return Float32Array.from({ length: 1024 }, (_, i) => floorDb + shape(i * hzPerBin, hzPerBin));
};
const note = (hz, db) => (at, width) => (Math.abs(at - hz) < width / 2 ? db : 0);

test('one sharp note at 3100 Hz, far above the rest, is a tone', () => {
  const heard = toneOf(spectrum(-100, note(ALARM_HZ, 40)), RATE);
  assert.equal(heard.tone, true);
  assert.ok(Math.abs(heard.hz - ALARM_HZ) < 25);
});

test('an even hiss is not a tone', () => {
  assert.equal(toneOf(spectrum(-100), RATE).tone, false);
  assert.equal(toneOf(spectrum(-30), RATE).tone, false);
});

test('a low note, where voices are, is not a tone', () => {
  assert.equal(toneOf(spectrum(-100, note(1000, 40)), RATE).tone, false);
  const voiceOverAlarm = (at, width) => note(1000, 50)(at, width) + note(ALARM_HZ, 40)(at, width);
  assert.equal(toneOf(spectrum(-100, voiceOverAlarm), RATE).tone, false);
});

test('a wide hump of loudness, as in a hiss or a shout, is not a tone', () => {
  const hump = (at) => 40 * Math.exp(-(((at - ALARM_HZ) / 400) ** 2));
  assert.equal(toneOf(spectrum(-100, hump), RATE).tone, false);
});

test('a note only a little above a loud room is not a tone', () => {
  const loudRoom = (at, width) => (Math.abs(at - ALARM_HZ) < 600 ? note(ALARM_HZ, 40)(at, width) : 30);
  assert.equal(toneOf(spectrum(-100, loudRoom), RATE).tone, false);
});

test('a note too faint to be in the room is not a tone', () => {
  assert.equal(toneOf(spectrum(-130, note(ALARM_HZ, 40)), RATE).tone, false);
});

// Real sound from here on. The same sums an AnalyserNode does: the last 2048 samples, a Blackman window,
// and the size of each slice of pitch in decibels.
const SIZE = 2048;
const blackman = (n) => 0.42 - 0.5 * Math.cos((2 * Math.PI * n) / SIZE) + 0.08 * Math.cos((4 * Math.PI * n) / SIZE);
function analyse(samples, end) {
  const re = Float64Array.from({ length: SIZE }, (_, n) => samples[end - SIZE + n] * blackman(n));
  const im = new Float64Array(SIZE);
  for (let i = 1, j = 0; i < SIZE; i += 1) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let half = 1; half < SIZE; half *= 2) {
    for (let i = 0; i < SIZE; i += 2 * half) {
      for (let k = 0; k < half; k += 1) {
        const angle = (-Math.PI * k) / half;
        const [a, b] = [i + k, i + k + half];
        const [r, m] = [
          re[b] * Math.cos(angle) - im[b] * Math.sin(angle),
          re[b] * Math.sin(angle) + im[b] * Math.cos(angle),
        ];
        [re[b], im[b], re[a], im[a]] = [re[a] - r, im[a] - m, re[a] + r, im[a] + m];
      }
    }
  }
  return Float32Array.from({ length: SIZE / 2 }, (_, k) => 20 * Math.log10(Math.hypot(re[k], im[k]) / SIZE));
}

// A 3100 Hz beeper in a room with a hiss and an echo that takes half a second to die away.
function room(seconds, beeping) {
  const length = seconds * RATE;
  const beeper = Float64Array.from({ length }, (_, n) =>
    beeping(n / RATE) ? 0.02 * Math.sin((2 * Math.PI * ALARM_HZ * n) / RATE) : 0,
  );
  let seed = 7;
  const random = () => (seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32;
  const sound = Float64Array.from(beeper, (sample) => sample + 0.0001 * (random() - 0.5));
  for (let echo = 0; echo < 40; echo += 1) {
    const late = 0.005 + 0.5 * random();
    const size = 0.15 * 10 ** (-3 * (late / 0.5)) * (random() < 0.5 ? -1 : 1);
    for (let n = Math.round(late * RATE), from = 0; n < length; n += 1, from += 1) sound[n] += size * beeper[from];
  }
  return sound;
}

// Listens as the phone does, and says how many seconds in the alarm was heard, if it was.
function heardAt(sound) {
  const heard = [];
  for (let end = SIZE; end <= sound.length; end += (FRAME_MS / 1000) * RATE) {
    heard.push(toneOf(analyse(sound, end), RATE));
    if (alarmBeeps(heard)) return end / RATE;
  }
  return null;
}

test('the sound of a smoke alarm in an echoing room is heard on its fourth beep', () => {
  const at = heardAt(room(6, (t) => t % 4 < 3 && t % 1 < 0.5));
  assert.ok(at > 4 && at < 4.6, `heard at ${at}`);
});

test("the sound of a CO alarm's four short beeps is heard", () => {
  const at = heardAt(room(2, (t) => t < 0.8 && t % 0.2 < 0.1));
  assert.ok(at > 0.6 && at < 1, `heard at ${at}`);
});

test('the sound of one long note, and of a hiss alone, is not heard as an alarm', () => {
  assert.equal(heardAt(room(5, () => true)), null);
  assert.equal(heardAt(room(3, () => false)), null);
});

// The phone's own parts, faked: a microphone, and an analyser that hears whatever `sounding` says.
function phone({ microphone = true, webAudio = true, sounding = () => false } = {}) {
  const made = { ticks: 0, closed: false, micStopped: false, speakers: false };
  const stream = { getTracks: () => [{ stop: () => (made.micStopped = true) }] };
  class AudioContext {
    sampleRate = RATE;
    state = 'running';
    destination = { speakers: true };
    createAnalyser = () => ({
      frequencyBinCount: 1024,
      connect: () => (made.speakers = true),
      getFloatFrequencyData: (db) => db.set(spectrum(-100, sounding(made.ticks) ? note(ALARM_HZ, 40) : undefined)),
    });
    createMediaStreamSource = () => ({ connect: (node) => (made.speakers ||= node === this.destination) });
    resume = () => {};
    close = () => ((this.state = 'closed'), (made.closed = true));
  }
  const browser = {
    ...(webAudio && { AudioContext }),
    navigator: {
      mediaDevices: { getUserMedia: async () => (microphone ? stream : Promise.reject(new Error('denied'))) },
    },
    setInterval: (tick) => (made.tick = tick),
    clearInterval: () => (made.tick = null),
  };
  // Time passes: the phone goes on listening for this long.
  made.listen = (ms) => {
    for (let times = ms / FRAME_MS; times > 0 && made.tick; times -= 1, made.ticks += 1) made.tick();
  };
  return { made, ...load(browser) };
}

test('the phone says so once when an alarm sounds, and never plays the room back', async () => {
  const { made, listenForAlarm } = phone({ sounding: (tick) => (tick * FRAME_MS) % 1000 < 500 });
  let alarms = 0;
  const stop = await listenForAlarm(() => (alarms += 1));
  made.listen(2500);
  assert.equal(alarms, 0);
  made.listen(20000);
  assert.equal(alarms, 1);
  assert.equal(made.speakers, false);
  stop();
  stop();
  assert.deepEqual([made.closed, made.micStopped], [true, true]);
});

test('a quiet room never raises the alarm, and stopping lets go of the microphone', async () => {
  const { made, listenForAlarm } = phone();
  const stop = await listenForAlarm(() => assert.fail('no alarm sounded'));
  made.listen(20000);
  stop();
  assert.deepEqual([made.tick, made.closed, made.micStopped], [null, true, true]);
});

test('with no microphone, no permission or an old browser, nothing breaks', async () => {
  const phones = [load(), load({ navigator: {} }), phone({ microphone: false })];
  for (const { listenForAlarm } of phones) {
    const stop = await listenForAlarm(() => assert.fail('nothing can be heard'));
    assert.equal(stop(), undefined);
  }
});

test('a microphone the browser cannot listen through is let go of again', async () => {
  const { made, listenForAlarm } = phone({ webAudio: false });
  const stop = await listenForAlarm(() => assert.fail('nothing can be heard'));
  assert.equal(stop(), undefined);
  assert.equal(made.micStopped, true);
});
