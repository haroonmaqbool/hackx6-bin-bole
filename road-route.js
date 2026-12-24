// The simulated ambulance's way along real roads, from the free OSRM service on OpenStreetMap data.
// Only a rough place is sent, to about 100 m: the exact pin is not shared with it.
const SERVICE = 'https://router.project-osrm.org/route/v1/driving';
const TIMEOUT_MS = 5000;
const LONGEST_METRES = 20000; // longer means no sensible road nearby

const FARTHEST_END_METRES = 1000; // the service moves a place to its nearest road, however far that is

// Close enough over a city, where the ground is nearly flat.
const metres = (a, b) => 111195 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));

const rough = ({ lat, lng }) => `${lng.toFixed(3)},${lat.toFixed(3)}`;

// Points from one place to the other: [{ lat, lng }], or null if no route is found.
export async function roadRoute(from, to) {
  try {
    const url = `${SERVICE}/${rough(from)};${rough(to)}?overview=full&geometries=geojson`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const { routes } = await response.json();
    if (!routes?.length || routes[0].distance > LONGEST_METRES) return null;
    const route = routes[0].geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    return metres(route.at(-1), to) <= FARTHEST_END_METRES ? route : null;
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
