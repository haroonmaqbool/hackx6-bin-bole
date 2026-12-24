// Operator sign-in. Supabase checks the email and password once; after that the server's own signed cookie
// says who is signed in, for 12 hours, and still holds after a restart or a deploy.
// Without the Supabase keys (a laptop run, the tests) nobody has to sign in.
import { createHmac, timingSafeEqual } from 'node:crypto';

const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env;
export const required = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && SUPABASE_SECRET_KEY);
export const HOURS = 12;
// ponytail: signed with the Supabase secret key, so a new key signs everyone out. Its own secret if that matters.
const sign = (text) =>
  createHmac('sha256', SUPABASE_SECRET_KEY ?? '')
    .update(text)
    .digest('base64url');

// The cookie's value: who, until when, and the signature over both.
export function pass(email, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ email, until: now + HOURS * 3600e3 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

// The signed-in operator's email from the request's cookies, or null.
export function operatorOf(cookies, now = Date.now()) {
  if (!required) return null; // no key to sign with, so any pass is made up
  const [body, mac] = cookies?.match(/(?:^|; )op=([\w-]+\.[\w-]+)/)?.[1].split('.') ?? [];
  if (!body) return null;
  const want = Buffer.from(sign(body));
  if (mac.length !== want.length || !timingSafeEqual(Buffer.from(mac), want)) return null;
  const { email, until } = JSON.parse(Buffer.from(body, 'base64url'));
  return until > now && (!known || known.has(email)) ? email : null;
}

// Who has an account now, as Supabase has it, so a removed operator's pass stops working at once, not hours later.
// null until the first list (operators, below): until then, or with Supabase out of reach, the signed pass is enough.
let known = null;

// Supabase checks the password. The email on success, null on a wrong email or password.
export async function signIn(email, password) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ email: String(email ?? ''), password: String(password ?? '') }),
    signal: AbortSignal.timeout(8000),
  });
  if (r.status === 400 || r.status === 401) return null;
  if (!r.ok) throw Error(`sign-in: ${r.status}`);
  const who = (await r.json()).user?.email ?? null;
  if (who) known?.add(who); // an account made in Supabase's own dashboard
  return who;
}

// An invited operator opens the emailed link, which carries a one-time token, and chooses a password.
// The email on success, null if the link has expired or was used.
export async function choosePassword(token, password) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT',
    headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ password: String(password ?? '') }),
    signal: AbortSignal.timeout(8000),
  });
  if (r.status === 401 || r.status === 403) return null;
  if (!r.ok) throw Error((await r.json().catch(() => ({}))).msg ?? `password: ${r.status}`);
  const who = (await r.json()).email ?? null;
  if (who) known?.add(who);
  return who;
}

// --- Operator accounts, with the secret key. A new account works at once: no invite email.
const refused = (message) => Object.assign(Error(message), { status: 400 }); // the asker's mistake, not ours
async function accounts(path, init = {}) {
  if (!required) throw refused('Sign-in is not set up here.');
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_SECRET_KEY,
      authorization: `Bearer ${SUPABASE_SECRET_KEY}`,
      'content-type': 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });
  const body = await r.json().catch(() => ({}));
  const why = body.msg ?? body.message ?? `accounts: ${r.status}`;
  if (!r.ok) throw [400, 404, 422].includes(r.status) ? refused(why) : Error(why); // such as an email already in use
  return body;
}
const brief = ({ id, email, created_at, last_sign_in_at }) => ({
  id,
  email,
  createdAt: created_at,
  lastSignIn: last_sign_in_at ?? null,
});

export async function operators() {
  const { users } = await accounts('?per_page=1000');
  known = new Set(users.map((u) => u.email));
  return users.map(brief).sort((a, b) => a.email.localeCompare(b.email));
}

export async function addOperator(email, password) {
  const user = await accounts('', {
    method: 'POST',
    body: JSON.stringify({ email: String(email ?? '').trim(), password: String(password ?? ''), email_confirm: true }),
  });
  known?.add(user.email);
  return brief(user);
}

// by: who is asking. Nobody removes their own account, so the last one signed in always stays.
export async function removeOperator(id, by) {
  if (!/^[\w-]{36}$/.test(id ?? '')) throw refused('No such operator.');
  const { email } = await accounts(`/${id}`);
  if (email === by) throw refused('You cannot remove your own account.');
  await accounts(`/${id}`, { method: 'DELETE' });
  known?.delete(email);
  return { removed: email };
}
