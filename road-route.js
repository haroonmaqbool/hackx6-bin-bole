// The simulated ambulance's way along real roads, from the free OSRM service on OpenStreetMap data.
// Only a rough place is sent, to about 100 m: the exact pin is not shared with it.
const SERVICE = 'https://router.project-osrm.org/route/v1/driving';
const TIMEOUT_MS = 5000;
const LONGEST_METRES = 20000; // longer means no sensible road nearby

const FARTHEST_END_METRES = 1000; // the service moves a place to its nearest road, however far that is

// Close enough over a city, where the ground is nearly flat.
const metres = (a, b) => 111195 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));

const rough = ({ lat, lng }) => `${lng.toFixed(3)},${lat.toFixed(3)}`;

const SAME_ROAD_METRES = 40; // the two sides of a divided road are closer together than this
const DETOUR_METRES = 100; // shorter than this is a bend, not a drive there and back

// The point of the line from a to b that is nearest to p.
function nearestOn(a, b, p) {
  const wide = Math.cos((p.lat * Math.PI) / 180);
  const [x, y] = [(b.lng - a.lng) * wide, b.lat - a.lat];
  const part = ((p.lng - a.lng) * wide * x + (p.lat - a.lat) * y) / (x * x + y * y || 1);
  const at = Math.max(0, Math.min(1, part));
  return { lat: a.lat + (b.lat - a.lat) * at, lng: a.lng + (b.lng - a.lng) * at };
}

// On a divided road a route first drives away to the next U-turn and then comes back past the same place. True for
// traffic, but on the map the simulated ambulance seems to leave the person. So where the way comes back to a place
// where it has already been, everything in between is left out.
export function withoutTurningBack(route) {
  const reached = [0]; // metres from the start to each point
  for (let i = 1; i < route.length; i += 1) reached.push(reached[i - 1] + metres(route[i - 1], route[i]));
  const kept = [];
  for (let i = 0; i < route.length; i += 1) {
    kept.push(route[i]);
    for (let j = route.length - 1; j > i + 1; j -= 1) {
      if (reached[j - 1] - reached[i] <= DETOUR_METRES) break;
      const back = nearestOn(route[j - 1], route[j], route[i]);
      if (metres(back, route[i]) > SAME_ROAD_METRES) continue;
      kept.push(back);
      i = j - 1; // goes on with the point after it
      break;
    }
  }
  return kept;
}

// Points from one place to the other: [{ lat, lng }], or null if no route is found.
export async function roadRoute(from, to) {
  try {
    const url = `${SERVICE}/${rough(from)};${rough(to)}?overview=full&geometries=geojson`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const { routes } = await response.json();
    if (!routes?.length || routes[0].distance > LONGEST_METRES) return null;
    const route = routes[0].geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    return metres(route.at(-1), to) <= FARTHEST_END_METRES ? withoutTurningBack(route) : null;
  } catch (e) {
    console.error('no road route:', e.message);
    return null;
  }
}

// The name of the area a call comes from, for the operator's list of callers: "Rehman Villas, Lahore District".
// Free, from OpenStreetMap, and again only the rough place is sent. null if it has no name for it.
// ponytail: the public service allows one lookup a second and no heavy use. A city's desk would run its own
// copy and name it in PLACE_SERVICE.
const PLACES = process.env.PLACE_SERVICE || 'https://nominatim.openstreetmap.org';
export async function placeName({ lat, lng }) {
  try {
    const url = `${PLACES}/reverse?format=jsonv2&zoom=16&accept-language=en&lat=${lat.toFixed(3)}&lon=${lng.toFixed(3)}`;
    const response = await fetch(url, {
      headers: { 'user-agent': 'bin-bole' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const { address: a = {} } = await response.json();
    const area = a.neighbourhood ?? a.suburb ?? a.quarter ?? a.road ?? a.village;
    const city = a.city ?? a.town ?? a.district ?? a.county;
    return [area, city].filter(Boolean).join(', ') || null;
  } catch (e) {
    console.error('no place name:', e.message);
    return null;
  }
}
