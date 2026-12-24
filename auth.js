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
  const [body, mac] = cookies?.match(/(?:^|; )op=([\w-]+\.[\w-]+)/)?.[1].split('.') ?? [];
  if (!body) return null;
  const want = Buffer.from(sign(body));
  if (mac.length !== want.length || !timingSafeEqual(Buffer.from(mac), want)) return null;
  const { email, until } = JSON.parse(Buffer.from(body, 'base64url'));
  return until > now ? email : null;
}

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
  return (await r.json()).user?.email ?? null;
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
  return (await r.json()).email ?? null;
}
