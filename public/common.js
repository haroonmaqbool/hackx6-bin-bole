// Shared by the user's page and the operator's page.
const $ = (id) => document.getElementById(id);

const post = async (path, body = {}) => {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return response.json();
};

const getConfig = async () => (await fetch('/config')).json();

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// Live updates from the server. handlers: { state(call), say(line) }.
// If the connection drops, the page says so, and the browser keeps retrying by itself.
function connect(handlers) {
  const events = new EventSource('/events');
  events.onerror = () => document.body.classList.add('offline');
  events.onopen = () => document.body.classList.remove('offline');
  for (const [name, handle] of Object.entries(handlers)) {
    events.addEventListener(name, (event) => handle(JSON.parse(event.data)));
  }
  return events;
}
