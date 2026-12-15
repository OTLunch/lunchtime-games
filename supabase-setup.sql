-- =============================================================
-- Lunchtime Games: shared players and stats
--
-- Run this ONCE in the Supabase project that Solitaire and Tank Wars
-- already use:
--   Supabase dashboard -> SQL Editor -> New query -> paste all of
--   this -> Run
--
-- It is safe to run again: it never deletes anything.
-- It doesn't touch Solitaire's own "players" table; it only reads
-- the names from it.
-- =============================================================

-- One row per player
create table if not exists public.lunchtime_players (
    id          bigint generated always as identity primary key,
    name        text not null check (char_length(trim(name)) between 1 and 20),
    joined_at   timestamptz not null default now()
);

-- No duplicate names, ignoring upper/lower case ("Larry" = "larry")
create unique index if not exists lunchtime_players_name_unique
    on public.lunchtime_players (lower(name));

-- One row per player per game. Each game keeps its own numbers in
-- "stats" (for example Lunar Lander's tries and best landing speeds).
create table if not exists public.lunchtime_stats (
    player_id   bigint not null references public.lunchtime_players (id),
    game        text not null check (game ~ '^[a-z0-9-]{1,30}$'),   -- 'lunar-lander', 'tank-wars', ...
    stats       jsonb not null default '{}'::jsonb,
    updated_at  timestamptz not null default now(),
    primary key (player_id, game)
);

-- Who may do what. The games use the public ("anon") key, so these rules
-- are what keeps the data safe: anyone playing can read the scoreboards,
-- add a new player and save stats, but nobody can delete anything.
alter table public.lunchtime_players enable row level security;
alter table public.lunchtime_stats   enable row level security;

grant select, insert on public.lunchtime_players to anon;
grant select, insert, update on public.lunchtime_stats to anon;

drop policy if exists "Anyone can see the players" on public.lunchtime_players;
create policy "Anyone can see the players"
    on public.lunchtime_players for select to anon using (true);

drop policy if exists "Anyone can add a new player" on public.lunchtime_players;
create policy "Anyone can add a new player"
    on public.lunchtime_players for insert to anon with check (true);

drop policy if exists "Anyone can see the stats" on public.lunchtime_stats;
create policy "Anyone can see the stats"
    on public.lunchtime_stats for select to anon using (true);

drop policy if exists "Games can add stats" on public.lunchtime_stats;
create policy "Games can add stats"
    on public.lunchtime_stats for insert to anon with check (true);

drop policy if exists "Games can update stats" on public.lunchtime_stats;
create policy "Games can update stats"
    on public.lunchtime_stats for update to anon using (true) with check (true);

-- Bring Solitaire's players across, so they can pick their name in the
-- hub. (Names already on the list, in any upper/lower case, are skipped.)
insert into public.lunchtime_players (name)
select distinct on (lower(name)) name
from public.players
where char_length(trim(name)) between 1 and 20
order by lower(name), id
on conflict ((lower(name))) do nothing;

-- Show the result
select count(*) as lunchtime_players from public.lunchtime_players;
