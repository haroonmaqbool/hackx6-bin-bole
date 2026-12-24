// Draws the film frame by frame and joins it with the sound.
//   node render.mjs                 the whole film, to out/bin-bole-launch.mp4
//   node render.mjs --stills 3,17.5 single frames, to .work/stills/
//   node render.mjs --redo 40,48    only the pieces around these seconds, if the whole film was rendered before
//   node render.mjs --from 20 --to 30 --fps 30   a part, for checking
import { spawn, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const here = fileURLToPath(new URL('.', import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((a) => a.trim().split(' ')));
const cues = JSON.parse(readFileSync(`${here}film/cues.json`));
const fps = Number(args.fps ?? 60);
const from = Number(args.from ?? 0);
const to = Number(args.to ?? cues.duration);
const workers = Number(args.workers ?? 4);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(req.url.split('?')[0])).replace(/\\/g, '/');
  const app = existsSync(`${here}.work/app/public`) ? `${here}.work/app/public` : join(here, '../public');
  const own = join(here, path); // the film's own files first, then the app's (/shared, /brand, /pictures)
  const file = existsSync(own) ? own : join(app, path);
  if (!existsSync(file) || path.includes('..')) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/film/index.html`;

async function open() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 120000,
    args: ['--hide-scrollbars', '--force-color-profile=srgb', '--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  page.on('requestfailed', (r) => console.error('failed:', r.url()));
  await page.setViewport({ width: 1920, height: 1080 });
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => window.ready);
  const cdp = await page.createCDPSession();
  const shot = async (t) => {
    await page.evaluate((x) => window.seek(x), t);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true });
    return Buffer.from(data, 'base64');
  };
  return { browser, shot };
}

if (args.stills) {
  mkdirSync(`${here}.work/stills`, { recursive: true });
  const { browser, shot } = await open();
  for (const t of args.stills.split(',')) writeFileSync(`${here}.work/stills/${t}.jpg`, await shot(Number(t)));
  await browser.close();
} else {
  const total = Math.round((to - from) * fps);
  const parts = `${here}.work/parts`;
  const redo = args.redo?.split(',').map(Number);
  if (!redo) rmSync(parts, { recursive: true, force: true });
  mkdirSync(parts, { recursive: true });
  mkdirSync(`${here}out`, { recursive: true });
  const started = Date.now();
  // Many short chunks, so that no browser is left with all the heavy scenes.
  const size = Math.ceil(total / (workers * 5));
  const chunks = [];
  for (let a = 0; a < total; a += size) chunks.push([chunks.length, a, Math.min(total, a + size)]);
  const names = chunks.map(([k]) => `${parts}/${String(k).padStart(3, '0')}.mp4`);
  if (redo) chunks.splice(0, Infinity, ...chunks.filter(([, a, b]) => b / fps > redo[0] && a / fps < redo[1]));
  console.log(`${chunks.length} pieces to draw`);
  await Promise.all(
    Array.from({ length: workers }, async () => {
      const { browser, shot } = await open();
      for (let chunk; (chunk = chunks.shift()); ) {
        const [k, a, b] = chunk;
        const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'fast', '-crf', String(args.crf ?? 16), '-threads', '2', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', names[k]], { stdio: ['pipe', 'inherit', 'inherit'] });
        const closed = new Promise((r) => ff.on('close', r));
        for (let i = a; i < b; i++) if (!ff.stdin.write(await shot(from + i / fps))) await new Promise((r) => ff.stdin.once('drain', r));
        ff.stdin.end();
        if (await closed) throw new Error(`ffmpeg failed on part ${k}`);
      }
      await browser.close();
    }),
  );
  writeFileSync(`${parts}/list.txt`, names.map((n) => `file '${n.replace(/\\/g, '/')}'`).join('\n'));
  const out = `${here}out/${args.out ?? 'bin-bole-launch'}.mp4`;
  const { status } = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', `${parts}/list.txt`, '-ss', String(from), '-t', String(to - from), '-i', `${here}.work/mix.wav`, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out], { stdio: 'inherit' });
  console.log(status ? 'joining failed' : out, `${total} frames in ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
server.close();
