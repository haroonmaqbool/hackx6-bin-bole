// Ended calls are kept in Supabase (db/schema.sql), so the dashboard's history survives a restart or a deploy.
// Only the server talks to it, with the secret key. Without the keys (a laptop run, the tests) nothing is kept.
const { SUPABASE_URL, SUPABASE_SECRET_KEY: KEY } = process.env;
export const keeping = Boolean(SUPABASE_URL && KEY);

async function rest(path, init = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw Error(`supabase ${path.split('?')[0]}: ${r.status} ${await r.text()}`);
  return r;
}

// Saved twice (a second press of End call): the row is replaced, not doubled.
export async function saveCall(row) {
  if (keeping)
    await rest('calls', {
      method: 'POST',
      body: JSON.stringify(row),
      headers: { prefer: 'resolution=merge-duplicates' },
    });
}

// The latest ended calls, newest first, in the shape the dashboard reads (times in ms).
export async function recentCalls(limit = 100) {
  if (!keeping) return [];
  const columns = 'id,started_at,answered_at,ended_at,status,emergency_type,point,flags,operator,facts,log';
  const rows = await (await rest(`calls?select=${columns}&order=started_at.desc&limit=${limit}`)).json();
  const ms = (t) => (t ? Date.parse(t) : null);
  return rows.map((r) => ({
    id: r.id,
    startedAt: ms(r.started_at),
    answeredAt: ms(r.answered_at),
    endedAt: ms(r.ended_at),
    status: r.status,
    type: r.emergency_type,
    point: r.point,
    flags: r.flags,
    operator: r.operator,
    facts: r.facts ?? {},
    log: r.log ?? [],
  }));
}
