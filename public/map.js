// The map both pages share: the user's flag, how sure GPS is, and the simulated ambulance.
// Needs leaflet.js first. Pins are drawn here, so there are no image files to load.
const LAHORE = [31.5204, 74.3587]; // only where the map opens; never sent as anyone's location

// Shapes: Font Awesome Free 6.7.2, https://fontawesome.com, licence CC BY 4.0. [width, height, path]
const FLAG = [
  448,
  512,
  'M64 32C64 14.3 49.7 0 32 0S0 14.3 0 32L0 64 0 368 0 480c0 17.7 14.3 32 32 32s32-14.3 32-32l0-128 64.3-16.1c41.1-10.3 84.6-5.5 122.5 13.4c44.2 22.1 95.5 24.8 141.7 7.4l34.7-13c12.5-4.7 20.8-16.6 20.8-30l0-247.7c0-23-24.2-38-44.8-27.7l-9.6 4.8c-46.3 23.2-100.8 23.2-147.1 0c-35.1-17.6-75.4-22-113.5-12.5L64 48l0-16z',
];
const VAN = [
  640,
  512,
  'M0 48C0 21.5 21.5 0 48 0L368 0c26.5 0 48 21.5 48 48l0 48 50.7 0c17 0 33.3 6.7 45.3 18.7L589.3 192c12 12 18.7 28.3 18.7 45.3l0 18.7 0 32 0 64c17.7 0 32 14.3 32 32s-14.3 32-32 32l-32 0c0 53-43 96-96 96s-96-43-96-96l-128 0c0 53-43 96-96 96s-96-43-96-96l-16 0c-26.5 0-48-21.5-48-48L0 48zM416 256l128 0 0-18.7L466.7 160 416 160l0 96zM160 464a48 48 0 1 0 0-96 48 48 0 1 0 0 96zm368-48a48 48 0 1 0 -96 0 48 48 0 1 0 96 0zM176 80l0 48-48 0c-8.8 0-16 7.2-16 16l0 32c0 8.8 7.2 16 16 16l48 0 0 48c0 8.8 7.2 16 16 16l32 0c8.8 0 16-7.2 16-16l0-48 48 0c8.8 0 16-7.2 16-16l0-32c0-8.8-7.2-16-16-16l-48 0 0-48c0-8.8-7.2-16-16-16l-32 0c-8.8 0-16 7.2-16 16z',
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
    html: `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;filter:drop-shadow(0 2px 3px #0006)">${body}</svg>`,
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
const vanIcon = () =>
  divIcon(
    48,
    48,
    [24, 24],
    `<circle cx="24" cy="24" r="21" fill="#00794a" stroke="#fff" stroke-width="3"/>${glyph(VAN, 24, 24, 26)}`,
  );

// options.onPick(latlng): set on a map where the user can tap or drag to place the pin.
// No animated zooming: browsers pause it in a background tab, which leaves the map half drawn.
function makeMap(id, { onPick, zoomControl = false } = {}) {
  const map = L.map(id, { zoomControl, zoomAnimation: false, fadeAnimation: false }).setView(LAHORE, 11);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  let pin,
    circle,
    van,
    frame,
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
    const icon = PINS[arrived ? 'arrived' : loc.confirmed && !placing ? 'flag' : 'gps']();
    if (!pin) {
      pin = L.marker(loc, { icon, draggable: !!onPick, autoPan: true }).addTo(map);
      if (onPick) pin.on('dragend', () => onPick(pin.getLatLng()));
    } else pin.setLatLng(loc).setIcon(icon);
    circle?.remove();
    circle = null;
    if (!loc.confirmed && loc.accuracy)
      circle = L.circle(loc, { radius: loc.accuracy, weight: 1, fillOpacity: 0.15, interactive: false }).addTo(map);
    if (moved && follow) map.setView(loc, Math.max(map.getZoom(), 16), { animate: false });
  }

  // help: { from, elapsed, duration } from the server, or null. It drives a straight line: a simulation, not a route.
  function drive(help) {
    if (!help || !target) {
      cancelAnimationFrame(frame);
      van?.remove();
      van = helpKey = null;
      arrived = false;
      return;
    }
    if (helpKey === help.startedAt) return; // already on its way
    helpKey = help.startedAt;
    const start = performance.now() - help.elapsed;
    van?.remove();
    van = L.marker(help.from, { icon: vanIcon(), zIndexOffset: 1000 }).addTo(map);
    map.invalidateSize({ pan: false });
    map.fitBounds([help.from, target], { padding: [40, 40], animate: false });
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / help.duration);
      // Aim at the pin as it is now, in case the user corrected it on the way.
      van.setLatLng([
        help.from.lat + (target.lat - help.from.lat) * t,
        help.from.lng + (target.lng - help.from.lng) * t,
      ]);
      if (t < 1) frame = requestAnimationFrame(step);
      else {
        arrived = true;
        pin.setIcon(PINS.arrived());
      }
    };
    step();
  }

  // Leaflet needs telling when its box was hidden or resized.
  const resize = () => {
    map.invalidateSize();
    if (target) map.setView(target, Math.max(map.getZoom(), 16), { animate: false });
  };
  return { show, drive, resize, map };
}
