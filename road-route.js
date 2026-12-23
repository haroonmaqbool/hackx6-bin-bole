// The simulated ambulance's way along real roads, from the free OSRM service on OpenStreetMap data.
// Only a rough place is sent, to about 100 m: the exact pin is not shared with it.
const SERVICE = 'https://router.project-osrm.org/route/v1/driving';
const TIMEOUT_MS = 5000;
const LONGEST_METRES = 20000; // longer means no sensible road nearby

const rough = ({ lat, lng }) => `${lng.toFixed(3)},${lat.toFixed(3)}`;

// Points from one place to the other: [{ lat, lng }], or null if no route is found.
export async function roadRoute(from, to) {
  try {
    const url = `${SERVICE}/${rough(from)};${rough(to)}?overview=full&geometries=geojson`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const { routes } = await response.json();
    if (!routes?.length || routes[0].distance > LONGEST_METRES) return null;
    return routes[0].geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
  } catch (e) {
    console.error('no road route:', e.message);
    return null;
  }
}
