// Loaded before server.js while filming: no paid service is ever asked. Only the free map services the app
// normally uses (road route and area name, for a rough public place) get through.
const ALLOWED = ['router.project-osrm.org', 'nominatim.openstreetmap.org'];
const real = globalThis.fetch;
globalThis.fetch = (url, options) => {
  const { hostname } = new URL(typeof url === 'string' ? url : url.url ?? url);
  return ALLOWED.includes(hostname) ? real(url, options) : Promise.reject(new Error(`blocked while filming: ${hostname}`));
};
