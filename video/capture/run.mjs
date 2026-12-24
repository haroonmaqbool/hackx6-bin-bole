// Films one real call: the real phone page and the real operator's desk, on a real server on this machine.
// Writes .work/flow/{phone,desk}/00001.jpg with times.json, and the voice clips that were played.
import { execSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const here = fileURLToPath(new URL('..', import.meta.url));
const root = fileURLToPath(new URL('../..', import.meta.url));
const out = `${here}.work/flow`;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 3977;
const base = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Only the id of the voice is read from .env, to find its recordings. No key is passed on.
const dotenv = existsSync(`${root}.env`) ? readFileSync(`${root}.env`, 'utf8') : '';
const voiceId = dotenv.match(/^ELEVENLABS_VOICE_ID=(.*)$/m)?.[1].trim();
execSync(`ffmpeg -v error -y -f lavfi -i anullsrc=r=48000:cl=mono -t 5 "${here}.work/silence.wav"`);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
if (existsSync(`${root}.voice-cache`)) cpSync(`${root}.voice-cache`, `${here}.work/voice-cache`, { recursive: true });

// The last commit is filmed, not files someone is still editing.
const app = `${here}.work/app`;
rmSync(`${app}/node_modules`, { force: true, recursive: false, maxRetries: 0 });
rmSync(app, { recursive: true, force: true });
mkdirSync(app, { recursive: true });
execSync(`git archive --format=tar -o "${here}.work/app.tar" HEAD`, { cwd: root });
execSync('tar -xf ../app.tar', { cwd: app });
symlinkSync(`${root}node_modules`, `${app}/node_modules`, 'junction');

const server = spawn(process.execPath, ['--import', pathToFileURL(`${here}capture/offline.mjs`).href, 'server.js'], {
  cwd: app,
  env: {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    PORT: String(PORT),
    VOICE_CACHE: `${here}.work/voice-cache`.replace(/\\/g, '/'),
    ELEVENLABS_API_KEY: 'none',
    ...(voiceId && { ELEVENLABS_VOICE_ID: voiceId }),
    VOICE: 'elevenlabs',
  },
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d));
server.stderr.on('data', (d) => (serverLog += d));

const film = async (name, url, width, height, scale) => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    defaultViewport: null,
    args: [
      '--force-device-scale-factor=2', // the screencast is as sharp as the window, not as the emulated page
      '--window-size=1500,1000',
      '--autoplay-policy=no-user-gesture-required',
      // A silent stand-in for the microphone: the real one must never be opened by a script.
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${here}.work/silence.wav`,
      '--hide-scrollbars',
      '--lang=en-US',
    ],
  });
  const page = (await browser.pages())[0];
  const mobile = name === 'phone';
  await page.setViewport({ width, height, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile });
  const context = browser.defaultBrowserContext();
  await context.overridePermissions(base, ['geolocation']);
  await page.setGeolocation({ latitude: 31.5204, longitude: 74.3587, accuracy: 12 }); // where the app's own map opens
  await page.evaluateOnNewDocument(() => {
    window.clips = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.clips.push({ at: Date.now(), src: this.src, rate: this.playbackRate });
      return play.call(this);
    };
  });
  await page.goto(base + url, { waitUntil: 'networkidle2', timeout: 30000 });
  mkdirSync(`${out}/${name}`, { recursive: true });
  const times = [];
  const cdp = await page.createCDPSession();
  cdp.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    times.push(Math.round(metadata.timestamp * 1000));
    writeFileSync(`${out}/${name}/${String(times.length).padStart(5, '0')}.jpg`, Buffer.from(data, 'base64'));
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 4000, maxHeight: 4000 });
  const stop = async () => {
    await cdp.send('Page.stopScreencast');
    const clips = await page.evaluate(() => window.clips);
    await browser.close();
    return { times, clips };
  };
  return { page, stop };
};

const events = [];
const mark = (what, extra) => events.push({ at: Date.now(), what, ...extra });
try {
  await sleep(1500);
  const [phone, desk] = await Promise.all([
    film('phone', '/user.html', 390, 844, 2),
    film('desk', '/operator.html', 1360, 850, 1.5),
  ]);
  const press = async ({ page }, who, selector, what) => {
    const el = await page.waitForSelector(selector, { visible: true, timeout: 15000 });
    const b = await el.boundingBox();
    mark(what, { who, x: b.x + b.width / 2, y: b.y + b.height / 2 });
    await el.click();
  };
  const ask = async (text) => {
    mark('type', { who: 'desk' });
    await desk.page.type('#question', text, { delay: 38 });
    mark('ask', { who: 'desk', text });
    await desk.page.keyboard.press('Enter');
  };
  const until = (page, test, timeout = 15000) => page.waitForFunction(test, { timeout }).catch(() => mark('timeout'));

  await sleep(1200);
  await press(phone, 'phone', '.sign[data-kind=fire]', 'tap fire');
  await sleep(2300);
  await press(phone, 'phone', '#confirmPin', 'tap confirm');
  await sleep(1500);
  await press(desk, 'desk', '#accept', 'click accept');
  await sleep(Number(process.env.OPENING || 15800));
  await ask('کیا وہ پھنسے ہوئے ہیں؟');
  await phone.page.waitForFunction(() => getComputedStyle(document.getElementById('overlay')).display !== 'none', { timeout: 9000 });
  mark('question');
  await sleep(1800);
  await press(phone, 'phone', '#overlay button.yes, #overlay [data-value=yes], #overlay button[aria-label=yes]', 'tap answer');
  await sleep(5600);
  await press(desk, 'desk', '#approve', 'click approve');
  await sleep(8800);
  mark('end');
  const [p, d] = await Promise.all([phone.stop(), desk.stop()]);
  const clips = [];
  for (const c of d.clips) {
    const id = c.src.match(/([0-9a-f]{40})\.mp3/)?.[1];
    const r = id && (await fetch(c.src));
    if (r?.ok) writeFileSync(`${out}/${id}.mp3`, Buffer.from(await r.arrayBuffer()));
    clips.push({ ...c, id, ok: !!r?.ok });
  }
  writeFileSync(`${out}/times.json`, JSON.stringify({ events, phone: p.times, desk: d.times, clips }, null, 1));
  const t0 = events[0].at;
  for (const e of events) console.log(((e.at - t0) / 1000).toFixed(2), e.what, e.text ?? '');
  console.log('clips', clips.map((c) => `${((c.at - t0) / 1000).toFixed(2)} ${c.id} ${c.ok}`).join('\n'));
  console.log('frames', p.times.length, d.times.length);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  writeFileSync(`${out}/server.log`, serverLog);
  server.kill();
  setTimeout(() => process.exit(), 500);
}
