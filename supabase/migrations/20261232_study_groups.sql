-- ============================================================================
-- Migration: 20261232_study_groups.sql
-- Purpose:   Study Group (Co-Study Room for 2 to 20 members) with invite codes,
--            live equipped avatar display, lobby-only avatar switching,
--            host/leader controls, and Supabase Realtime support.
-- Safety:    Idempotent (safe to re-run). DO NOT auto-execute against live DB
--            without Owner review.
-- ============================================================================

create table if not exists public.study_groups (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'running', 'completed', 'cancelled')),
  mode text not null default 'focus' check (mode in ('focus', 'deep_focus')),
  duration_minutes integer not null default 25 check (duration_minutes between 5 and 180),
  max_members integer not null default 20 check (max_members between 2 and 20),
  started_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  username text not null,
  avatar_id text not null,
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create index if not exists idx_study_groups_code
  on public.study_groups (code);

create index if not exists idx_study_groups_host_status
  on public.study_groups (host_id, status);

create index if not exists idx_study_group_members_group
  on public.study_group_members (group_id);

create index if not exists idx_study_group_members_user
  on public.study_group_members (user_id);

-- Helper functions (security definer avoids recursive RLS checks)
create or replace function public.is_study_group_member(
  p_group_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.study_group_members m
    where m.group_id = p_group_id
      and m.user_id = p_user_id
  );
$$;

create or replace function public.study_group_member_count(
  p_group_id uuid
)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.study_group_members m
  where m.group_id = p_group_id;
$$;

revoke all on function public.is_study_group_member(uuid, uuid) from public;
grant execute on function public.is_study_group_member(uuid, uuid) to authenticated;

revoke all on function public.study_group_member_count(uuid) from public;
grant execute on function public.study_group_member_count(uuid) to authenticated;

-- Keep updated_at fresh on updates
create or replace function public.touch_study_groups_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_study_groups_updated_at on public.study_groups;
create trigger trg_study_groups_updated_at
  before update on public.study_groups
  for each row
  execute function public.touch_study_groups_updated_at();

-- Enable Row Level Security
alter table public.study_groups enable row level security;
alter table public.study_group_members enable row level security;

-- study_groups policies
drop policy if exists "study_groups_select_member_or_lobby" on public.study_groups;
create policy "study_groups_select_member_or_lobby"
  on public.study_groups for select
  to authenticated
  using (
    status = 'lobby'
    or host_id = auth.uid()
    or public.is_study_group_member(id, auth.uid())
  );

drop policy if exists "study_groups_insert_host" on public.study_groups;
create policy "study_groups_insert_host"
  on public.study_groups for insert
  to authenticated
  with check (
    host_id = auth.uid()
    and max_members between 2 and 20
    and duration_minutes between 5 and 180
  );

drop policy if exists "study_groups_update_host_only" on public.study_groups;
create policy "study_groups_update_host_only"
  on public.study_groups for update
  to authenticated
  using (host_id = auth.uid())
  with check (host_id = auth.uid());

drop policy if exists "study_groups_delete_host_only" on public.study_groups;
create policy "study_groups_delete_host_only"
  on public.study_groups for delete
  to authenticated
  using (host_id = auth.uid());

-- study_group_members policies
drop policy if exists "study_group_members_select_same_group" on public.study_group_members;
create policy "study_group_members_select_same_group"
  on public.study_group_members for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.is_study_group_member(group_id, auth.uid())
    or exists (
      select 1
      from public.study_groups g
      where g.id = group_id
        and (g.status = 'lobby' or g.host_id = auth.uid())
    )
  );

drop policy if exists "study_group_members_insert_lobby_capacity" on public.study_group_members;
create policy "study_group_members_insert_lobby_capacity"
  on public.study_group_members for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.study_groups g
      where g.id = group_id
        and g.status = 'lobby'
        and public.study_group_member_count(g.id) < g.max_members
    )
  );

drop policy if exists "study_group_members_update_self_lobby_only" on public.study_group_members;
create policy "study_group_members_update_self_lobby_only"
  on public.study_group_members for update
  to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.study_groups g
      where g.id = group_id
        and g.status = 'lobby'
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.study_groups g
      where g.id = group_id
        and g.status = 'lobby'
    )
  );

drop policy if exists "study_group_members_delete_self_or_host" on public.study_group_members;
create policy "study_group_members_delete_self_or_host"
  on public.study_group_members for delete
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.study_groups g
      where g.id = group_id
        and g.host_id = auth.uid()
    )
  );

-- Enable full row payloads for Realtime DELETE/UPDATE events
alter table public.study_groups replica identity full;
alter table public.study_group_members replica identity full;

-- Idempotently add tables to supabase_realtime publication
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'study_groups'
    ) then
      alter publication supabase_realtime add table public.study_groups;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'study_group_members'
    ) then
      alter publication supabase_realtime add table public.study_group_members;
    end if;
  end if;
end $$;

-- Explicit table grants for authenticated role (idempotent)
grant select, insert, update, delete on table public.study_material_bodies to authenticated;
grant select, insert, update, delete on table public.study_reward_ledger to authenticated;
grant select, insert, update, delete on table public.study_groups to authenticated;
grant select, insert, update, delete on table public.study_group_members to authenticated;
