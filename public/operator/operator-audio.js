// The operator's sound: the AI's voice out, and hands-free listening in.

// --- Voice out: a queue of clips, one at a time. An urgent line cuts off whatever is playing.
// How fast the voice speaks. The voice service ignores a speed setting for Urdu, so the browser sets the pace;
// the pitch stays the same. 1 is the voice as recorded.
const PACE = 1; // as recorded: faster sounded rushed
const speaker = {
  queue: [],
  playing: null,

  say(line) {
    if (line.urgent) this.stop();
    this.queue.push(line);
    this.playNext();
  },

  stop() {
    this.queue = [];
    this.playing?.pause();
    this.playing = null;
  },

  playNext() {
    if (this.playing || !this.queue.length) return;
    const { text, audio } = this.queue.shift();
    let clip;
    const done = () => {
      if (this.playing !== clip) return; // already cut off by an urgent line
      this.playing = null;
      this.endedAt = performance.now();
      this.playNext();
    };
    if (audio) {
      clip = this.playing = new Audio(audio);
      clip.playbackRate = PACE;
      clip.onended = clip.onerror = done;
      clip.play().catch(done);
    } else {
      // No voice service worked: try the browser's own Urdu voice, if it has one.
      const speech = new SpeechSynthesisUtterance(text);
      speech.lang = 'ur-PK';
      speech.onend = speech.onerror = done;
      clip = this.playing = { pause: () => speechSynthesis.cancel() };
      speechSynthesis.speak(speech);
    }
  },
};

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
    onLevel(level);
    if (isMuted()) return;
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
