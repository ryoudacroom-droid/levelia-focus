-- ============================================================================
-- Migration: 20261233_profile_display_name_and_group_duration.sql
-- Purpose:
--   1) Add non-unique `display_name` column to `public.profiles` so players can
--      rename their public display name freely (Leaderboard, Profile Menu,
--      Study Group) without affecting their auth login username/email.
--   2) Ensure `public.study_groups.duration_minutes` check constraint aligns
--      with Solo Focus bounds (10..120 minutes).
-- Safety: Idempotent. DO NOT auto-execute without Owner review.
-- ============================================================================

alter table public.profiles
  add column if not exists display_name text;

update public.profiles
set display_name = username
where display_name is null or btrim(display_name) = '';

-- Allow authenticated users to update their own profile display_name/username safely
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'Users can update own profile'
  ) then
    create policy "Users can update own profile"
      on public.profiles for update
      to authenticated
      using (auth.uid() = id)
      with check (auth.uid() = id);
  end if;
end $$;

-- Align study_groups duration_minutes constraint with Solo Focus (10..120 min)
do $$
begin
  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'study_groups'
  ) then
    alter table public.study_groups
      drop constraint if exists study_groups_duration_minutes_check;
    alter table public.study_groups
      add constraint study_groups_duration_minutes_check
      check (duration_minutes between 10 and 120);
  end if;
end $$;
