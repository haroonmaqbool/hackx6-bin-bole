// Guessing the PIN or a password gets slow: five tries, then a minute's wait that doubles with every further mistake,
// up to an hour. Each address is counted on its own, and forgotten after two quiet hours.
const TRIES = 5;
const FORGET_MS = 2 * 3600e3;
const MOST = 10000; // addresses remembered

export function guessGuard() {
  const wrong = new Map(); // by address: { count, until, at }
  // The seconds this address must still wait: 0 when it may try.
  const waitFor = (address, now = Date.now()) =>
    Math.max(0, Math.ceil(((wrong.get(address)?.until ?? 0) - now) / 1000));
  function failed(address, now = Date.now()) {
    const before = wrong.get(address);
    const count = (before && now - before.at < FORGET_MS ? before.count : 0) + 1;
    wrong.delete(address); // so the map stays in order, the longest quiet first
    if (wrong.size >= MOST) wrong.delete(wrong.keys().next().value);
    wrong.set(address, { count, at: now, until: count < TRIES ? 0 : now + Math.min(60, 2 ** (count - TRIES)) * 60e3 });
  }
  const forget = (address) => wrong.delete(address);
  return { waitFor, failed, forget };
}

// Who is asking. A host such as Azure adds the real address last, so a made-up one before it changes nothing.
// The port goes: it is new for every connection. Of an IPv6 address only the network counts: one home has them all.
export function addressOf(req) {
  const given = req.headers['x-forwarded-for']?.split(',').pop().trim() || req.socket.remoteAddress || '';
  const address = given
    .replace(/^\[(.*)\](:\d+)?$/, '$1')
    .replace(/^([\d.]+):\d+$/, '$1')
    .replace(/^::ffff:(?=[\d.]+$)/i, '');
  if (!address.includes(':')) return address;
  const [start, end] = address.toLowerCase().split('::');
  const groups = start ? start.split(':') : [];
  if (end !== undefined) {
    const last = end ? end.split(':') : [];
    while (groups.length + last.length < 8) groups.push('0');
    groups.push(...last);
  }
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':');
}
