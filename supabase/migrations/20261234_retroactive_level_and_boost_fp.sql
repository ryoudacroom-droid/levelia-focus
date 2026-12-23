-- ============================================================================
-- Migration: 20261234_retroactive_level_and_boost_fp.sql
-- Purpose:
--   1) Study Group stay-in-room `completed` state RLS support so players can
--      stay in the room, swap avatars, and start Round 2+ seamlessly while
--      preserving `started_at` / `ends_at` for backgrounded members.
--   2) Safe, idempotent retroactive Focus Points backfill via `public.user_inbox`
--      for all existing users with General Level >= 2 or Character Boost >= 1:
--        - general_level_fp = (completed_cycles * 99) + GREATEST(0, current_level - 1)
--        - boost_fp         = completed_cycles * 10
--        - total_fp         = general_level_fp + boost_fp
--      Delivered via `user_inbox` (gift_key = 'retro_v122_level_boost_fp') so
--      stale open browser tabs can never overwrite the reward via user_saves.
-- Safety: 100% Idempotent (safe to re-run; never double-credits).
-- ============================================================================

-- Section A: Study Group RLS alignment for `completed` ready rooms
do $$
begin
  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'study_groups'
  ) then
    drop policy if exists "study_groups_select_member_or_lobby" on public.study_groups;
    create policy "study_groups_select_member_or_lobby"
      on public.study_groups for select
      to authenticated
      using (
        status in ('lobby', 'completed')
        or host_id = auth.uid()
        or public.is_study_group_member(id, auth.uid())
      );
  end if;

  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'study_group_members'
  ) then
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
            and (g.status in ('lobby', 'completed') or g.host_id = auth.uid())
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
            and g.status in ('lobby', 'completed')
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
            and g.status in ('lobby', 'completed')
        )
      )
      with check (
        user_id = auth.uid()
        and exists (
          select 1
          from public.study_groups g
          where g.id = group_id
            and g.status in ('lobby', 'completed')
        )
      );
  end if;
end $$;

-- Section B: Idempotent retroactive FP backfill via public.user_inbox
with owed as (
  select
    p.id as user_id,
    greatest(0, coalesce((s.game_state->'general'->>'boost')::int, 0)) as completed_cycles,
    greatest(1, least(100, coalesce((s.game_state->'general'->>'level')::int, 1))) as current_level
  from public.profiles p
  join public.user_saves s on s.user_id = p.id
),
calc as (
  select
    user_id,
    completed_cycles,
    current_level,
    (completed_cycles * 99) + greatest(0, current_level - 1) as general_level_fp,
    (completed_cycles * 10) as boost_fp,
    (completed_cycles * 99) + greatest(0, current_level - 1) + (completed_cycles * 10) as total_fp
  from owed
)
insert into public.user_inbox (
  user_id,
  source_type,
  gift_key,
  title_en,
  title_ar,
  body_en,
  body_ar,
  reward_payload,
  claimed
)
select
  c.user_id,
  'gift',
  'retro_v122_level_boost_fp',
  'Retroactive Level & Boost Rewards (+' || c.total_fp || ' FP)',
  'مكافآت المستويات والتعزيز بأثر رجعي (+' || c.total_fp || ' نقطة تركيز)',
  'Thank you for studying with Levelia Focus! Based on your current progress (Boost '
    || c.completed_cycles || ', General Lv. ' || c.current_level
    || '), here are your retroactive Focus Points: +'
    || c.general_level_fp || ' FP from General Levels (+1 FP per level, Lv 2–100 each cycle) and +'
    || c.boost_fp || ' FP from Character Boosts (+10 FP each).',
  'شكراً لمذاكرتك مع Levelia Focus! بناءً على تقدّمك الحالي (Boost '
    || c.completed_cycles || '، المستوى العام ' || c.current_level
    || ')، هذه نقاط التركيز المستحقة بأثر رجعي: +'
    || c.general_level_fp || ' نقطة من المستويات العامة (+1 نقطة لكل مستوى من 2 إلى 100 في كل دورة) و+'
    || c.boost_fp || ' نقطة من تعزيز الشخصية (+10 نقاط لكل ترقية).',
  jsonb_build_object('focusPoints', c.total_fp),
  false
from calc c
where c.total_fp > 0
  and not exists (
    select 1
    from public.user_inbox ui
    where ui.user_id = c.user_id
      and ui.gift_key = 'retro_v122_level_boost_fp'
  );
