-- ============================================================================
-- Levelia Focus — Make Owen (character_01) Public for 4,500 Focus Points
-- Migration: 20261231_owen_public_4500_fp.sql (Idempotent)
--
-- REVIEW ONLY — DO NOT EXECUTE WITHOUT OWNER APPROVAL.
--
-- Guarantees:
-- 1. Updates public.store_settings (id = 1) pricing_config.avatar_character_01
--    to { points: 4500, adminOnly: false } while preserving egp/usd fields.
-- 2. Updates public.equip_avatar(p_avatar_id) so avatar_character_01 defaults
--    to adminOnly = false (instead of true in 20261229), allowing regular users
--    who own Owen (4,500 FP) to equip him immediately anytime regardless of
--    the 3-day free avatar cooldown.
-- 3. Preserves existing ownership for any user who already owns Owen, and
--    preserves the Owner's live toggle if adminOnly is ever re-enabled later.
-- ============================================================================

-- 1. Make Owen (avatar_character_01) publicly available for 4,500 Focus Points
update public.store_settings
set pricing_config = jsonb_set(
  coalesce(pricing_config, '{}'::jsonb),
  '{avatar_character_01}',
  coalesce(pricing_config -> 'avatar_character_01', '{"egp": 350, "usd": 7}'::jsonb)
    || jsonb_build_object('points', 4500, 'adminOnly', false),
  true
)
where id = 1;

-- 2. Update equip_avatar RPC so character_01 defaults to public (adminOnly = false)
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

  -- Owen (character_01) is now PUBLIC by default (honors Owner toggle if re-restricted)
  if v_avatar_id = 'character_01' then
    v_is_admin_only := coalesce(
      (v_settings.pricing_config -> 'avatar_character_01' ->> 'adminOnly')::boolean,
      false
    );
    if v_is_admin_only and v_profile.role not in ('owner', 'admin') then
      return jsonb_build_object('ok', false, 'reason', 'LOCKED');
    end if;
  end if;

  -- Ownership check (starter OR in ownedIds JSON OR admin/owner for character_01)
  if v_is_free then
    v_is_owned := true;
  elsif v_save.game_state is not null
        and jsonb_typeof(v_save.game_state -> 'avatar' -> 'ownedIds') = 'array'
        and (v_save.game_state -> 'avatar' -> 'ownedIds') ? v_avatar_id then
    v_is_owned := true;
  elsif v_avatar_id = 'character_01' and v_profile.role in ('owner', 'admin') then
    v_is_owned := true;
  end if;

  if not v_is_owned then
    return jsonb_build_object('ok', false, 'reason', 'LOCKED');
  end if;

  v_locked_free := v_profile.locked_free_avatar_id;
  v_cooldown_until := v_profile.free_avatar_cooldown_until;

  if not v_is_free then
    -- Focus Points / Paid avatars (including Owen) are ALWAYS allowed immediately;
    -- NEVER clears, pauses, or resets locked_free_avatar_id or free_avatar_cooldown_until.
    null;
  elsif v_cooldown_until is null or v_cooldown_until <= v_now then
    -- Free avatar with NO active cooldown -> allowed & starts 3-day lock
    v_locked_free := v_avatar_id;
    v_cooldown_until := v_now + interval '3 days';
    update public.profiles
      set locked_free_avatar_id = v_locked_free,
          free_avatar_cooldown_until = v_cooldown_until
      where id = v_user_id;
  elsif v_avatar_id = v_locked_free then
    -- Returning to locked_free_avatar_id during active cooldown -> ALLOWED without extending lock
    null;
  else
    -- Different free avatar while cooldown is active -> BLOCKED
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
