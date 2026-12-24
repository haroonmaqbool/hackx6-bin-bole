// The guide plants her flag on the edge of the marked area. camera.js drives her stride.
// The map guide holds the flag and keeps her other hand over her heart.
const BB_ART = '/shared/farewell.svg';
function bbGuide(id) {
  const part = (name, cls) => `<g class="${cls}"><g clip-path="url(#${id}-${name})"><use href="#${id}-art"/></g></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="rescuer" viewBox="0 0 1024 1536" aria-hidden="true">
  <defs>
    <image id="${id}-art" width="1024" height="1536" href="${BB_ART}"/>
    <clipPath id="${id}-left"><path d="M285 1278H493L486 1360 480 1380 481 1536H280Z"/></clipPath>
    <clipPath id="${id}-right"><path d="M493 1278H696V1536H481L480 1380 486 1360Z"/></clipPath>
    <clipPath id="${id}-body"><path d="M0 0H1024V1536H752V1247Q741 1275 685 1283Q491 1334 291 1280L246 1267V1536H0Z"/></clipPath>
    <clipPath id="${id}-empty"><path d="M305 0V531H200V776L222 782 230 941 180 1536H1024V0Z"/></clipPath>
    <clipPath id="${id}-arm"><path d="M60 699Q88 688 130 681L183 675 199 754 220 782Q277 796 294 862L280 907 245 937 185 940 155 917 146 883 142 806 116 808 104 828 58 815Z"/></clipPath>
  </defs>
  <g class="bb-step-l"><path fill="#fff" stroke="white" stroke-width="38" d="M316 1212L323 1331H483L483 1220Z"/><path fill="#fff" stroke="#082717" stroke-width="8" d="M315 1212L324 1331H484L484 1220Z"/>${part('left', 'bb-shoe-l')}</g>
  <g class="bb-step-r"><path fill="#fff" stroke="white" stroke-width="38" d="M494 1220V1330H662L679 1212Z"/><path fill="#fff" stroke="#082717" stroke-width="8" d="M494 1220V1330H662L679 1212Z"/>${part('right', 'bb-shoe-r')}</g>
  <g class="bb-upper">
    ${part('body', 'bb-body')}
    ${part('arm', 'bb-release')}
  </g></svg>`;
}
const RESCUER = bbGuide('bb-map');
// A single vector marker takes over when her hand releases the pole.
const BB_FLAG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1536" aria-hidden="true">
  <ellipse cx="146" cy="1480" rx="114" ry="22" fill="#3f271c" opacity=".19"/>
  <g class="bb-stem" fill="none" stroke-linecap="round">
    <path d="M146 668V1470" stroke="#fff" stroke-width="60"/>
    <path d="M146 668V1470" stroke="#112f38" stroke-width="38"/>
    <path d="M139 691V1456" stroke="#52727a" stroke-width="8"/>
  </g>
  <g class="bb-pennant">
    <path d="M162 714C318 631 428 784 604 711Q636 700 636 734V1035Q636 1060 611 1070C441 1146 323 997 162 1071Z" fill="#fff" stroke="white" stroke-width="51" stroke-linejoin="round"/>
    <path d="M162 714C318 631 428 784 604 711Q636 700 636 734V1035Q636 1060 611 1070C441 1146 323 997 162 1071Z" fill="#fffefa" stroke="#123d35" stroke-width="21" stroke-linejoin="round"/>
    <path d="M177 726Q213 710 253 712V1034Q213 1034 177 1054Z" fill="#e3f3ec"/>
    <g transform="translate(252 749) scale(2.8)"><g class="bb-emblem"><g>
    <path fill="#e62932" d="M45 3h14q14 0 14 14v14h14q14 0 14 14v14q0 14-14 14H73v14q0 14-14 14H45q-14 0-14-14V73H17Q3 73 3 59V45q0-14 14-14h14V17Q31 3 45 3Z"/>
    <path fill="#bc1828" d="M31 73h16l26-23v37q0 14-14 14H45q-14 0-14-14Z"/>
    <path fill="white" d="M52 78C42 69 22 58 22 44c0-16 18-23 30-11 12-12 30-5 30 11 0 14-20 25-30 34Z"/>
    <g stroke="#15283b" stroke-width="5.4" stroke-linecap="round"><path d="M36 47v5m8-10v15m16-15v15m8-10v5"/><path stroke="#e62932" d="M52 37v25"/></g>
  </g></g></g>
    <circle cx="146" cy="668" r="49" fill="#123d35" stroke="#fff" stroke-width="16"/>
    <circle cx="136" cy="656" r="13" fill="#80afa1"/>
  </g>
</svg>`;
// Loaded once the page is ready, so the guide never walks in before the picture is here.
addEventListener('load', () => (new Image().src = BB_ART));

// A positive close requires approval and no remaining critical fact.
// Use the final non-idle snapshot. The camera marker is never a success event.
function bbEnding({ status, facts = {} }) {
  if (facts.emergency_type === 'violence') return null;
  if (status !== 'approved') return 'concern';
  if (facts.breathing === 'no' || facts.conscious === 'no' || facts.bleeding === 'yes' || facts.trapped === 'yes')
    return 'urgent';
  return 'wave';
}

const BB_END_ART = {
  wave: '/shared/approved-wave.webp',
  concern: '/shared/unresolved-concern.webp',
  urgent: '/shared/urgent-update.webp',
};

// The shoulder starts the gesture. The wrist follows, then the cloth settles.
const BB_WAVE_MS = 2530;
function bbWavePose(ms) {
  const t = Math.max(0, Math.min(ms, BB_WAVE_MS));
  // Minimum-jerk interpolation gives each reversal zero speed and acceleration.
  function sweep(keys) {
    let i = 1;
    while (i < keys.length && t > keys[i][0]) i++;
    if (i === keys.length) return 0;
    const [a, start] = keys[i - 1],
      [b, end] = keys[i];
    const u = (t - a) / (b - a);
    return ((start + (end - start) * u * u * u * (10 - 15 * u + 6 * u * u)) * Math.PI) / 180;
  }
  const elbow = sweep([
    [0, 0],
    [390, 6],
    [755, 1.5],
    [1140, 5.2],
    [1570, 1.1],
    [1890, 2],
    [2220, 0],
  ]);
  const wrist = sweep([
    [0, 0],
    [280, -1],
    [700, -16],
    [1100, 0.5],
    [1510, -12],
    [1870, 1],
    [2200, 0],
  ]);
  return { elbow, wrist, angle: elbow + wrist };
}

function bbPaintWave(ctx, image, ms) {
  const pose = bbWavePose(ms);
  function turn(x, y, a) {
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.translate(-x, -y);
  }
  function piece(path) {
    ctx.save();
    ctx.clip(new Path2D(path));
    ctx.drawImage(image, 0, 0, 1024, 1536);
    ctx.restore();
  }
  ctx.save();
  // Head, scarf, torso and feet remain anchored.
  piece('M0 835H275V616H378V0H1024V1536H0Z');
  turn(288, 734, pose.elbow);
  // Keep the cuff closed beneath the rotating hand.
  ctx.fillStyle = '#fdfcf9';
  ctx.strokeStyle = '#061f16';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(212, 670, 35, 51, 0.43, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  piece('M213 610L273 632L308 701L304 822H135V703L173 694Q215 651 213 610Z');
  turn(185, 663, pose.wrist);
  // Cover the inside of the cuff as the wrist bends.
  ctx.fillStyle = '#ffbd8e';
  ctx.beginPath();
  ctx.ellipse(183, 658, 26, 37, 0.44, 0, Math.PI * 2);
  ctx.fill();
  piece('M52 558L123 545L131 533L161 539L186 547L214 577L223 629Q226 678 193 702L176 686L167 704L78 705Z');
  // The hand and the pole share one frame. The hoist edge is locked to the pole.
  ctx.translate(79, 365);
  ctx.rotate(-0.238);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  function line(color, width, x, a, b) {
    ctx.beginPath();
    ctx.moveTo(x, a);
    ctx.lineTo(x, b);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  line('white', 36, 0, -15, 169);
  line('#121423', 21, 0, -15, 181);
  line('#32334b', 13, 0, -15, 181);

  // Evaluate a travelling fold from the local delayed angle and velocity.
  // The loose edge is the last to reverse direction. Each rib has fixed length.
  const ribs = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24,
      when = ms - 210 * u;
    const lag = bbWavePose(when).angle - pose.angle;
    const velocity = (bbWavePose(when).angle - bbWavePose(when - 54).angle) / 0.054;
    const fold = Math.sin(6.28 * u);
    const swell = Math.sin(Math.PI * Math.min(1, Math.max(0, ms / BB_WAVE_MS))) ** 1.25;
    const ripple = swell * u * Math.sin(8.2 * u - 0.013 * ms);
    const bend = lag * 0.88 - 0.054 * velocity * u + 0.054 * ripple;
    const x = 8 + 221 * u + u * (lag * 31 - velocity * 8);
    const y = 10 * fold + 13 * u + u * (147 * lag - velocity * 9) + 14 * ripple;
    ribs.push({ x, y, dx: -157 * Math.sin(bend), dy: 157 * Math.cos(bend) });
  }
  ctx.beginPath();
  ctx.moveTo(ribs[0].x, ribs[0].y);
  for (const r of ribs) ctx.lineTo(r.x, r.y);
  for (let i = ribs.length - 1; i >= 0; i--) {
    const r = ribs[i];
    ctx.lineTo(r.x + r.dx, r.y + r.dy);
  }
  ctx.closePath();
  ctx.lineWidth = 24;
  ctx.strokeStyle = 'white';
  ctx.stroke();
  const cloth = ctx.createLinearGradient(0, 0, 230, 0);
  cloth.addColorStop(0, '#dbe9e5');
  cloth.addColorStop(0.32, '#fff');
  cloth.addColorStop(0.76 + Math.sin(pose.angle) * 0.25, '#eaf0ed');
  cloth.addColorStop(1, '#fff');
  ctx.fillStyle = cloth;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#082813';
  ctx.stroke();
  // Use the project's original paths. Align the emblem with the local cloth surface.
  ctx.save();
  ctx.clip();
  const mid = ribs[12],
    l = ribs[8],
    r = ribs[16];
  ctx.translate(mid.x + mid.dx / 2, mid.y + mid.dy / 2);
  ctx.rotate(0.1 + Math.atan2(r.y - l.y, r.x - l.x) * 0.32);
  ctx.scale(1.27, 1.27);
  ctx.translate(-52, -52);
  ctx.fillStyle = '#e62932';
  ctx.fill(
    new Path2D(
      'M45 3h14q14 0 14 14v14h14q14 0 14 14v14q0 14-14 14H73v14q0 14-14 14H45q-14 0-14-14V73H17Q3 73 3 59V45q0-14 14-14h14V17Q31 3 45 3Z',
    ),
  );
  ctx.fillStyle = '#bc1828';
  ctx.fill(new Path2D('M31 73h16l26-23v37q0 14-14 14H45q-14 0-14-14Z'));
  ctx.fillStyle = 'white';
  ctx.fill(new Path2D('M52 78C42 69 22 58 22 44c0-16 18-23 30-11 12-12 30-5 30 11 0 14-20 25-30 34Z'));
  ctx.strokeStyle = '#15283b';
  ctx.lineWidth = 5.4;
  ctx.stroke(new Path2D('M36 47v5m8-10v15m16-15v15m8-10v5'));
  ctx.strokeStyle = '#e62932';
  ctx.lineWidth = 5.4;
  ctx.stroke(new Path2D('M52 37v25'));
  ctx.restore();
  line('#111323', 21, 0, -13, 181);
  line('#32334b', 13, 0, -13, 180);
  line('#565872', 3, -3, 0, 171);
  function cap(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fill();
  }
  cap(0, -16, 27, '#fff');
  cap(0, -16, 20, '#131425');
  cap(0, -17, 15, '#37374c');
  cap(-4, -22, 5, '#83859c');
  ctx.restore();
}

function bbPlayWave(portrait, img) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  if (still.matches || !portrait.isConnected || typeof Path2D === 'undefined') return;
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(640 / 1024, 960 / 1536);
  const start = performance.now();
  function render(now) {
    if (!portrait.isConnected || portrait.closest('[hidden], .silent') || still.matches) {
      canvas.remove();
      img.hidden = false;
      return;
    }
    const t = Math.min(BB_WAVE_MS, Math.max(0, now - start - 90));
    ctx.clearRect(0, 0, 1024, 1536);
    bbPaintWave(ctx, img, t);
    if (t < BB_WAVE_MS) requestAnimationFrame(render);
  }
  portrait.append(canvas);
  render(start);
  img.hidden = canvas.isConnected;
}

function showFarewellPortrait(host, lastCall) {
  const mood = bbEnding(lastCall);
  host.replaceChildren();
  host.hidden = !mood;
  host.dataset.face = mood || '';
  if (!mood) return;
  const portrait = document.createElement('span');
  portrait.className = 'bb-ending';
  portrait.setAttribute('aria-hidden', 'true');
  const img = document.createElement('img');
  img.alt = '';
  const src = BB_END_ART[mood];
  img.onerror = () => {
    portrait.hidden = true;
  };
  if (mood === 'wave') img.onload = () => bbPlayWave(portrait, img);
  portrait.append(img);
  img.src = src;
  const note = document.createElement('small');
  note.className = 'bb-portrait-note';
  note.textContent = 'AI illustration · Unofficial demo';
  host.append(portrait, note);
}

// The camera and the receiver share the same coordinates.
function photoHighlight(standing = false) {
  const el = document.createElement('span');
  el.className = 'photoHighlight';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg width="100%" height="100%" fill="none">
    <rect width="100%" height="100%" pathLength="1"/>
  </svg>${standing ? `<span class="standingFlag">${BB_FLAG}</span>` : `<span class="flagBadge">${icon('flag')}</span>`}`;
  return el;
}

const isWide = ({ x, w, box }) => box && x < 0.24 && x + w > 0.76;
function placeHighlight(el, { x, y, w, h, box, side, wide = isWide({ x, w, box }) }, point) {
  // Point selections use the tap itself. Preserve the rim for detected boxes.
  const across = !box && point ? (point.x - x) / w : wide || !box ? 0.5 : side === -1 ? 0 : 1;
  const down = !box && point ? (point.y - y) / h : wide ? 0.97 : box ? 0.85 : 0.5;
  const anchor = { x: x + across * w, y: y + down * h };
  el.classList.toggle('bb-low', anchor.y < 0.22);
  Object.assign(el.style, {
    left: `${100 * x}%`,
    top: `${100 * y}%`,
    width: `${100 * w}%`,
    height: `${100 * h}%`,
  });
  el.classList.toggle('box', box);
  el.style.setProperty('--badge-x', `${across * 100}%`);
  el.style.setProperty('--badge-y', `${down * 100}%`);
  el.style.setProperty('--side', side);
  return anchor;
}

// A free tap marks a point. A selected detection keeps its full bounds, including after tracking.
// loose: it may reach outside the picture, so that it stays on its spot when the phone turns away.
function focusRegion(point, mark, aspect, side, manual, loose = false) {
  const limit = (v, max) => (loose ? v : Math.max(0, Math.min(max, v)));
  const w = mark ? Math.min(1, mark.w + 0.04) : 0.29 * Math.min(1, 1 / aspect);
  const h = mark ? Math.min(1, mark.h + 0.04 * aspect) : 0.29 * Math.min(1, aspect);
  const x = limit(mark ? mark.x - 0.02 : point.x - w / 2, 1 - w);
  const y = limit(mark ? mark.y - 0.02 * aspect : point.y - h / 2, 1 - h);
  return { x, y, w, h, box: !!mark, side, manual };
}
