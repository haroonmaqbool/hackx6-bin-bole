// The demo PIN: keeps strangers from spending the team's voice and AI credits.
// The host types it once on /launch.html, and that browser may open everything. A phone never types it: the code on
// the host's screen lets it in, and only as a caller's phone. Without DEMO_PIN nothing is locked.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { guessGuard } from './guesses.js';

const PIN = process.env.DEMO_PIN?.trim() ?? '';
if (PIN && !/^\d{3,8}$/.test(PIN)) throw Error('DEMO_PIN must be 3 to 8 digits.');
export const required = PIN !== '';
export const LENGTH = PIN.length;

// Signed with a key the server already has, so a restart in the middle of a demo locks nobody out.
// Never with the PIN alone: it is short enough to be worked out from a cookie. A new PIN ends every old cookie.
const { SUPABASE_SECRET_KEY, GEMINI_API_KEY } = process.env;
const KEY = SUPABASE_SECRET_KEY || GEMINI_API_KEY || randomBytes(32);
const sign = (body) => createHmac('sha256', KEY).update(`demo:${PIN}:${body}`).digest('base64url');

const HOURS = { host: 12, phone: 12 }; // a phone scanned for the rehearsal still works in the demo
export function cookie(role, now = Date.now()) {
  const body = `${role}-${now + HOURS[role] * 3600e3}`;
  return `demo=${body}.${sign(body)}; Path=/; Max-Age=${HOURS[role] * 3600}; HttpOnly; SameSite=Lax`;
}

// 'host', 'phone' or null, from the request's cookies.
export function roleOf(cookies, now = Date.now()) {
  const [, body, role, until, mac] = cookies?.match(/(?:^|; )demo=((host|phone)-(\d+))\.([\w-]+)/) ?? [];
  if (!body || until <= now) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  return got.length === want.length && timingSafeEqual(got, want) ? role : null;
}

const guesses = guessGuard();
export const { waitFor } = guesses;
export function check(pin, address, now = Date.now()) {
  if (waitFor(address, now)) return false;
  if (['string', 'number'].includes(typeof pin) && String(pin) === PIN) {
    guesses.forget(address);
    return true;
  }
  guesses.failed(address, now);
  return false;
}

// The code inside the QR: short, so the squares are big enough to scan from a projector. A new one every five
// minutes, and the one before it still works, so nobody scans a code that has just ended.
const FRESH = 5 * 60e3;
let codes = [];
export function joinCode(now = Date.now()) {
  if (!codes[0] || now - codes[0].at >= FRESH)
    codes = [{ code: randomBytes(6).toString('base64url'), at: now }, ...codes.slice(0, 1)];
  return codes[0].code;
}
export const mayJoin = (code, now = Date.now()) => codes.some((c) => c.code === code && now - c.at < 2 * FRESH);
