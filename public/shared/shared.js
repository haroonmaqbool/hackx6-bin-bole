// Shared by the user's page and the operator's page.
const $ = (id) => document.getElementById(id);

// Who this phone is, for a browser that keeps no cookies. Unused where the cookie works.
let phoneId;
const asPhone = (headers = {}) => (phoneId ? { ...headers, 'x-phone': phoneId } : headers);

const post = async (path, body = {}) => {
  const response = await fetch(path, {
    method: 'POST',
    headers: asPhone({ 'content-type': 'application/json' }),
    body: JSON.stringify(body),
  });
  return response.json();
};

// What the caller taps must arrive, even when the signal drops for a while: it is sent again until it does.
// key: a newer tap for the same thing takes the place of one still waiting. type: for a body that is not JSON.
// Everything sent this way may arrive twice without harm.
const RETRY_MS = 1500;
const waitingToSend = new Map(); // by key: the newest one
let onSignalBack; // user.js: the live updates may need a new connection too
async function deliver(path, body = {}, { key = path, type } = {}) {
  const mine = {};
  waitingToSend.set(key, mine);
  for (let failed = false; ; failed = true) {
    try {
      await fetch(path, {
        method: 'POST',
        headers: asPhone({ 'content-type': type ?? 'application/json' }),
        body: type ? body : JSON.stringify(body),
        signal: AbortSignal.timeout?.(20000), // the server may be making a voice clip before it answers
      });
      if (waitingToSend.get(key) === mine) waitingToSend.delete(key);
      if (failed) onSignalBack?.();
      return;
    } catch {
      if (waitingToSend.get(key) !== mine) return;
      document.body.classList.add('offline');
      await new Promise((next) => setTimeout(next, RETRY_MS));
      if (waitingToSend.get(key) !== mine) return; // replaced, or no longer wanted
    }
  }
}
// The call ended, or the caller went back: nothing old may be sent into the next one.
const forgetUnsent = () => waitingToSend.clear();

const getConfig = async () => {
  const config = await (await fetch('/config')).json();
  phoneId = config.phone;
  return config;
};

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// Live updates from the server. handlers: { state(call), say(line) }.
// If the connection drops, the page says so, and the browser keeps retrying by itself.
// role: 'user' on the caller's phone, so the server can tell the operator when that phone is gone.
function connect(handlers, role = '') {
  const events = new EventSource(`/events?role=${role}${role && phoneId ? `&phone=${phoneId}` : ''}`);
  events.onerror = () => document.body.classList.add('offline');
  events.onopen = () => document.body.classList.remove('offline');
  for (const [name, handle] of Object.entries(handlers)) {
    events.addEventListener(name, (event) => handle(JSON.parse(event.data)));
  }
  return events;
}

// Writes html only when it is different, so nothing flickers or replays on each update from the server.
const written = new WeakMap();
function put(element, html, motion) {
  if (written.get(element) === html) return false;
  written.set(element, html);
  element.innerHTML = html;
  if (motion && html) glide(element, motion);
  return true;
}

// Keep existing facts still when a new answer arrives. Urgent facts appear at full contrast immediately.
function putFacts(element, html) {
  if (written.get(element) === html) return;
  const previous = new Set([...element.children].map((cell) => cell.textContent));
  put(element, html);
  for (const cell of element.children) {
    if (!previous.has(cell.textContent) && !cell.matches('.urgent')) glide(cell, { y: 4 });
  }
}
