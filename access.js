// Who may open which address. Every address the server answers is listed here: one that is not listed does not exist,
// and a page that is not listed needs an operator's account. So a new route is closed until someone decides who it is for.
//   anyone:  no PIN and no sign-in
//   caller:  a phone that scanned the code on the host's screen
//   staff:   the demo's host (the PIN) or a signed-in operator
//   account: a signed-in operator only, where operators have accounts (auth.js)
const PAGES = {
  'public/dashboard/home.html': 'anyone',
  'public/dashboard/launch.html': 'anyone',
  'public/operator/login.html': 'anyone',
  'public/user/user.html': 'caller',
  'public/demo.html': 'caller', // the phone and the desk side by side: its desk half asks for the PIN or a sign-in
  'public/user/family.html': 'caller', // the family opens it by its link (below)
  'public/operator/operator.html': 'staff',
  'public/operator/crew.html': 'staff',
  'public/dashboard/proof.html': 'staff', // the call on the desk
  'public/dashboard/admin.html': 'account', // every call
};
export const ROUTES = {
  'GET /launch': 'anyone', // only the host gets the code from it
  'POST /pin': 'anyone',
  'POST /login': 'anyone',
  'GET /logout': 'anyone',

  // Someone in an emergency never signs in. Each of these reaches the phone's own call and no other.
  'GET /config': 'caller',
  'POST /start': 'caller',
  'POST /tap': 'caller',
  'POST /skip': 'caller',
  'POST /read': 'caller',
  'POST /reply': 'caller',
  'POST /flag': 'caller',
  'POST /location': 'caller',
  'POST /scanning': 'caller',
  'POST /alive': 'caller',
  'POST /here': 'caller',
  'POST /heard': 'caller',
  'POST /fell': 'caller',
  'POST /photo': 'caller',
  'POST /look': 'caller',

  'POST /accept': 'staff',
  'POST /beat': 'staff',
  'POST /retell': 'staff',
  'POST /pick': 'staff',
  'POST /ask': 'staff',
  'POST /suggestion': 'staff',
  'POST /talk': 'staff',
  'POST /decision': 'staff',
  'POST /outdated': 'staff',
  'POST /told': 'staff',
  'POST /noted': 'staff',
  'POST /reset': 'staff',
  'POST /resolve': 'staff',
  'POST /voice': 'staff',
  'POST /mode': 'staff',
  'GET /speech-token': 'staff',
  'GET /handover': 'staff',

  'GET /dashboard/activity': 'account',
  'GET /dashboard/call': 'account',
  'GET /dashboard/operators': 'account',
  'POST /dashboard/operators': 'account',
  'POST /dashboard/operators/remove': 'account',
};

// The level an address needs, or null if there is no such address.
// file: what findFile in server.js found for it. asUser: the live updates are asked for by a caller's phone.
export function levelOf(method, pathname, { file = null, asUser = false } = {}) {
  if (file) {
    if (method !== 'GET' && method !== 'HEAD') return null;
    // Empty pages: server.js checks the link's key for its one call.
    if (pathname.startsWith('/crew/') || pathname.startsWith('/family/')) return 'anyone';
    return file.endsWith('.html') ? (PAGES[file] ?? 'account') : 'anyone'; // scripts, styles and pictures hold no call
  }
  if (method === 'GET' && /^\/join\/[\w-]{1,32}$/.test(pathname)) return 'anyone'; // the code in it is the key
  if (method === 'GET' && /^\/photo\/[0-9a-f-]{36}\.jpg$/.test(pathname)) return 'caller';
  if (method === 'GET' && pathname === '/events') return asUser ? 'caller' : 'staff';
  const route = `${method} ${pathname}`;
  return Object.hasOwn(ROUTES, route) ? ROUTES[route] : null;
}

// operator: signed in with an account. role: 'host' or 'phone' by the PIN (pin.js), or null.
// locks: which of the two are set up here. With neither, as on a laptop, everything is open.
export function mayOpen(level, { operator, role }, locks) {
  const staff = Boolean(operator) || role === 'host' || (!locks.pin && !locks.accounts);
  if (level === 'anyone') return true;
  if (level === 'caller') return staff || role === 'phone' || !locks.pin;
  if (level === 'staff') return staff;
  return Boolean(operator) || (staff && !locks.accounts);
}

// Another website may not use this browser's cookies to press a button here. Browsers say where a request comes from;
// anything without that header is no browser, and holds no one's cookies.
export const fromElsewhere = (headers) => !['same-origin', 'none', undefined].includes(headers['sec-fetch-site']);

// On every answer. Only this site may put its pages in a frame, so nobody can lay a hidden desk over their own buttons.
export const SAFE_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
  'referrer-policy': 'strict-origin-when-cross-origin', // the map's pictures need to know the site, not the page
  'content-security-policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
};
