// Loaded before the server in edge-cases.test.js: nothing is sent to a real service, a slow voice can be had on
// purpose, and waits of 15 s or more pass 20 times faster.
const wait = globalThis.setTimeout;
globalThis.setTimeout = (act, ms, ...rest) => wait(act, ms >= 15000 ? ms / 20 : ms, ...rest);

globalThis.fetch = async (url, init = {}) => {
  const address = String(url);
  if (address.includes('tts.speech')) {
    const slow = process.env.SLOW_VOICE && init.body.includes(process.env.SLOW_VOICE);
    await new Promise((done) => wait(done, slow ? 800 : 10));
    return new Response('clip');
  }
  if (address.includes('project-osrm')) {
    const ends = address.match(/driving\/([^?]+)/)[1].split(';');
    const coordinates = ends.map((end) => end.split(',').map(Number));
    return Response.json({ routes: [{ distance: 3000, geometry: { coordinates } }] });
  }
  // The AI's plan for what the operator typed, when a test gives one (FAKE_PLAN, as JSON).
  if (address.includes('generativelanguage') && process.env.FAKE_PLAN && init.body.includes('The operator just said'))
    return Response.json({ candidates: [{ content: { parts: [{ text: process.env.FAKE_PLAN }] } }] });
  throw new Error('no such service in the tests');
};
