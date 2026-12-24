// The map both pages share: the user's flag, how sure GPS is, and the simulated ambulance.
// Needs leaflet.js first. Pins are drawn here, so there are no image files to load.
const LAHORE = [31.5204, 74.3587]; // only where the map opens; never sent as anyone's location

// Shapes: Font Awesome Free 6.7.2, https://fontawesome.com, licence CC BY 4.0. [width, height, path]
const FLAG = [
  448,
  512,
  'M64 32C64 14.3 49.7 0 32 0S0 14.3 0 32L0 64 0 368 0 480c0 17.7 14.3 32 32 32s32-14.3 32-32l0-128 64.3-16.1c41.1-10.3 84.6-5.5 122.5 13.4c44.2 22.1 95.5 24.8 141.7 7.4l34.7-13c12.5-4.7 20.8-16.6 20.8-30l0-247.7c0-23-24.2-38-44.8-27.7l-9.6 4.8c-46.3 23.2-100.8 23.2-147.1 0c-35.1-17.6-75.4-22-113.5-12.5L64 48l0-16z',
];
const TICK = [
  448,
  512,
  'M438.6 105.4c12.5 12.5 12.5 32.8 0 45.3l-256 256c-12.5 12.5-32.8 12.5-45.3 0l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0L160 338.7 393.4 105.4c12.5-12.5 32.8-12.5 45.3 0z',
];
const glyph = ([w, h, d], x, y, size) => {
  const k = size / Math.max(w, h);
  return `<path fill="#fff" transform="translate(${x - (w * k) / 2} ${y - (h * k) / 2}) scale(${k})" d="${d}"/>`;
};
const divIcon = (w, h, anchor, body) =>
  L.divIcon({
    className: '',
    iconSize: [w, h],
    iconAnchor: anchor,
    html: `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="drop" style="display:block;filter:drop-shadow(0 2px 3px #0006)">${body}</svg>`,
  });
// A pin whose tip is the exact place.
const pinIcon = (colour, inside) =>
  divIcon(
    44,
    56,
    [22, 54],
    `<path fill="${colour}" stroke="#fff" stroke-width="3" d="M22 54C16 42 3 35 3 21a19 19 0 0 1 38 0c0 14-13 21-19 33Z"/>${inside}`,
  );
const PINS = {
  gps: () => pinIcon('#1f5fd0', '<circle cx="22" cy="21" r="7" fill="#fff"/>'),
  flag: () => pinIcon('#d3261c', glyph(FLAG, 23, 21, 18)),
  arrived: () => pinIcon('#00794a', glyph(TICK, 22, 21, 20)),
};
// The ambulance seen from above, pointing up. drive() turns it to follow the road.
const ambulanceIcon = () =>
  L.divIcon({
    className: 'ambulance',
    iconSize: [30, 54],
    iconAnchor: [15, 27],
    html: `<svg width="30" height="54" viewBox="0 0 30 54"><rect x="3" y="2" width="24" height="50" rx="7" fill="#fff" stroke="#0a171f" stroke-width="2"/><path fill="#20333f" d="M6 14q9-5 18 0l-1.5 7h-15z"/><path fill="#e5392f" d="M6 24h9v4H6z"/><path fill="#2f6bff" d="M15 24h9v4h-9z"/><path fill="#e5392f" d="M13 33h4v4h4v4h-4v4h-4v-4H9v-4h4z"/></svg>`,
  });
const ROAD = '#35e0a8';

// options.onPick(latlng): set on a map where the user can tap or drag to place the pin.
// No animated zooming: browsers pause it in a background tab, which leaves the map half drawn.
function makeMap(id, { onPick, zoomControl = false } = {}) {
  const map = L.map(id, { zoomControl, zoomAnimation: false, fadeAnimation: false }).setView(LAHORE, 11);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  let pin,
    pinKind,
    heading = 0, // of the ambulance, in degrees, and never jumping by a full turn
    circle,
    van,
    road, // the lines of the route
    frame,
    arrivalTimer,
    resumeRoute,
    helpKey,
    target,
    arrived = false;

  if (onPick) map.on('click', (e) => onPick(e.latlng));

  // loc: { lat, lng, accuracy, confirmed } or null. A flag once confirmed, a plain pin before that or while it is being placed.
  function show(loc, { placing = !!onPick, follow = true } = {}) {
    if (!loc) {
      pin?.remove();
      circle?.remove();
      pin = circle = target = null;
      return;
    }
    const moved = !target || target.lat !== loc.lat || target.lng !== loc.lng;
    target = loc;
    const kind = arrived ? 'arrived' : loc.confirmed && !placing ? 'flag' : 'gps';
    if (!pin) {
      pin = L.marker(loc, { icon: PINS[kind](), draggable: !!onPick, autoPan: true }).addTo(map);
      if (onPick) pin.on('dragend', () => onPick(pin.getLatLng()));
    } else {
      pin.setLatLng(loc);
      if (kind !== pinKind) pin.setIcon(PINS[kind]());
    }
    pinKind = kind;
    if (!loc.confirmed && loc.accuracy) {
      if (circle) circle.setLatLng(loc).setRadius(loc.accuracy);
      else
        circle = L.circle(loc, { radius: loc.accuracy, weight: 1, fillOpacity: 0.15, interactive: false }).addTo(map);
    } else {
      circle?.remove();
      circle = null;
    }
    if (moved && follow) map.setView(loc, Math.max(map.getZoom(), 16), { animate: false });
  }

  function clearRoute() {
    cancelAnimationFrame(frame);
    clearTimeout(arrivalTimer);
    if (resumeRoute) calm.removeEventListener('change', resumeRoute);
    resumeRoute = null;
    van?.remove();
    road?.remove();
    van = road = null;
  }

  function turn(degrees) {
    heading += ((((degrees - heading) % 360) + 540) % 360) - 180; // the shorter way round
    van.getElement().firstChild.style.transform = `rotate(${heading}deg)`;
  }

  // help: { route, startedAt, elapsed, duration } from the server, or null. A simulation, along real roads.
  function drive(help) {
    if (!help || !target) {
      clearRoute();
      helpKey = null;
      arrived = false;
      return;
    }
    if (helpKey === help.startedAt) return; // already on its way
    clearRoute();
    helpKey = help.startedAt;
    arrived = false;
    const points = [...help.route, target].map((point) => L.latLng(point.lat, point.lng));
    const reached = [0]; // metres from the start to each point
    for (let i = 1; i < points.length; i++) reached.push(reached[i - 1] + points[i - 1].distanceTo(points[i]));
    const total = reached.at(-1);

    const line = (options) => L.polyline(points, { className: 'route', color: ROAD, interactive: false, ...options });
    const ahead = line({ weight: 4 });
    road = L.layerGroup([line({ weight: 4, opacity: 0.25 }), line({ weight: 14, opacity: 0.12 }), ahead]).addTo(map);
    van = L.marker(points[0], { icon: ambulanceIcon(), zIndexOffset: 1000, interactive: false }).addTo(map);
    map.invalidateSize({ pan: false });
    map.fitBounds(ahead.getBounds(), { padding: [44, 44], animate: false });

    const start = performance.now() - help.elapsed;
    let next = 1; // the point it is driving towards
    const step = () => {
      const elapsed = performance.now() - start;
      // A static route still ends at the same time, without a moving light or a stale vehicle position.
      const quiet = calm.matches; // the phone of someone hiding still sees help coming
      if (van.getElement().hidden !== quiet) van.getElement().hidden = quiet;
      if (quiet && elapsed < help.duration) {
        ahead.setLatLngs(points);
        arrivalTimer = setTimeout(step, help.duration - elapsed);
        return;
      }
      const metres = Math.min(1, elapsed / help.duration) * total;
      while (next < points.length - 1 && reached[next] < metres) next += 1;
      const [a, b] = [points[next - 1], points[next]];
      const part = (metres - reached[next - 1]) / (reached[next] - reached[next - 1] || 1);
      const here = L.latLng(a.lat + (b.lat - a.lat) * part, a.lng + (b.lng - a.lng) * part);
      van.setLatLng(here);
      ahead.setLatLngs([here, ...points.slice(next)]);
      const [p, q] = [map.project(a), map.project(b)];
      if (a.distanceTo(b) > 1) turn((Math.atan2(q.x - p.x, p.y - q.y) * 180) / Math.PI);
      if (metres < total) frame = requestAnimationFrame(step);
      else {
        arrived = true;
        clearRoute();
        pinKind = 'arrived';
        pin.setIcon(PINS.arrived());
      }
    };
    resumeRoute = () => {
      cancelAnimationFrame(frame);
      clearTimeout(arrivalTimer);
      step();
    };
    calm.addEventListener('change', resumeRoute);
    step();
  }

  // Leaflet needs telling when its box was hidden or resized.
  const resize = () => {
    map.invalidateSize();
    if (target) map.setView(target, Math.max(map.getZoom(), 16), { animate: false });
  };
  return { show, drive, resize, map };
}
