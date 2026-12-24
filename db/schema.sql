-- Bin Bole's database (Supabase). Run once in the SQL editor of the project.
-- Only the server reads and writes it, with the secret key. Row level security is on and no policy
-- lets the public keys in, so a browser holding the publishable key sees nothing.

-- One row per call that has ended: what the dashboard shows, plus what was said, for review.
create table if not exists public.calls (
  id uuid primary key,
  started_at timestamptz not null,
  answered_at timestamptz,
  ended_at timestamptz not null default now(),
  status text not null,                -- approved, rejected or ended
  emergency_type text,
  point double precision[],            -- [lat, lng] rounded to about 1 km, as the dashboard shows it
  flags int not null default 0,        -- other people marked on the map
  facts jsonb not null default '{}',   -- what the user confirmed: floor, people, injured...
  log jsonb not null default '[]',     -- the call as the operator's log shows it: [{ who, text }]
  operator text                        -- email of the operator who accepted it
);
alter table public.calls enable row level security;
create index if not exists calls_started_at on public.calls (started_at desc);
