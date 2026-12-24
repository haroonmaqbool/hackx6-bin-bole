// Who is asking. Operators sign in with an account kept in Supabase; the caller never signs in: their phone
// gets a random key that says nothing about them, and it opens only the call that phone started.
// ponytail: sessions live in memory, like the call. A restart signs everyone out.
import { randomBytes } from 'node:crypto';

const { env } = process;
const HOUR = 3600_000;
const SESSION_MS = 12 * HOUR; // a shift
const MOST_TRIES = 8; // wrong passwords from one address...
const TRIES_MS = HOUR / 4; // ...in this long

const sessions = new Map(); // key: when it ends
const tries = new Map(); // address: times of the wrong passwords

const base = () => env.SUPABASE_URL?.trim().replace(/\/+$/, '');
const key = () => env.SUPABASE_PUBLISHABLE_KEY?.trim();
export const loginReady = () => Boolean(base() && key());

const supabase = (path, body) =>
  fetch(`${base()}/auth/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { apikey: key(), 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });

// Accounts are made by the team only. While anyone could make one, an account proves nothing, so nobody gets in.
// null: Supabase refused the request, which the sign-in itself then reports.
async function signUpClosed() {
  const response = await supabase('settings');
  return response.ok ? (await response.json()).disable_signup === true : null;
}

// Returns { session } or { status, error }. The password goes to Supabase and nowhere else: not kept, not logged.
export async function signIn(email, password, address) {
  if (!loginReady()) return { status: 503, error: 'Sign-in is not set up on this server yet.' };
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password)
    return { status: 400, error: 'Enter your email and password.' };

  const now = Date.now();
  for (const [from, times] of tries) if (now - times.at(-1) > TRIES_MS) tries.delete(from);
  const recent = (tries.get(address) ?? []).filter((time) => now - time < TRIES_MS);
  if (recent.length >= MOST_TRIES) return { status: 429, error: 'Too many tries. Wait 15 minutes and try again.' };
  tries.set(address, [...recent, now]); // counted before the answer, so many at once do not slip through

  // For a failure that was not a wrong password.
  const forgive = () => (recent.length ? tries.set(address, recent) : tries.delete(address));

  let response;
  let answer;
  let closed;
  try {
    [response, closed] = await Promise.all([
      supabase('token?grant_type=password', { email: email.trim(), password }),
      signUpClosed(),
    ]);
    answer = await response.json();
  } catch (e) {
    forgive();
    console.error('sign-in: Supabase did not answer:', e.name);
    return { status: 502, error: 'The sign-in service did not answer. Try again.' };
  }
  if (closed === false) {
    forgive();
    console.error('sign-in: refused, because anyone can sign up in Supabase');
    return { status: 503, error: 'Sign-in is locked: turn off "Allow new users to sign up" in Supabase first.' };
  }
  if (closed && response.ok && answer.access_token) {
    tries.delete(address);
    for (const [old, until] of sessions) if (until < now) sessions.delete(old);
    const session = randomBytes(32).toString('hex');
    sessions.set(session, now + SESSION_MS);
    return { session };
  }
  if (answer.error_code === 'email_not_confirmed')
    return { status: 401, error: 'This account is not confirmed yet. Confirm it in Supabase.' };
  if (response.status === 400) return { status: 401, error: 'Wrong email or password.' };
  forgive();
  console.error(`sign-in: Supabase answered ${response.status} ${answer.error_code ?? ''}`);
  if (response.status === 429) return { status: 429, error: 'Too many sign-ins right now. Try again in a minute.' };
  return { status: 502, error: 'Supabase refused the request. Check the project URL and key on the server.' };
}

export const signOut = (session) => sessions.delete(session);
export const signedIn = (session) => sessions.get(session) > Date.now();

// Said at the start, so the team sees it before an operator does.
export async function checkLogin() {
  if (!loginReady())
    return console.error('login: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are missing: no operator can sign in');
  try {
    const closed = await signUpClosed();
    if (closed === null) console.error('login: Supabase refused the key');
    else if (closed) console.log('login: ready');
    else console.error('login: LOCKED: anyone can sign up. Turn off "Allow new users to sign up" in Supabase');
  } catch (e) {
    console.error('login: Supabase did not answer:', e.name);
  }
}

// --- Cookies: neither can be read by a page's scripts, and other sites cannot send them with a POST.
export const newKey = () => randomBytes(32).toString('hex');
export function cookies(req) {
  const found = {};
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (/^[0-9a-f]{64}$/.test(value)) found[name] = value;
  }
  return { session: found.desk, phone: found.phone };
}
export function cookie(req, name, value, seconds) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
}
export const sessionCookie = (req, session) => cookie(req, 'desk', session ?? '', session ? SESSION_MS / 1000 : 0);
export const phoneCookie = (req, phone) => cookie(req, 'phone', phone, (24 * HOUR) / 1000);

// Behind Azure every request comes from its proxy, which adds the real address last.
export const addressOf = (req) =>
  (req.headers['x-forwarded-for']?.split(',').at(-1).trim() ?? req.socket.remoteAddress ?? '').replace(/:\d+$/, '');
