// The guide who plants a flag where help is needed. The foot of the flag is the exact place.
// Movement is in rescuer.css: add "walking" or "planted" to the element.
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
// Loaded once the page is ready, so the guide never walks in before the picture is here.
addEventListener('load', () => (new Image().src = BB_ART));

function showFarewellPortrait(host) {
  host.innerHTML = bbGuide('bb-end') + '<small class="bb-portrait-note">AI illustration · Unofficial demo</small>';
  host.classList.add('planted');
  const art = host.querySelector('image');
  if (art)
    art.onerror = () => {
      if (host.contains(art))
        host.innerHTML =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 104 104" role="img" aria-label="Bin Bole"><g><path fill="#e62932" d="M45 3h14q14 0 14 14v14h14q14 0 14 14v14q0 14-14 14H73v14q0 14-14 14H45q-14 0-14-14V73H17Q3 73 3 59V45q0-14 14-14h14V17Q31 3 45 3Z"/><path fill="#bc1828" d="M31 73h16l26-23v37q0 14-14 14H45q-14 0-14-14Z"/><path fill="white" d="M52 78C42 69 22 58 22 44c0-16 18-23 30-11 12-12 30-5 30 11 0 14-20 25-30 34Z"/><g stroke="#15283b" stroke-width="5.4" stroke-linecap="round"><path d="M36 47v5m8-10v15m16-15v15m8-10v5"/><path stroke="#e62932" d="M52 37v25"/></g></g></svg>';
    };
}

// Put the guide at x, y (0 to 1) inside a box. Lower in the picture is nearer, so bigger.
function placeRescuer(element, { x, y }) {
  element.style.left = `${x * 100}%`;
  element.style.top = `${y * 100}%`;
  element.style.setProperty('--near', 0.55 + 0.6 * y);
  // Near the right edge, stand on the other side of the flag. The gap between the two limits stops flickering.
  if (x > 0.7) element.style.setProperty('--side', -1);
  if (x < 0.55) element.style.setProperty('--side', 1);
}
