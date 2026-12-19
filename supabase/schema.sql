-- ============================================================================
-- Chronicle OS — Phase 3 Supabase Schema (Idempotent)
-- Paste into Supabase SQL Editor and click "Run".
-- ============================================================================

-- 1. Public Leaderboard Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  general_level int not null default 1,
  general_exp int not null default 0,
  boost_count int not null default 0,
  season_level int not null default 1,
  season_exp int not null default 0,
  season_id text not null default 'season-1',
  equipped_title text,
  equipped_frame text,
  equipped_name_color text,
  updated_at timestamptz not null default now()
);

-- 2. Private Cloud Save Snapshots (Game State + Study Hub State)
create table if not exists public.user_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  game_state jsonb not null,
  study_hub_state jsonb not null,
  updated_at timestamptz not null default now()
);

-- 3. Leaderboard Performance Indexes
create index if not exists idx_profiles_season_rank
  on public.profiles (season_id, season_level desc, season_exp desc);

create index if not exists idx_profiles_general_rank
  on public.profiles (boost_count desc, general_level desc, general_exp desc);

-- 4. Auto-update updated_at Trigger
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_user_saves_updated_at on public.user_saves;
create trigger trg_user_saves_updated_at
  before update on public.user_saves
  for each row execute function public.handle_updated_at();

-- 5. Table Privileges & Row Level Security (RLS)
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update on table public.user_saves to authenticated;

alter table public.profiles enable row level security;
alter table public.user_saves enable row level security;

-- Profiles: readable by all authenticated users (Leaderboard)
drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles readable by authenticated users"
  on public.profiles
  for select
  to authenticated
  using (true);

-- Profiles: users can only insert their own row
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

-- Profiles: users can only update their own row
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- User saves: users can only read their own save
drop policy if exists "Users can read own save" on public.user_saves;
create policy "Users can read own save"
  on public.user_saves
  for select
  to authenticated
  using (auth.uid() = user_id);

-- User saves: users can only insert their own save
drop policy if exists "Users can insert own save" on public.user_saves;
create policy "Users can insert own save"
  on public.user_saves
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- User saves: users can only update their own save
drop policy if exists "Users can update own save" on public.user_saves;
create policy "Users can update own save"
  on public.user_saves
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
