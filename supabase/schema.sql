-- ============================================================================
-- Levelia Focus — Complete Production Supabase Schema (Idempotent)
-- Includes Cloud Sync/Auth + Exclusive Roles, Auto-Owner Trigger,
-- reset_nonce, Awarded Seasons, Privileged Field Guard & Owner-only RPCs.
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
  season_leaderboard_exp int not null default 0,
  monthly_general_exp int not null default 0,
  monthly_period_id text not null default to_char(now() at time zone 'UTC', 'YYYY-MM'),
  yearly_general_exp int not null default 0,
  yearly_period_id text not null default to_char(now() at time zone 'UTC', 'YYYY'),
  equipped_title text,
  equipped_frame text,
  equipped_name_color text,
  role text not null default 'user' check (role in ('owner', 'admin', 'user')),
  is_promoter boolean not null default false,
  is_first_trial boolean not null default false,
  top3_finishes int not null default 0 check (top3_finishes >= 0),
  reset_nonce int not null default 0 check (reset_nonce >= 0),
  updated_at timestamptz not null default now()
);

-- Ensure columns exist on older installations
alter table public.profiles
  add column if not exists role text not null default 'user',
  add column if not exists is_promoter boolean not null default false,
  add column if not exists is_first_trial boolean not null default false,
  add column if not exists top3_finishes int not null default 0,
  add column if not exists reset_nonce int not null default 0,
  add column if not exists season_leaderboard_exp int not null default 0,
  add column if not exists monthly_general_exp int not null default 0,
  add column if not exists monthly_period_id text not null default to_char(now() at time zone 'UTC', 'YYYY-MM'),
  add column if not exists yearly_general_exp int not null default 0,
  add column if not exists yearly_period_id text not null default to_char(now() at time zone 'UTC', 'YYYY');

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('owner', 'admin', 'user'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_top3_nonneg'
  ) then
    alter table public.profiles
      add constraint profiles_top3_nonneg check (top3_finishes >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_reset_nonce_nonneg'
  ) then
    alter table public.profiles
      add constraint profiles_reset_nonce_nonneg check (reset_nonce >= 0);
  end if;
end $$;

-- 2. Private Cloud Save Snapshots (Game State + Study Hub State)
create table if not exists public.user_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  game_state jsonb not null,
  study_hub_state jsonb not null,
  updated_at timestamptz not null default now()
);

-- 3. Weekly Season Award Guard Table (prevents awarding same season twice)
create table if not exists public.awarded_seasons (
  season_id text primary key,
  awarded_by uuid references auth.users(id) on delete set null,
  winners jsonb not null default '[]'::jsonb,
  awarded_at timestamptz not null default now()
);

-- 3b. Global App Settings (First Trial registration window, etc.)
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (key, value)
values ('first_trial_open', 'true'::jsonb)
on conflict (key) do nothing;

-- 4. Leaderboard Performance Indexes
create index if not exists idx_profiles_season_rank
  on public.profiles (season_id, season_level desc, season_exp desc);

create index if not exists idx_profiles_general_rank
  on public.profiles (boost_count desc, general_level desc, general_exp desc);

-- 5. Auto-update updated_at Trigger
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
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

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at
  before update on public.app_settings
  for each row execute function public.handle_updated_at();

-- 6. Guard Trigger: Normal users CANNOT alter role, is_promoter, is_first_trial, top3_finishes, or reset_nonce
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
begin
  if current_setting('app.bypass_profile_guard', true) = 'true'
     or current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Auto-assign Owner role exclusively when HamzaElsheikh registers fresh
    if lower(trim(new.username)) = 'hamzaelsheikh' then
      new.role := 'owner';
    else
      new.role := 'user';
    end if;

    -- New sign-ups claim First Trial via Rewards Inbox gift instead of silent unlock
    new.is_first_trial := false;
    new.is_promoter := false;
    new.top3_finishes := 0;
    new.reset_nonce := 0;
  elsif tg_op = 'UPDATE' then
    new.role := old.role;
    new.is_promoter := old.is_promoter;
    new.is_first_trial := old.is_first_trial;
    new.top3_finishes := old.top3_finishes;
    new.reset_nonce := old.reset_nonce;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before insert or update on public.profiles
  for each row execute function public.protect_profile_privileged_fields();

-- 7. Table Privileges & Row Level Security (RLS)
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update on table public.user_saves to authenticated;
grant select on table public.awarded_seasons to authenticated;
grant select on table public.app_settings to authenticated, anon;

alter table public.profiles enable row level security;
alter table public.user_saves enable row level security;
alter table public.awarded_seasons enable row level security;
alter table public.app_settings enable row level security;

-- Profiles RLS
drop policy if exists "Profiles readable by authenticated users" on public.profiles;
create policy "Profiles readable by authenticated users"
  on public.profiles
  for select
  to authenticated
  using (true);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- User saves RLS
drop policy if exists "Users can read own save" on public.user_saves;
create policy "Users can read own save"
  on public.user_saves
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own save" on public.user_saves;
create policy "Users can insert own save"
  on public.user_saves
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own save" on public.user_saves;
create policy "Users can update own save"
  on public.user_saves
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Awarded seasons RLS (read-only for authenticated users)
drop policy if exists "Awarded seasons readable by authenticated users" on public.awarded_seasons;
create policy "Awarded seasons readable by authenticated users"
  on public.awarded_seasons
  for select
  to authenticated
  using (true);

-- App settings RLS (read-only for clients)
drop policy if exists "App settings readable by everyone" on public.app_settings;
create policy "App settings readable by everyone"
  on public.app_settings
  for select
  to authenticated, anon
  using (true);

-- 8. Secure Owner-Only SECURITY DEFINER RPCs
create or replace function public.owner_set_first_trial_open(
  is_open boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  insert into public.app_settings (key, value, updated_at)
  values ('first_trial_open', to_jsonb(coalesce(is_open, false)), now())
  on conflict (key) do update set
    value = excluded.value,
    updated_at = now();

  return jsonb_build_object(
    'key', 'first_trial_open',
    'is_open', coalesce(is_open, false)
  );
end;
$$;

drop function if exists public.owner_set_user_badges(uuid, text, boolean, int);

create or replace function public.owner_set_user_badges(
  target_user_id uuid,
  new_role text,
  new_is_promoter boolean,
  new_top3_finishes int,
  new_is_first_trial boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_updated public.profiles%rowtype;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  if new_role not in ('owner', 'admin', 'user') then
    raise exception 'Invalid role: must be owner, admin, or user.';
  end if;

  if new_top3_finishes is null or new_top3_finishes < 0 then
    raise exception 'Invalid top3_finishes: must be >= 0.';
  end if;

  if target_user_id = auth.uid() and new_role <> 'owner' then
    raise exception 'Owner cannot revoke their own owner role.';
  end if;

  perform set_config('app.bypass_profile_guard', 'true', true);

  update public.profiles
  set
    role = new_role,
    is_promoter = coalesce(new_is_promoter, false),
    top3_finishes = new_top3_finishes,
    is_first_trial = coalesce(new_is_first_trial, is_first_trial),
    updated_at = now()
  where id = target_user_id
  returning * into v_updated;

  if not found then
    raise exception 'Target user profile not found.';
  end if;

  return to_jsonb(v_updated);
end;
$$;

create or replace function public.owner_award_current_season_top3(
  p_season_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_season_id text;
  v_winners jsonb := '[]'::jsonb;
  v_row record;
  v_rank int := 0;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  v_season_id := coalesce(
    nullif(trim(p_season_id), ''),
    to_char(now() at time zone 'UTC', 'IYYY-"W"IW')
  );

  if exists (
    select 1 from public.awarded_seasons a where a.season_id = v_season_id
  ) then
    raise exception 'Season % has already been awarded.', v_season_id;
  end if;

  perform set_config('app.bypass_profile_guard', 'true', true);

  for v_row in
    select p.id, p.username, p.season_level, p.season_exp, p.top3_finishes
    from public.profiles p
    where p.season_id = v_season_id
    order by p.season_level desc, p.season_exp desc, p.updated_at asc
    limit 3
  loop
    v_rank := v_rank + 1;

    update public.profiles
    set
      top3_finishes = top3_finishes + 1,
      updated_at = now()
    where id = v_row.id;

    v_winners := v_winners || jsonb_build_array(
      jsonb_build_object(
        'rank', v_rank,
        'user_id', v_row.id,
        'username', v_row.username,
        'season_level', v_row.season_level,
        'season_exp', v_row.season_exp,
        'new_top3_finishes', v_row.top3_finishes + 1
      )
    );
  end loop;

  if jsonb_array_length(v_winners) = 0 then
    raise exception 'No players found in season % to award.', v_season_id;
  end if;

  insert into public.awarded_seasons (season_id, awarded_by, winners, awarded_at)
  values (v_season_id, auth.uid(), v_winners, now());

  return jsonb_build_object(
    'season_id', v_season_id,
    'winners', v_winners
  );
end;
$$;

create or replace function public.owner_reset_user(
  target_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  v_today text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD');
  v_season_id text := to_char(now() at time zone 'UTC', 'IYYY-"W"IW');
  v_username text;
  v_new_nonce int;
  v_game_state jsonb;
  v_study_state jsonb;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  select p.username into v_username
  from public.profiles p
  where p.id = target_user_id;

  if v_username is null then
    raise exception 'Target user profile not found.';
  end if;

  perform set_config('app.bypass_profile_guard', 'true', true);

  update public.profiles
  set
    general_level = 1,
    general_exp = 0,
    boost_count = 0,
    season_level = 1,
    season_exp = 0,
    season_id = v_season_id,
    equipped_title = null,
    equipped_frame = null,
    equipped_name_color = null,
    reset_nonce = reset_nonce + 1,
    updated_at = now()
  where id = target_user_id
  returning reset_nonce into v_new_nonce;

  v_game_state := jsonb_build_object(
    'version', 1,
    'profile', jsonb_build_object('username', v_username, 'createdAt', v_now_ms),
    'general', jsonb_build_object('level', 1, 'exp', 0, 'boost', 0, 'allTimeExp', 0),
    'season', jsonb_build_object('number', 1, 'level', 1, 'exp', 0, 'totalExp', 0, 'startTimestamp', v_now_ms),
    'bankedMinutes', 0,
    'streaks', jsonb_build_object(
      'pomodoro', jsonb_build_object('current', 0, 'best', 0, 'lastCompletedDate', null),
      'tasks', jsonb_build_object('current', 0, 'best', 0, 'lastCompletedDate', null),
      'studyHub', jsonb_build_object('current', 0, 'best', 0, 'lastCompletedDate', null)
    ),
    'tasksByDate', '{}'::jsonb,
    'dailyHistory', jsonb_build_object(
      v_today, jsonb_build_object(
        'date', v_today,
        'generalExpEarned', 0,
        'seasonExpEarned', 0,
        'focusedMinutes', 0,
        'pomodoroSessions', 0,
        'pomodoroStreakDone', false,
        'tasksStreakDone', false,
        'studyStars', 0,
        'studyStreakDone', false
      )
    ),
    'unopenedCrates', '[]'::jsonb,
    'inventory', '{}'::jsonb,
    'equipped', jsonb_build_object('titleId', null, 'frameId', null, 'nameColorId', null),
    'dev', jsonb_build_object('simulatedDayOffset', 0)
  );

  v_study_state := jsonb_build_object(
    'version', 1,
    'folders', jsonb_build_array(
      jsonb_build_object('id', 'folder-mcq-part-1', 'section', 'mcq', 'name', 'Part 1', 'createdAt', v_now_ms),
      jsonb_build_object('id', 'folder-study-part-1', 'section', 'study', 'name', 'Part 1', 'createdAt', v_now_ms)
    ),
    'files', '[]'::jsonb
  );

  insert into public.user_saves (user_id, game_state, study_hub_state, updated_at)
  values (target_user_id, v_game_state, v_study_state, now())
  on conflict (user_id) do update set
    game_state = excluded.game_state,
    study_hub_state = excluded.study_hub_state,
    updated_at = now();

  return jsonb_build_object(
    'user_id', target_user_id,
    'username', v_username,
    'reset_nonce', v_new_nonce
  );
end;
$$;

revoke all on function public.owner_set_first_trial_open(boolean) from public;
revoke all on function public.owner_set_user_badges(uuid, text, boolean, int, boolean) from public;
revoke all on function public.owner_award_current_season_top3(text) from public;
revoke all on function public.owner_reset_user(uuid) from public;

grant execute on function public.owner_set_first_trial_open(boolean) to authenticated;
grant execute on function public.owner_set_user_badges(uuid, text, boolean, int, boolean) to authenticated;
grant execute on function public.owner_award_current_season_top3(text) to authenticated;
grant execute on function public.owner_reset_user(uuid) to authenticated;

-- 9. Rewards Inbox, Owner-Only Promo Codes & First Trial Inbox Gift
--    (See supabase/migrations/20261220_rewards_inbox_and_promo_codes.sql for the full migration.)
create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  title_en text,
  title_ar text,
  star1_crates int not null default 0 check (star1_crates >= 0),
  star2_crates int not null default 0 check (star2_crates >= 0),
  star3_crates int not null default 0 check (star3_crates >= 0),
  general_exp_units int not null default 0 check (general_exp_units >= 0),
  standard_sub_days int not null default 0 check (standard_sub_days >= 0),
  starts_at timestamptz,
  expires_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  used_count int not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint promo_codes_nonempty_code check (length(trim(code)) >= 2),
  constraint promo_codes_uppercase_code check (code = upper(trim(code))),
  constraint promo_codes_has_reward check (
    star1_crates > 0 or star2_crates > 0 or star3_crates > 0 or general_exp_units > 0 or standard_sub_days > 0
  ),
  constraint promo_codes_valid_window check (
    starts_at is null or expires_at is null or expires_at > starts_at
  )
);

create table if not exists public.promo_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.promo_codes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  constraint promo_code_redemptions_unique unique (code_id, user_id)
);

create table if not exists public.user_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('code', 'gift', 'topup')),
  gift_key text,
  title_en text not null,
  title_ar text not null,
  body_en text not null,
  body_ar text not null,
  reward_payload jsonb not null default '{}'::jsonb,
  claimed boolean not null default false,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_user_inbox_unique_gift_key
  on public.user_inbox (user_id, gift_key)
  where gift_key is not null;

create index if not exists idx_user_inbox_user_status
  on public.user_inbox (user_id, claimed asc, created_at desc);

alter table public.promo_codes enable row level security;
alter table public.promo_code_redemptions enable row level security;
alter table public.user_inbox enable row level security;

revoke all on table public.promo_codes from public, anon, authenticated;
revoke all on table public.promo_code_redemptions from public, anon, authenticated;
revoke all on table public.user_inbox from public, anon, authenticated;
grant select on table public.user_inbox to authenticated;

drop policy if exists "Users can read own inbox" on public.user_inbox;
create policy "Users can read own inbox"
  on public.user_inbox
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
