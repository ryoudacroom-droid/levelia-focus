-- ============================================================================
-- Levelia Focus — Avatar Rules, Owen Rename, Royal Butler Female & 3-Day Free Cooldown
-- Migration: 20261229_avatar_rules_and_free_cooldown.sql (Idempotent)
-- Reviewable migration — run ONCE in Supabase SQL Editor.
-- ============================================================================

-- 1. Add server-validated free avatar cooldown fields to public.profiles
alter table public.profiles
  add column if not exists locked_free_avatar_id text null;

alter table public.profiles
  add column if not exists free_avatar_cooldown_until timestamptz null;

comment on column public.profiles.locked_free_avatar_id is
  'ID of the most recently chosen free (starter) avatar that started the active 3-day cooldown.';
comment on column public.profiles.free_avatar_cooldown_until is
  'Exact UTC timestamp when the user is allowed to switch to a DIFFERENT free avatar.';

-- 2. Server-authoritative avatar equip RPC enforcing exact free vs. Focus Points rules
create or replace function public.equip_avatar(p_avatar_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_avatar_id text := lower(trim(coalesce(p_avatar_id, '')));
  v_profile public.profiles%rowtype;
  v_save public.user_saves%rowtype;
  v_settings public.store_settings%rowtype;
  v_is_free boolean := false;
  v_is_admin_only boolean := false;
  v_is_owned boolean := false;
  v_now timestamptz := now();
  v_locked_free text;
  v_cooldown_until timestamptz;
  v_remaining_ms bigint := 0;
  v_free_ids constant text[] := array[
    'arcane_mage',
    'azure_sentinel',
    'hooded_mage',
    'female_scholar',
    'female_guardian',
    'female_sage'
  ];
  v_next_game jsonb;
  v_next_avatar jsonb;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'UNAUTHORIZED');
  end if;

  -- Normalize legacy starter IDs
  v_avatar_id := case v_avatar_id
    when 'male_scholar' then 'arcane_mage'
    when 'male_guardian' then 'azure_sentinel'
    when 'male_sage' then 'hooded_mage'
    else v_avatar_id
  end;

  if v_avatar_id = '' then
    return jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  end if;

  select * into v_profile from public.profiles where id = v_user_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'PROFILE_NOT_FOUND');
  end if;

  select * into v_save from public.user_saves where user_id = v_user_id for update;
  select * into v_settings from public.store_settings where id = 1;

  v_is_free := v_avatar_id = any(v_free_ids);

  -- Admin-only check for Owen (character_01) honors Owner's live toggle
  if v_avatar_id = 'character_01' then
    v_is_admin_only := coalesce(
      (v_settings.pricing_config -> 'avatar_character_01' ->> 'adminOnly')::boolean,
      true
    );
    if v_is_admin_only and v_profile.role not in ('owner', 'admin') then
      return jsonb_build_object('ok', false, 'reason', 'LOCKED');
    end if;
  end if;

  -- Ownership check (starter OR admin/owner for character_01 OR in ownedIds JSON)
  if v_is_free then
    v_is_owned := true;
  elsif v_avatar_id = 'character_01' and v_profile.role in ('owner', 'admin') then
    v_is_owned := true;
  elsif v_save.game_state is not null
        and jsonb_typeof(v_save.game_state -> 'avatar' -> 'ownedIds') = 'array'
        and (v_save.game_state -> 'avatar' -> 'ownedIds') ? v_avatar_id then
    v_is_owned := true;
  end if;

  if not v_is_owned then
    return jsonb_build_object('ok', false, 'reason', 'LOCKED');
  end if;

  v_locked_free := v_profile.locked_free_avatar_id;
  v_cooldown_until := v_profile.free_avatar_cooldown_until;

  if not v_is_free then
    -- Rule 1: Focus Points / Paid / Admin avatar ALWAYS allowed immediately;
    -- NEVER clears, pauses, or resets locked_free_avatar_id or free_avatar_cooldown_until.
    null;
  elsif v_cooldown_until is null or v_cooldown_until <= v_now then
    -- Rule 2: Free avatar with NO active cooldown -> allowed & starts 3-day lock
    v_locked_free := v_avatar_id;
    v_cooldown_until := v_now + interval '3 days';
    update public.profiles
      set locked_free_avatar_id = v_locked_free,
          free_avatar_cooldown_until = v_cooldown_until
      where id = v_user_id;
  elsif v_avatar_id = v_locked_free then
    -- Rule 3a: Returning to locked_free_avatar_id during active cooldown -> ALLOWED without extending lock
    null;
  else
    -- Rule 3b: Different free avatar while cooldown is active -> BLOCKED
    v_remaining_ms := greatest(0, floor(extract(epoch from (v_cooldown_until - v_now)) * 1000)::bigint);
    return jsonb_build_object(
      'ok', false,
      'reason', 'COOLDOWN',
      'locked_free_avatar_id', v_locked_free,
      'free_avatar_cooldown_until', v_cooldown_until,
      'remaining_ms', v_remaining_ms
    );
  end if;

  -- Keep user_saves.game_state.avatar aligned when save exists
  if v_save.game_state is not null then
    v_next_avatar := coalesce(v_save.game_state -> 'avatar', '{}'::jsonb)
      || jsonb_build_object(
        'selectedId', v_avatar_id,
        'hasPickedInitial', true,
        'lastChangedAt', floor(extract(epoch from v_now) * 1000)::bigint,
        'lockedFreeAvatarId', v_locked_free,
        'freeAvatarCooldownUntil', case
          when v_cooldown_until is not null then floor(extract(epoch from v_cooldown_until) * 1000)::bigint
          else null
        end
      );
    v_next_game := jsonb_set(v_save.game_state, '{avatar}', v_next_avatar, true);
    update public.user_saves set game_state = v_next_game where user_id = v_user_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'selected_id', v_avatar_id,
    'locked_free_avatar_id', v_locked_free,
    'free_avatar_cooldown_until', v_cooldown_until,
    'remaining_ms', case
      when v_cooldown_until is not null and v_cooldown_until > v_now
        then greatest(0, floor(extract(epoch from (v_cooldown_until - v_now)) * 1000)::bigint)
      else 0
    end
  );
end;
$$;

grant execute on function public.equip_avatar(text) to authenticated;

-- 3. Update owner_approve_topup_order display name for character_01 -> Owen
do $$
begin
  if exists (select 1 from pg_proc where proname = 'owner_approve_topup_order') then
    update public.user_inbox
      set title_en = replace(title_en, 'Character 01', 'Owen'),
          body_en  = replace(body_en, 'Character 01', 'Owen'),
          title_ar = replace(title_ar, 'الشخصية 01', 'أوين'),
          body_ar  = replace(body_ar, 'الشخصية 01', 'أوين')
      where source_type = 'topup'
        and (title_en like '%Character 01%' or title_ar like '%الشخصية 01%');
  end if;
end $$;
