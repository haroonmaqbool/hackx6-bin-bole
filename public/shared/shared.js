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
