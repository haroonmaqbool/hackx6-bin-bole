// The guide plants her flag on the edge of the marked area. camera.js drives her stride.
// One picture for every view. Each view has its own id, so that their cut-out shapes do not mix.
const BB_ART = '/shared/farewell.svg';
function bbGuide(id) {
  const part = (name, cls) => `<g class="${cls}"><g clip-path="url(#${id}-${name})"><use href="#${id}-art"/></g></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="rescuer" viewBox="0 0 1024 1536" aria-hidden="true">
  <defs>
    <image id="${id}-art" width="1024" height="1536" href="${BB_ART}"/>
    <clipPath id="${id}-left"><path d="M285 1319H489L487 1368 482 1400 481 1536H280Z"/></clipPath>
    <clipPath id="${id}-right"><path d="M489 1319H696V1536H481L482 1400 487 1368Z"/></clipPath>
    <clipPath id="${id}-body"><path d="M0 0H780V620L806 653Q837 696 882 668L906 673H1024V1536H730V1262Q512 1351 262 1262V1536H0Z"/></clipPath>
    <clipPath id="${id}-hand"><path d="M782 430H1024V673L904 673 877 685Q831 685 802 652L782 627Z"/></clipPath>
  </defs>
  <g class="bb-step-l"><path fill="#fff" stroke="white" stroke-width="38" d="M316 1212L323 1331H483L483 1220Z"/><path fill="#fff" stroke="#082717" stroke-width="8" d="M315 1212L324 1331H484L484 1220Z"/>${part('left', 'bb-shoe-l')}</g>
  <g class="bb-step-r"><path fill="#fff" stroke="white" stroke-width="38" d="M494 1220V1330H662L679 1212Z"/><path fill="#fff" stroke="#082717" stroke-width="8" d="M494 1220V1330H662L679 1212Z"/>${part('right', 'bb-shoe-r')}</g>
  <g class="bb-upper">
    ${part('body', 'bb-body')}
    <ellipse cx="837" cy="665" rx="29" ry="21" fill="#ffcf9c"/>
    ${part('hand', 'bb-greeting')}
  </g></svg>`;
}
const RESCUER = bbGuide('bb-map');
// Her flag alone, for a phone where she does not walk (reduced motion, or a silent call).
// The pole is drawn whole underneath, because her hand covers a part of it in the picture.
const BB_FLAG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1536">
  <defs><clipPath id="bb-flag-only"><path d="M0 0H310V530H200V690H0ZM60 830H156V930H186V1536H60Z"/></clipPath></defs>
  <path d="M100 290L146 1470" stroke="#1b1d30" stroke-width="28" stroke-linecap="round"/>
  <image width="1024" height="1536" href="${BB_ART}" clip-path="url(#bb-flag-only)"/>
</svg>`;
// Loaded once the page is ready, so the guide never walks in before the picture is here.
addEventListener('load', () => (new Image().src = BB_ART));

function showFarewellPortrait(host) {
  // Head and shoulders only: a quiet face at the end of a hard call, not a waving cartoon.
  host.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" class="portrait" viewBox="235 80 570 570" aria-hidden="true"><image style="clip-path: inset(0 0 0 306px)" width="1024" height="1536" href="${BB_ART}"/></svg>
    <small class="bb-portrait-note">AI illustration · Unofficial demo</small>`;
  const art = host.querySelector('image');
  if (art)
    art.onerror = () => {
      if (host.contains(art))
        host.innerHTML =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 104 104" role="img" aria-label="Bin Bole"><g><path fill="#e62932" d="M45 3h14q14 0 14 14v14h14q14 0 14 14v14q0 14-14 14H73v14q0 14-14 14H45q-14 0-14-14V73H17Q3 73 3 59V45q0-14 14-14h14V17Q31 3 45 3Z"/><path fill="#bc1828" d="M31 73h16l26-23v37q0 14-14 14H45q-14 0-14-14Z"/><path fill="white" d="M52 78C42 69 22 58 22 44c0-16 18-23 30-11 12-12 30-5 30 11 0 14-20 25-30 34Z"/><g stroke="#15283b" stroke-width="5.4" stroke-linecap="round"><path d="M36 47v5m8-10v15m16-15v15m8-10v5"/><path stroke="#e62932" d="M52 37v25"/></g></g></svg>';
    };
}

// Both photos use the same fractional bounds. The flag sits on the rim, leaving the subject visible.
// standing: her own flag, for the camera. Otherwise a small badge on the rim.
function photoHighlight(standing = false) {
  const el = document.createElement('span');
  el.className = 'photoHighlight';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg width="100%" height="100%" fill="none">
    <rect width="100%" height="100%" pathLength="1"/>
  </svg>${standing ? `<span class="standingFlag">${BB_FLAG}</span>` : `<span class="flagBadge">${icon('flag')}</span>`}`;
  return el;
}

function placeHighlight(el, { x, y, w, h, box, side }, point) {
  const edge = box ? 1 : 0.5 + Math.SQRT1_2 / 2;
  // When a box fills the photo, stand along its bottom edge instead of outside the frame.
  const wide = box && x < 0.24 && x + w > 0.76;
  const across = wide ? 0.5 : side === -1 ? 1 - edge : edge;
  const down = wide ? 0.97 : box ? 0.85 : edge;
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
  if (!box) {
    el.style.setProperty('--point-x', `${(100 * (point.x - x)) / w}%`);
    el.style.setProperty('--point-y', `${(100 * (point.y - y)) / h}%`);
  }
  return { x: x + across * w, y: y + down * h };
}

// A free tap marks a circle. A selected detection keeps its full bounds, including after tracking.
function focusRegion(point, mark, aspect, side, manual) {
  const limit = (v, max) => Math.max(0, Math.min(max, v));
  const w = mark ? Math.min(1, mark.w + 0.04) : 0.29 * Math.min(1, 1 / aspect);
  const h = mark ? Math.min(1, mark.h + 0.04 * aspect) : 0.29 * Math.min(1, aspect);
  const x = limit(mark ? mark.x - 0.02 : point.x - w / 2, 1 - w);
  const y = limit(mark ? mark.y - 0.02 * aspect : point.y - h / 2, 1 - h);
  return { x, y, w, h, box: !!mark, side, manual };
}
