-- GGC Member-Member: schema for tournament, scoring, and pari-mutuel betting.
-- Run this in the Supabase SQL editor on a fresh project.

create extension if not exists "pgcrypto";

-- ============================================================================
-- USERS / PROFILES
-- Auth lives in auth.users (Supabase). We mirror a profile row keyed by it.
-- ============================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- EVENTS
-- A tournament. Holds the 4 rounds inside it.
-- ============================================================================
create table public.events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  date date,
  status text not null default 'setup'
    check (status in ('setup','open','live','final','cancelled')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- ============================================================================
-- PLAYERS
-- Course handicap is a 9-hole figure (since all rounds are 9 holes).
-- Belongs to an event so the same person can play multiple events at
-- different handicaps over time.
-- ============================================================================
create table public.players (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  course_handicap_9 numeric(4,1) not null default 0,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- TEAMS
-- 2-man teams in an event.
-- ============================================================================
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  name text not null,
  player1_id uuid not null references public.players(id),
  player2_id uuid not null references public.players(id),
  created_at timestamptz not null default now(),
  unique (event_id, name),
  check (player1_id <> player2_id)
);

-- ============================================================================
-- ROUNDS
-- 4 rounds per event, one per format. Course par and hole pars stored
-- as JSON for flexibility (front 9 vs back 9 differences, etc).
-- format encodes the scoring + handicap-percent rules in lib/scoring.ts.
-- ============================================================================
create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  round_number int not null check (round_number between 1 and 4),
  format text not null
    check (format in ('scramble','modified_alt_shot','best_ball','total_score')),
  tees text not null check (tees in ('white','blue','red','gold','black')),
  -- Hole pars and stroke index, e.g. {"par":[4,3,5,4,4,3,4,5,4],"si":[5,9,1,7,3,15,11,17,13]}
  holes jsonb not null default
    '{"par":[4,4,4,4,4,4,4,4,4],"si":[1,2,3,4,5,6,7,8,9]}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending','live','final')),
  -- Locks betting markets for this round when set.
  locked_at timestamptz,
  unique (event_id, round_number)
);

-- ============================================================================
-- SCORES
-- One row per (team, round, hole). Gross strokes (no handicap applied yet).
-- The scoring engine reads these + handicap rules to compute net per hole,
-- round totals, and points awarded.
-- ============================================================================
create table public.scores (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  hole int not null check (hole between 1 and 9),
  strokes int check (strokes is null or strokes between 1 and 15),
  -- For best_ball / total_score we need each player's individual gross too.
  player1_strokes int check (player1_strokes is null or player1_strokes between 1 and 15),
  player2_strokes int check (player2_strokes is null or player2_strokes between 1 and 15),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  unique (round_id, team_id, hole)
);

create index on public.scores (round_id);
create index on public.scores (team_id);

-- ============================================================================
-- BET MARKETS
-- A bettable market: overall winner, round winner, H2H, top-3.
-- - market_type drives the settlement rule.
-- - selections (the legs you can bet on) are stored in bet_options.
-- - opens_at / closes_at control when bets are accepted.
-- - status: open -> closed -> settled. We never delete settled markets.
-- ============================================================================
create table public.bet_markets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  market_type text not null
    check (market_type in ('overall_winner','round_winner','head_to_head','top_three')),
  -- Required for round_winner markets, null otherwise.
  round_id uuid references public.rounds(id) on delete cascade,
  name text not null,
  status text not null default 'open'
    check (status in ('open','closed','settled','void')),
  -- Track which option(s) won so settlement is auditable.
  winning_option_ids uuid[] not null default '{}',
  -- Total wagered across all options. Maintained in app code.
  total_pool_cents bigint not null default 0,
  -- Operator take. 0 = pure pari-mutuel. We default to 0 (just for the club).
  rake_bps int not null default 0 check (rake_bps between 0 and 2000),
  opens_at timestamptz,
  closes_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz not null default now()
);

create index on public.bet_markets (event_id);

-- ============================================================================
-- BET OPTIONS
-- The legs of a market. For an "overall winner" market, one row per team.
-- For a head-to-head, two rows (team A vs team B).
-- For top-3, one row per team (multi-winner: top 3 marked as winners).
-- ============================================================================
create table public.bet_options (
  id uuid primary key default gen_random_uuid(),
  market_id uuid not null references public.bet_markets(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  label text not null,
  pool_cents bigint not null default 0,
  created_at timestamptz not null default now()
);

create index on public.bet_options (market_id);

-- ============================================================================
-- BETS
-- A user's stake on a single bet_option.
-- amount_cents: how much they wagered (in cents to avoid float math).
-- payout_cents: filled in at settlement. NULL until then.
-- status mirrors the market lifecycle: pending -> won/lost/void.
-- ============================================================================
create table public.bets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  market_id uuid not null references public.bet_markets(id) on delete cascade,
  option_id uuid not null references public.bet_options(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  -- Snapshot of pool sizes at bet placement (for transparency in UI history).
  pool_at_bet_cents bigint not null default 0,
  option_pool_at_bet_cents bigint not null default 0,
  status text not null default 'pending'
    check (status in ('pending','won','lost','void')),
  payout_cents bigint,
  placed_at timestamptz not null default now(),
  settled_at timestamptz
);

create index on public.bets (user_id);
create index on public.bets (market_id);
create index on public.bets (option_id);

-- ============================================================================
-- ROW LEVEL SECURITY
-- Public read for nearly everything (this is a fun club app, not a casino).
-- Writes constrained: only admins for event/team/score/market edits;
-- users can only insert their own bets and read their own profile.
-- ============================================================================
alter table public.profiles      enable row level security;
alter table public.events        enable row level security;
alter table public.players       enable row level security;
alter table public.teams         enable row level security;
alter table public.rounds        enable row level security;
alter table public.scores        enable row level security;
alter table public.bet_markets   enable row level security;
alter table public.bet_options   enable row level security;
alter table public.bets          enable row level security;

-- Profiles: everyone can read; user can update their own; auto-insert via trigger.
create policy "profiles read"   on public.profiles for select using (true);
create policy "profiles self update" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- Events / players / teams / rounds / scores / markets / options: public read.
create policy "events read"  on public.events       for select using (true);
create policy "players read" on public.players      for select using (true);
create policy "teams read"   on public.teams        for select using (true);
create policy "rounds read"  on public.rounds       for select using (true);
create policy "scores read"  on public.scores       for select using (true);
create policy "markets read" on public.bet_markets  for select using (true);
create policy "options read" on public.bet_options  for select using (true);

-- Admin write helper.
create or replace function public.is_admin() returns boolean
  language sql stable security definer set search_path = public as $$
    select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
  $$;

create policy "events admin write"  on public.events       for all using (public.is_admin()) with check (public.is_admin());
create policy "players admin write" on public.players      for all using (public.is_admin()) with check (public.is_admin());
create policy "teams admin write"   on public.teams        for all using (public.is_admin()) with check (public.is_admin());
create policy "rounds admin write"  on public.rounds       for all using (public.is_admin()) with check (public.is_admin());
create policy "markets admin write" on public.bet_markets  for all using (public.is_admin()) with check (public.is_admin());
create policy "options admin write" on public.bet_options  for all using (public.is_admin()) with check (public.is_admin());

-- Scores: admin OR self-report by a player on the team. For now allow any
-- signed-in user to write; the app's "Both (admin can override)" UI gates
-- which team you can report for, and admins can edit anything.
create policy "scores authed write" on public.scores
  for all using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- Bets: users insert/read their own; admins read all.
create policy "bets self read"   on public.bets for select using (auth.uid() = user_id or public.is_admin());
create policy "bets self insert" on public.bets for insert with check (auth.uid() = user_id);
create policy "bets admin update" on public.bets for update using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- PROFILE BOOTSTRAP
-- When a new auth.users row appears, create a matching profile.
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================================
-- RPC: place_bet
-- Atomically: insert bet row + bump option pool + bump market pool.
-- Authenticated users only. Refuses if market is not 'open'.
-- ============================================================================
create or replace function public.place_bet(
  p_option_id uuid,
  p_amount_cents bigint
) returns uuid
  language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_market_id uuid;
  v_market_status text;
  v_market_pool bigint;
  v_option_pool bigint;
  v_bet_id uuid;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = 'P0001';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'amount must be positive';
  end if;

  -- Lock the option row to serialize concurrent pool updates.
  select market_id, pool_cents into v_market_id, v_option_pool
    from public.bet_options where id = p_option_id for update;
  if v_market_id is null then
    raise exception 'option not found';
  end if;

  select status, total_pool_cents into v_market_status, v_market_pool
    from public.bet_markets where id = v_market_id for update;
  if v_market_status <> 'open' then
    raise exception 'market is %', v_market_status;
  end if;

  insert into public.bets (
    user_id, market_id, option_id, amount_cents,
    pool_at_bet_cents, option_pool_at_bet_cents
  ) values (
    v_user, v_market_id, p_option_id, p_amount_cents,
    v_market_pool, v_option_pool
  ) returning id into v_bet_id;

  update public.bet_options
    set pool_cents = pool_cents + p_amount_cents
    where id = p_option_id;
  update public.bet_markets
    set total_pool_cents = total_pool_cents + p_amount_cents
    where id = v_market_id;

  return v_bet_id;
end;
$$;

grant execute on function public.place_bet(uuid, bigint) to authenticated;

-- ============================================================================
-- REALTIME
-- Enable realtime broadcast on tables the leaderboard / odds depend on.
-- ============================================================================
alter publication supabase_realtime add table public.scores;
alter publication supabase_realtime add table public.bets;
alter publication supabase_realtime add table public.bet_options;
alter publication supabase_realtime add table public.bet_markets;
alter publication supabase_realtime add table public.rounds;
