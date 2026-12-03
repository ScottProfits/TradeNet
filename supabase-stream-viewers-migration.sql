-- Run in the Supabase SQL editor. Tracks WHO is watching each live stream so
-- the broadcaster can see their viewers (viewer_count alone is just a number).
-- A viewer's last_seen_at is refreshed each time their player polls (~5s);
-- rows older than ~60s are treated as gone.

create table if not exists public.stream_viewers (
  stream_id uuid not null references public.channel_streams(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  joined_at timestamp with time zone not null default now(),
  last_seen_at timestamp with time zone not null default now(),
  primary key (stream_id, user_id)
);
create index if not exists stream_viewers_seen_idx
  on public.stream_viewers (stream_id, last_seen_at);

-- Server-only (supabaseAdmin); no client policies.
alter table public.stream_viewers enable row level security;
