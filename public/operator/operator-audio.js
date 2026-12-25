// The operator's sound: the AI's voice out, and hands-free listening in.

// --- Voice out: a queue of clips, one at a time, the most important first (placeOf). An urgent line cuts off ordinary
// news, which follows if it is still true, but never the greeting or another urgent line: when someone taps fast, the
// operator hears each one to its end, in the order it was tapped. A sound in the room only pauses the voice: the operator must not miss a fact
// because a door slammed.
// How fast the voice speaks. The voice service ignores a speed setting for Urdu, so the browser sets the pace;
// the pitch stays the same. 1 is the voice as recorded: everything faster sounded rushed. So only what cannot wait
// is faster, and it stands out by it. When much is waiting, the ordinary news also hurries a little.
const URGENT_PACE = 1.12;
const CATCH_UP_PACE = 1.06;
const MANY_WAITING = 3;
const paceOf = ({ urgent, first }, waiting) =>
  urgent ? URGENT_PACE : !first && waiting >= MANY_WAITING ? CATCH_UP_PACE : 1;
// Who is calling, what can kill, what the operator asked, what kind it is (a robbery, a fall), then everything else.
// Last, "please send help, ask me anything": it gives the operator the turn, so nothing should still be waiting.
const tellsKind = ({ facts = {} }) => Object.keys(facts).some((slot) => slot.endsWith('_kind'));
const placeOf = (line) => (line.first ? 0 : line.urgent ? 1 : line.reply ? 2 : line.last ? 5 : tellsKind(line) ? 3 : 4);
const speaker = {
  queue: [],
  playing: null,
  line: null, // what is playing: { id, text, audio, first, last, urgent, reply, facts, corrects }
  held: false, // paused, because someone may be speaking
  endedAt: -Infinity,
  stillTrue: () => true, // set by operator.js: does the call still say what this line says?
  onLine: () => {}, // set by operator.js: this line is being said now, or null
  onOutdated: () => {}, // set by operator.js: this line was left out, because it is no longer true

  say(line) {
    const cutOff = line.urgent && this.line && placeOf(this.line) > placeOf(line) ? this.line : null;
    if (cutOff) {
      this.silence();
      this.enqueue(cutOff, true);
    }
    this.enqueue(line);
    this.playNext();
  },

  // Behind the lines that matter as much, or before them if it was already being said.
  enqueue(line, before = false) {
    const place = placeOf(line);
    const at = this.queue.findIndex((other) => placeOf(other) > place - (before ? 1 : 0));
    this.queue.splice(at < 0 ? this.queue.length : at, 0, line);
  },

  stop() {
    this.queue = [];
    this.silence();
  },
  silence() {
    this.playing?.pause();
    speechSynthesis.cancel();
    this.playing = this.line = null;
    this.held = false;
    this.onLine(null);
  },

  sounding() {
    return !!this.playing && !this.held;
  },
  hold() {
    if (!this.sounding()) return;
    this.held = true;
    this.playing.pause();
  },
  release() {
    if (!this.held) return;
    this.held = false;
    this.playing.play()?.catch(() => {});
  },
  // The operator really spoke: the rest of this line is dropped, like on a real call, and the next one follows.
  // Not an urgent one, nor a correction: half of one would leave them with the wrong fact.
  interrupted() {
    // Nor the greeting: its last sentence was lost when the microphone took the AI's own voice for the operator.
    if (!this.held || this.line.urgent || this.line.corrects || this.line.first || this.line.last) return this.release();
    speechSynthesis.cancel();
    this.playing = this.line = null;
    this.held = false;
    this.playNext();
  },

  playNext() {
    if (this.playing) return;
    while (this.queue.length && !this.stillTrue(this.queue[0])) this.onOutdated(this.queue.shift());
    if (!this.queue.length) return this.onLine(null);
    this.line = this.queue.shift();
    this.onLine(this.line);
    const { text, audio } = this.line;
    let clip;
    const done = () => {
      if (this.playing !== clip || this.held) return; // already cut off by an urgent line
      this.playing = this.line = null;
      this.endedAt = performance.now();
      this.playNext();
    };
    if (audio) {
      clip = this.playing = new Audio(audio);
      clip.playbackRate = paceOf(this.line, this.queue.length);
      clip.onended = clip.onerror = done;
      clip.play().catch(done);
    } else {
      // No voice service worked: try the browser's own Urdu voice, if it has one.
      const speech = new SpeechSynthesisUtterance(text);
      speech.lang = 'ur-PK';
      speech.onend = speech.onerror = done;
      clip = this.playing = { pause: () => speechSynthesis.pause(), play: () => speechSynthesis.resume() };
      speechSynthesis.speak(speech);
    }
  },
};

// Is this the AI's own voice, heard back from the speaker? Then four words in a row are its own. Only asked about
// words that began while it was speaking (operator.js), so repeating a fact back to it is still a question.
const wordsOf = (text) =>
  text
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .split(/\s+/)
    .filter(Boolean);
function isEcho(heard, said) {
  const own = ` ${wordsOf(said).join(' ')} `;
  const words = wordsOf(heard);
  return words.some((_, i) => i + 4 <= words.length && own.includes(` ${words.slice(i, i + 4).join(' ')} `));
}

// --- Voice in: the microphone stays on, and a pause ends the operator's turn.
const SILENCE_MS = 900;
const SHORTEST_TURN_MS = 300; // anything shorter is a click or a cough
const CHECK_EVERY_MS = 50;

const openMicrophone = () =>
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });

// options: isMuted(), threshold() from 0 to 1, onLevel(level), onHearing(boolean), onTurn(blob)
// Returns heardVoice(): was the operator's own voice loud enough in the last few seconds? And stop().
function listenHandsFree(stream, { isMuted, threshold, onLevel, onHearing, onTurn }) {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let recorder = null;
  let startedAt = 0;
  let lastLoud = 0;

  function startTurn(now) {
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = () => {
      if (lastLoud - startedAt > SHORTEST_TURN_MS) onTurn(new Blob(chunks, { type: chunks[0]?.type }));
    };
    recorder.start();
    startedAt = now;
    onHearing(true);
  }

  function endTurn() {
    recorder.stop();
    recorder = null;
    onHearing(false);
  }

  const checking = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    const level = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
    onLevel(isMuted() ? 0 : level);
    if (isMuted()) {
      if (!recorder) return;
      recorder.onstop = null; // half a sentence is not a turn
      return endTurn();
    }
    const now = performance.now();
    if (level > threshold()) {
      lastLoud = now;
      if (!recorder) startTurn(now);
    } else if (recorder && now - lastLoud > SILENCE_MS) endTurn();
  }, CHECK_EVERY_MS);
  return {
    heardVoice: () => performance.now() - lastLoud < 3000,
    stop() {
      clearInterval(checking);
      if (recorder) {
        recorder.onstop = null; // words cut off by the end of the call are not a turn
        recorder.stop();
      }
      context.close();
    },
  };
}

// --- Voice in, live: Azure hears the microphone while the operator speaks and returns their words about a
// second after the last one, instead of a clip sent once they stop. Uses Microsoft's open-source Speech SDK.
// Resolves to a function that stops it, or false if it cannot start; the clips above are used then.
// onStop: it broke mid-call.
async function listenLive(stream, { onWords, onTurn, onStop }) {
  const sdk = window.SpeechSDK;
  const pass = () =>
    fetch('/speech-token').then(
      (r) => (r.ok ? r.json() : null),
      () => null,
    );
  const first = sdk && (await pass());
  if (!first) return false;
  const config = sdk.SpeechConfig.fromAuthorizationToken(first.token, first.region);
  config.speechRecognitionLanguage = 'ur-IN'; // Azure hears Urdu as ur-IN only
  // How long a pause ends the turn. At 500 ms a slow speaker's sentence was cut in three; raise it if turns are
  // still cut short, lower it for a faster answer.
  config.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, '700');
  const recognizer = new sdk.SpeechRecognizer(config, sdk.AudioConfig.fromStreamInput(stream));
  recognizer.recognizing = (_, event) => onWords(event.result.text);
  recognizer.recognized = (_, event) => event.result.text && onTurn(event.result.text);
  recognizer.canceled = onStop;
  // The pass lasts ten minutes.
  const renewing = setInterval(async () => {
    const next = await pass();
    if (next) recognizer.authorizationToken = next.token;
  }, 8 * 60_000);
  const stop = () => {
    clearInterval(renewing);
    recognizer.recognizing = recognizer.recognized = recognizer.canceled = undefined;
    const close = () => recognizer.close();
    recognizer.stopContinuousRecognitionAsync(close, close);
  };
  return new Promise((started) =>
    recognizer.startContinuousRecognitionAsync(
      () => started(stop),
      () => (clearInterval(renewing), started(false)),
    ),
  );
}
