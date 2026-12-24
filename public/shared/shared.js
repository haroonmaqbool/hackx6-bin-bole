// Shared by the user's page and the operator's page.
const $ = (id) => document.getElementById(id);

// The operator's session is over, or never began.
const toSignIn = () => location.replace(`/login.html?next=${encodeURIComponent(location.pathname)}`);

const post = async (path, body = {}) => {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) toSignIn();
  return response.json();
};

const getConfig = async () => (await fetch('/config')).json();

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// Live updates from the server. handlers: { state(call), say(line) }.
// If the connection drops, the page says so, and the browser keeps retrying by itself.
// role: 'user' on the caller's phone, so the server can tell the operator when that phone is gone.
function connect(handlers, role = '') {
  const events = new EventSource(`/events?role=${role}`);
  events.onerror = () => {
    document.body.classList.add('offline');
    if (events.readyState !== EventSource.CLOSED) return; // the browser is retrying
    // It gives up when the server answers with an error: the server is restarting, or the operator is signed out.
    setTimeout(async () => {
      const signedOut = role !== 'user' && (await fetch('/session').catch(() => null))?.status === 401;
      if (signedOut) toSignIn();
      else connect(handlers, role);
    }, 3000);
  };
  events.onopen = () => document.body.classList.remove('offline');
  for (const [name, handle] of Object.entries(handlers)) {
    events.addEventListener(name, (event) => handle(JSON.parse(event.data)));
  }
}

// --- Motion: short, soft and never in the way of a tap -----------------------

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const SOFT = 'cubic-bezier(0.22, 1, 0.36, 1)';

// Slides an element in softly. Not in silent mode: a moving light can give someone away.
function glide(element, { y = 8, duration = 450, delay = 0 } = {}) {
  if (calm.matches || element.closest('.silent')) return;
  element.animate(
    [
      { opacity: 0, transform: `translateY(${y}px)` },
      { opacity: 1, transform: 'none' },
    ],
    {
      duration,
      delay,
      easing: SOFT,
      fill: 'backwards',
    },
  );
}

// Writes html only when it is different, so nothing flickers or replays on each update from the server.
const written = new WeakMap();
function put(element, html, motion) {
  if (written.get(element) === html) return false;
  written.set(element, html);
  element.innerHTML = html;
  if (motion) glide(element, motion);
  return true;
}
