-- ============================================================================
-- Levelia Focus — P0 Auth Guard, Pollution Inspection & Schema Audit
-- File: 20261231_auth_guard_and_pollution_inspection.sql
--
-- REVIEW ONLY — DO NOT EXECUTE WITHOUT MANUAL OWNER REVIEW.
-- NEVER run Section 3 until you have inspected Section 1 output and verified
-- exact target user_id UUIDs.
-- ============================================================================


-- ============================================================================
-- SECTION 1: READ-ONLY INSPECTION QUERIES (SAFE TO RUN IN SQL EDITOR)
-- ============================================================================

-- 1a. [READ-ONLY] Check Owner row(s) in profiles + user_saves
select
  p.id,
  p.username,
  p.role,
  p.general_level,
  p.general_exp,
  p.boost_count,
  p.season_level,
  p.season_exp,
  p.equipped_title,
  p.equipped_frame,
  p.equipped_name_color,
  p.reset_nonce,
  p.updated_at as profile_updated_at,
  (s.game_state -> 'profile' ->> 'username') as save_username,
  (s.game_state ->> 'focusPoints')::numeric as save_focus_points,
  (s.game_state -> 'avatar' ->> 'selectedId') as save_avatar,
  (s.game_state -> 'general' ->> 'level')::int as save_general_level,
  (s.game_state -> 'general' ->> 'boost')::int as save_boost,
  s.updated_at as save_updated_at
from public.profiles p
left join public.user_saves s on s.user_id = p.id
where lower(p.username) in ('hamzayasser', 'hamzaelsheikh')
   or p.role = 'owner'
order by p.updated_at desc nulls last;

-- 1b. [READ-ONLY] List non-owner rows potentially polluted with Owner data
select
  p.id,
  p.username as profile_username,
  p.role,
  u.email,
  u.created_at as auth_created_at,
  p.equipped_title,
  p.equipped_frame,
  p.equipped_name_color,
  (s.game_state -> 'profile' ->> 'username') as save_username,
  (s.game_state ->> 'focusPoints')::numeric as save_focus_points,
  (s.game_state -> 'avatar' ->> 'selectedId') as save_avatar,
  (s.game_state -> 'general' ->> 'level')::int as save_general_level,
  (s.game_state -> 'general' ->> 'boost')::int as save_boost,
  s.updated_at as save_updated_at
from public.profiles p
left join auth.users u on u.id = p.id
left join public.user_saves s on s.user_id = p.id
where p.role <> 'owner'
  and (
    lower(coalesce(s.game_state -> 'profile' ->> 'username', '')) like '%hamza%'
    or coalesce((s.game_state ->> 'focusPoints')::numeric, 0) >= 10000
    or coalesce(s.game_state -> 'avatar' ->> 'selectedId', '') = 'kaido_hybrid'
    or coalesce((s.game_state -> 'general' ->> 'boost')::int, 0) >= 2
    or coalesce(p.equipped_title, '') like 'ex-owner-%'
    or coalesce(p.equipped_frame, '') like 'ex-owner-%'
    or coalesce(p.equipped_name_color, '') like 'ex-owner-%'
  )
order by u.created_at desc nulls last;

-- 1c. [READ-ONLY] Compare expected tables, key columns & RLS policies
select
  table_name,
  string_agg(column_name || ':' || data_type, ', ' order by ordinal_position) as columns
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'profiles',
    'user_saves',
    'user_inbox',
    'topup_orders',
    'store_settings',
    'promo_codes'
  )
group by table_name
order by table_name;

select
  schemaname,
  tablename,
  policyname,
  cmd,
  roles
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles',
    'user_saves',
    'user_inbox',
    'topup_orders',
    'store_settings',
    'promo_codes'
  )
order by tablename, policyname;


-- ============================================================================
-- SECTION 2: SAFE [MUTATING — SCHEMA/TRIGGER] HARDENING FOR public.profiles
-- Respects existing app.bypass_profile_guard mechanism used by server RPCs.
-- Prevents non-owner clients from escalating role/badges OR writing Owner-
-- exclusive equipped cosmetic IDs (ex-owner-*) onto public.profiles.
--
-- NOTE: user_saves.game_state (focusPoints, avatars, passes) is intentionally
-- NOT locked here because the app currently writes it client-side BY DESIGN.
-- See the final report for known-risk mitigation options (server-authoritative RPCs).
-- ============================================================================

create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.bypass_profile_guard', true) = 'true'
     or current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if lower(trim(new.username)) = 'hamzaelsheikh' then
      new.role := 'owner';
    else
      new.role := 'user';
    end if;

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

  -- Strip Owner-exclusive cosmetics if caller is not actually an owner
  if new.role is distinct from 'owner' then
    if coalesce(new.equipped_title, '') like 'ex-owner-%' then
      new.equipped_title := null;
    end if;
    if coalesce(new.equipped_frame, '') like 'ex-owner-%' then
      new.equipped_frame := null;
    end if;
    if coalesce(new.equipped_name_color, '') like 'ex-owner-%' then
      new.equipped_name_color := null;
    end if;
  end if;

  return new;
end;
$$;


-- ============================================================================
-- SECTION 3: [MUTATING — MANUAL CLEANUP TEMPLATE — COMMENTED OUT]
-- Replace '<POLLUTED_USER_UUID>' and '<CLEAN_USERNAME>' ONLY after confirming
-- the exact polluted row via Query 1b above. Never run blindly.
-- ============================================================================

/*
begin;

-- Temporarily bypass guard within this transaction only
select set_config('app.bypass_profile_guard', 'true', true);

-- Option A: Delete polluted user_saves row (game_state/study_hub_state are NOT NULL)
-- and reset profiles stats to clean defaults so next sign-in initializes fresh.
delete from public.user_saves
where user_id = '<POLLUTED_USER_UUID>'::uuid
  and user_id <> '<OWNER_USER_UUID>'::uuid;

update public.profiles
set
  username = '<CLEAN_USERNAME>',
  general_level = 1,
  general_exp = 0,
  boost_count = 0,
  season_level = 1,
  season_exp = 0,
  season_leaderboard_exp = 0,
  monthly_general_exp = 0,
  yearly_general_exp = 0,
  equipped_title = null,
  equipped_frame = null,
  equipped_name_color = null,
  role = 'user',
  is_promoter = false,
  is_first_trial = false,
  top3_finishes = 0,
  reset_nonce = coalesce(reset_nonce, 0) + 1,
  updated_at = now()
where id = '<POLLUTED_USER_UUID>'::uuid
  and id <> '<OWNER_USER_UUID>'::uuid
  and role <> 'owner';

-- Verify before committing:
select id, username, role, general_level, boost_count, reset_nonce
from public.profiles
where id = '<POLLUTED_USER_UUID>'::uuid;

commit;
*/
