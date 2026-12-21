-- ============================================================================
-- Levelia Focus — Phase 4 PROPOSED MIGRATION (DO NOT APPLY WITHOUT OWNER APPROVAL)
-- Adds Focus Points Packs (3 packs), blocks NEW avatar cash orders (preserves
-- all legacy avatar orders for review/approval), and extends Direct Gifts &
-- Promo Codes with optional Focus Points and 3D Avatar rewards.
--
-- Migration: 20261227_phase4_store_points_packs_and_rewards.sql (Idempotent)
-- ============================================================================

-- 1. Add snapshotted points_amount column to topup_orders (legacy rows default to 0)
alter table public.topup_orders
  add column if not exists points_amount int not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'topup_orders_points_amount_check'
  ) then
    alter table public.topup_orders
      add constraint topup_orders_points_amount_check check (points_amount >= 0);
  end if;
end $$;

-- 2. Expand topup_orders package_id allow-list to include the 3 Focus Points packs
--    while keeping ALL legacy avatar_* IDs valid for historical records.
alter table public.topup_orders
  drop constraint if exists topup_orders_package_id_check;

alter table public.topup_orders
  add constraint topup_orders_package_id_check check (package_id in (
    'sub_standard_monthly',
    'sub_standard_yearly',
    'sub_premium_monthly',
    'sub_premium_yearly',
    'sub_legendary_monthly',
    'sub_legendary_yearly',
    'crates_3star_2',
    'crates_3star_10',
    'crates_3star_100',
    'points_pack_starter',
    'points_pack_popular',
    'points_pack_mega',
    'avatar_formal_girl',
    'avatar_cyber_runner',
    'avatar_sung_jinwoo',
    'avatar_yamato_hybrid',
    'avatar_kaido_hybrid',
    'avatar_character_01',
    'avatar_kaito',
    'avatar_arcane_mage',
    'avatar_azure_sentinel',
    'avatar_hooded_mage',
    'avatar_flower_girl',
    'avatar_royal_butler',
    'avatar_hinata',
    'avatar_rem',
    'avatar_mikasa_ackerman',
    'avatar_violet_evergarden',
    'avatar_yor_forger',
    'avatar_captain_america',
    'avatar_loki',
    'avatar_spider_man',
    'avatar_naruto_sage_mode',
    'avatar_sasuke_uchiha',
    'avatar_madara_uchiha',
    'avatar_luffy_gear_5'
  ));

-- 3. Merge default Focus Points pack configurations WITHOUT overwriting any
--    existing Owner-saved values in store_settings.pricing_config.
--    (Proposed defaults for owner review before enabling live pack sales.)
update public.store_settings
set pricing_config = jsonb_build_object(
  'points_pack_starter', jsonb_build_object('egp', 60, 'usd', 1.5, 'points', 1000),
  'points_pack_popular', jsonb_build_object('egp', 150, 'usd', 3.5, 'points', 3000),
  'points_pack_mega', jsonb_build_object('egp', 320, 'usd', 7, 'points', 7500)
) || coalesce(pricing_config, '{}'::jsonb)
where id = 1;

-- 4. Update submit_topup_order:
--    - Disallow NEW direct cash purchases of avatars ('AVATAR_POINTS_ONLY').
--    - Support the 3 Focus Points packs with authoritative snapshotted amount.
create or replace function public.submit_topup_order(
  p_package_id text,
  p_currency text,
  p_instapay_ref text,
  p_receipt_path text,
  p_general_exp_now int default 0,
  p_season_track_exp_now int default 0,
  p_season_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_settings public.store_settings%rowtype;
  v_curr text := upper(trim(coalesce(p_currency, '')));
  v_ref text := trim(coalesce(p_instapay_ref, ''));
  v_path text := trim(coalesce(p_receipt_path, ''));
  v_price_key text;
  v_amount numeric;
  v_points_amount int := 0;
  v_order public.topup_orders%rowtype;
  v_curr_season_id text := coalesce(
    nullif(trim(coalesce(p_season_id, '')), ''),
    to_char(now() at time zone 'UTC', 'IYYY-"W"IW')
  );
begin
  if v_user_id is null then
    raise exception 'Unauthorized.';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not found or not v_settings.is_store_open then
    raise exception 'STORE_CLOSED';
  end if;

  if p_package_id like 'avatar_%' then
    raise exception 'AVATAR_POINTS_ONLY';
  end if;

  if p_package_id not in (
    'sub_standard_monthly',
    'sub_standard_yearly',
    'sub_premium_monthly',
    'sub_premium_yearly',
    'sub_legendary_monthly',
    'sub_legendary_yearly',
    'crates_3star_2',
    'crates_3star_10',
    'crates_3star_100',
    'points_pack_starter',
    'points_pack_popular',
    'points_pack_mega'
  ) then
    raise exception 'INVALID_PACKAGE';
  end if;

  if v_curr not in ('EGP', 'USD') then
    raise exception 'INVALID_CURRENCY';
  end if;

  if length(v_ref) < 2 then
    raise exception 'INVALID_REF';
  end if;

  if length(v_path) < 4 or position(v_user_id::text || '/' in v_path) <> 1 then
    raise exception 'INVALID_RECEIPT_PATH';
  end if;

  v_price_key := case when v_curr = 'EGP' then 'egp' else 'usd' end;
  v_amount := coalesce((v_settings.pricing_config -> p_package_id ->> v_price_key)::numeric, -1);
  if v_amount <= 0 then
    raise exception 'PRICE_NOT_CONFIGURED';
  end if;

  if p_package_id like 'points_pack_%' then
    v_points_amount := coalesce((v_settings.pricing_config -> p_package_id ->> 'points')::int, 0);
    if v_points_amount <= 0 then
      raise exception 'POINTS_AMOUNT_NOT_CONFIGURED';
    end if;
  end if;

  insert into public.topup_orders (
    user_id, package_id, currency, amount, points_amount, instapay_ref, receipt_path, status,
    general_exp_at_order, season_track_exp_at_order, season_id_at_order
  )
  values (
    v_user_id, p_package_id, v_curr, v_amount, v_points_amount, v_ref, v_path, 'pending',
    greatest(0, coalesce(p_general_exp_now, 0)),
    greatest(0, coalesce(p_season_track_exp_now, 0)),
    v_curr_season_id
  )
  returning * into v_order;

  return to_jsonb(v_order);
end;
$$;

-- 5. Update owner_approve_topup_order:
--    - Delivers Focus Points using snapshotted v_order.points_amount (never live settings).
--    - Preserves FULL approval support for legacy avatar_*, crates_3star_*, and sub_* orders.
create or replace function public.owner_approve_topup_order(
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_order public.topup_orders%rowtype;
  v_profile public.profiles%rowtype;
  v_save public.user_saves%rowtype;
  v_payload jsonb := '{}'::jsonb;
  v_title_en text;
  v_title_ar text;
  v_body_en text;
  v_body_ar text;
  v_tier text;
  v_days int;
  v_avatar_id text;
  v_avatar_name_en text;
  v_avatar_name_ar text;
  v_cur_gen_exp int := 0;
  v_cur_track_exp int := 0;
  v_comp_gen int := 0;
  v_comp_track int := 0;
  v_inbox_row public.user_inbox%rowtype;
begin
  select p.role into v_caller_role from public.profiles p where p.id = auth.uid();
  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  update public.topup_orders
  set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_order_id and status = 'pending'
  returning * into v_order;

  if not found then
    raise exception 'Order not found or already reviewed.';
  end if;

  if v_order.package_id like 'points_pack_%' then
    if coalesce(v_order.points_amount, 0) <= 0 then
      raise exception 'Order missing snapshotted points_amount.';
    end if;
    v_payload := jsonb_build_object('focusPoints', v_order.points_amount);
    v_title_en := 'Top-Up Approved: ' || v_order.points_amount || ' Focus Points';
    v_title_ar := 'تمت الموافقة: ' || v_order.points_amount || ' نقطة تركيز';
    v_body_en := 'Your InstaPay payment was verified! Claim your ' || v_order.points_amount || ' Focus Points below.';
    v_body_ar := 'تم تأكيد تحويل InstaPay! استلم ' || v_order.points_amount || ' نقطة تركيز من الأسفل.';
  elsif v_order.package_id like 'avatar_%' then
    v_avatar_id := substring(v_order.package_id from 8);
    v_avatar_name_en := initcap(replace(v_avatar_id, '_', ' '));
    v_avatar_name_ar := v_avatar_name_en;
    v_payload := jsonb_build_object('unlockAvatarIds', jsonb_build_array(v_avatar_id));
    v_title_en := '3D Avatar Unlocked: ' || v_avatar_name_en;
    v_title_ar := 'تمت الموافقة: شخصية — ' || v_avatar_name_ar;
    v_body_en := 'Your legacy InstaPay avatar order was verified! Claim below to unlock ' || v_avatar_name_en || '.';
    v_body_ar := 'تم تأكيد طلب الشخصية السابق! اضغط استلام بالأسفل لفتح ' || v_avatar_name_ar || ' نهائياً في حسابك.';
  elsif v_order.package_id = 'crates_3star_2' then
    v_payload := jsonb_build_object('star3Crates', 2);
    v_title_en := 'Top-Up Approved: 2× 3★ Jackpot Crates';
    v_title_ar := 'تمت الموافقة: 2× صناديق 3★ جاكبوت';
    v_body_en := 'Your InstaPay payment was verified! Claim your 2× 3★ Jackpot Crates below.';
    v_body_ar := 'تم تأكيد تحويل InstaPay! استلم 2× صناديق 3★ جاكبوت من الأسفل.';
  elsif v_order.package_id = 'crates_3star_10' then
    v_payload := jsonb_build_object('star3Crates', 10);
    v_title_en := 'Top-Up Approved: 10× 3★ Jackpot Crates';
    v_title_ar := 'تمت الموافقة: 10× صناديق 3★ جاكبوت';
    v_body_en := 'Your InstaPay payment was verified! Claim your 10× 3★ Jackpot Crates below.';
    v_body_ar := 'تم تأكيد تحويل InstaPay! استلم 10× صناديق 3★ جاكبوت من الأسفل.';
  elsif v_order.package_id = 'crates_3star_100' then
    v_payload := jsonb_build_object('star3Crates', 100);
    v_title_en := 'Top-Up Approved: 100× 3★ Jackpot Crates';
    v_title_ar := 'تمت الموافقة: 100× صندوق 3★ جاكبوت';
    v_body_en := 'Your InstaPay payment was verified! Claim your massive 100× 3★ Jackpot Crates bundle below.';
    v_body_ar := 'تم تأكيد تحويل InstaPay! استلم باقة 100× صندوق 3★ جاكبوت الضخمة من الأسفل.';
  else
    v_tier := case
      when v_order.package_id like 'sub_legendary_%' then 'legendary'
      when v_order.package_id like 'sub_premium_%' then 'premium'
      else 'standard'
    end;
    v_days := case when v_order.package_id like '%_yearly' then 365 else 30 end;

    select * into v_profile from public.profiles where id = v_order.user_id;
    select * into v_save from public.user_saves where user_id = v_order.user_id;

    if v_save.game_state is not null then
      v_cur_gen_exp := greatest(0, coalesce((v_save.game_state -> 'general' ->> 'allTimeExp')::int, 0));
      v_cur_track_exp := greatest(
        0,
        coalesce(
          (v_save.game_state ->> 'seasonTrackExp')::int,
          (v_save.game_state -> 'season' ->> 'totalExp')::int,
          0
        )
      );
      v_comp_gen := greatest(0, v_cur_gen_exp - v_order.general_exp_at_order);
      if v_order.season_id_at_order is not distinct from v_profile.season_id then
        v_comp_track := greatest(0, v_cur_track_exp - v_order.season_track_exp_at_order);
      end if;
    end if;

    v_payload := jsonb_build_object(
      'subscriptionGrant', jsonb_build_object('tier', v_tier, 'days', v_days)
    );
    if v_comp_gen > 0 then
      v_payload := v_payload || jsonb_build_object('compensationGeneralExp', v_comp_gen);
    end if;
    if v_comp_track > 0 then
      v_payload := v_payload || jsonb_build_object('compensationSeasonTrackExp', v_comp_track);
    end if;

    v_title_en := 'Top-Up Approved: 2× ' || initcap(v_tier) || ' (' || v_days || ' Days)';
    v_title_ar := 'تمت الموافقة: باقة 2× ' ||
      case v_tier when 'legendary' then 'الأسطورية' when 'premium' then 'المميزة' else 'العادية' end ||
      ' (' || v_days || ' يوم)';
    v_body_en := 'Your payment was verified! Claim to activate your 2× ' || initcap(v_tier) || ' subscription' ||
      case when v_comp_gen > 0 or v_comp_track > 0 then ' plus automatic pending-window 2× EXP compensation.' else '.' end;
    v_body_ar := 'تم تأكيد تحويل InstaPay! استلم لتفعيل باقة 2× ' ||
      case v_tier when 'legendary' then 'الأسطورية' when 'premium' then 'المميزة' else 'العادية' end ||
      case when v_comp_gen > 0 or v_comp_track > 0 then ' مع تعويض 2× EXP التلقائي لفترة الانتظار.' else '.' end;
  end if;

  insert into public.user_inbox (
    user_id, source_type, gift_key, title_en, title_ar, body_en, body_ar, reward_payload
  )
  values (
    v_order.user_id, 'topup', null, v_title_en, v_title_ar, v_body_en, v_body_ar, v_payload
  )
  returning * into v_inbox_row;

  return jsonb_build_object(
    'ok', true,
    'order', to_jsonb(v_order),
    'message', to_jsonb(v_inbox_row),
    'reward_payload', v_payload
  );
end;
$$;

-- 6. Extend Direct Gift RPC with optional p_focus_points and p_avatar_id
drop function if exists public.owner_send_direct_gift(uuid, text, text, text, text, int, int, int, int, text, int);

create or replace function public.owner_send_direct_gift(
  p_target_user_id uuid,
  p_title_en text,
  p_title_ar text,
  p_body_en text,
  p_body_ar text,
  p_star1 int default 0,
  p_star2 int default 0,
  p_star3 int default 0,
  p_general_exp_units int default 0,
  p_sub_tier text default null,
  p_sub_days int default 0,
  p_focus_points int default 0,
  p_avatar_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_s1 int := greatest(0, coalesce(p_star1, 0));
  v_s2 int := greatest(0, coalesce(p_star2, 0));
  v_s3 int := greatest(0, coalesce(p_star3, 0));
  v_exp_units int := greatest(0, coalesce(p_general_exp_units, 0));
  v_focus_pts int := greatest(0, coalesce(p_focus_points, 0));
  v_avatar_id text := nullif(trim(coalesce(p_avatar_id, '')), '');
  v_sub_tier text := lower(trim(coalesce(p_sub_tier, '')));
  v_sub_days int := greatest(0, coalesce(p_sub_days, 0));
  v_payload jsonb := '{}'::jsonb;
  v_row public.user_inbox%rowtype;
begin
  select p.role into v_caller_role from public.profiles p where p.id = auth.uid();
  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  if not exists (select 1 from public.profiles where id = p_target_user_id) then
    raise exception 'Target user not found.';
  end if;

  if v_sub_tier <> '' and v_sub_tier <> 'none' then
    if v_sub_tier not in ('standard', 'premium', 'legendary') then
      raise exception 'Invalid subscription tier.';
    end if;
    if v_sub_days <= 0 then
      raise exception 'Subscription days must be > 0.';
    end if;
    v_payload := v_payload || jsonb_build_object(
      'subscriptionGrant', jsonb_build_object('tier', v_sub_tier, 'days', v_sub_days)
    );
  end if;

  if v_s1 > 0 then v_payload := v_payload || jsonb_build_object('star1Crates', v_s1); end if;
  if v_s2 > 0 then v_payload := v_payload || jsonb_build_object('star2Crates', v_s2); end if;
  if v_s3 > 0 then v_payload := v_payload || jsonb_build_object('star3Crates', v_s3); end if;
  if v_exp_units > 0 then v_payload := v_payload || jsonb_build_object('generalExp', v_exp_units * 10); end if;
  if v_focus_pts > 0 then v_payload := v_payload || jsonb_build_object('focusPoints', v_focus_pts); end if;
  if v_avatar_id is not null then
    v_payload := v_payload || jsonb_build_object('unlockAvatarIds', jsonb_build_array(v_avatar_id));
  end if;

  if v_payload = '{}'::jsonb then
    raise exception 'At least one reward must be included.';
  end if;

  insert into public.user_inbox (
    user_id, source_type, gift_key, title_en, title_ar, body_en, body_ar, reward_payload
  )
  values (
    p_target_user_id,
    'gift',
    null,
    coalesce(nullif(trim(coalesce(p_title_en, '')), ''), 'Special Gift from Levelia Focus'),
    coalesce(nullif(trim(coalesce(p_title_ar, '')), ''), 'هدية خاصة من Levelia Focus'),
    coalesce(nullif(trim(coalesce(p_body_en, '')), ''), 'You received a direct gift from the Owner! Claim it below.'),
    coalesce(nullif(trim(coalesce(p_body_ar, '')), ''), 'وصلتك هدية مباشرة من مالك الموقع! استلمها من الأسفل.'),
    v_payload
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

-- 7. Extend promo_codes with focus_points & avatar_id (preserving Standard-only pass rule)
alter table public.promo_codes
  add column if not exists focus_points int not null default 0,
  add column if not exists avatar_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'promo_codes_focus_points_check'
  ) then
    alter table public.promo_codes
      add constraint promo_codes_focus_points_check check (focus_points >= 0);
  end if;
end $$;

alter table public.promo_codes
  drop constraint if exists promo_codes_has_reward;

alter table public.promo_codes
  add constraint promo_codes_has_reward check (
    star1_crates > 0
    or star2_crates > 0
    or star3_crates > 0
    or general_exp_units > 0
    or standard_sub_days > 0
    or focus_points > 0
    or nullif(trim(coalesce(avatar_id, '')), '') is not null
  );

drop function if exists public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int, int);

create or replace function public.owner_create_promo_code(
  p_code text,
  p_title_en text default null,
  p_title_ar text default null,
  p_star1 int default 0,
  p_star2 int default 0,
  p_star3 int default 0,
  p_general_exp_units int default 0,
  p_starts_at timestamptz default null,
  p_expires_at timestamptz default null,
  p_max_uses int default null,
  p_standard_sub_days int default 0,
  p_focus_points int default 0,
  p_avatar_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_norm_code text;
  v_s1 int := greatest(0, coalesce(p_star1, 0));
  v_s2 int := greatest(0, coalesce(p_star2, 0));
  v_s3 int := greatest(0, coalesce(p_star3, 0));
  v_exp_units int := greatest(0, coalesce(p_general_exp_units, 0));
  v_std_days int := greatest(0, coalesce(p_standard_sub_days, 0));
  v_focus_pts int := greatest(0, coalesce(p_focus_points, 0));
  v_avatar_id text := nullif(trim(coalesce(p_avatar_id, '')), '');
  v_row public.promo_codes%rowtype;
begin
  select p.role into v_caller_role from public.profiles p where p.id = auth.uid();
  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  v_norm_code := upper(trim(coalesce(p_code, '')));
  if length(v_norm_code) < 2 then
    raise exception 'Code must be at least 2 characters.';
  end if;

  if v_s1 = 0 and v_s2 = 0 and v_s3 = 0 and v_exp_units = 0 and v_std_days = 0
     and v_focus_pts = 0 and v_avatar_id is null then
    raise exception 'At least one reward must be included.';
  end if;

  if p_starts_at is not null and p_expires_at is not null and p_expires_at <= p_starts_at then
    raise exception 'Expiry date must be after start date.';
  end if;

  if p_max_uses is not null and p_max_uses <= 0 then
    raise exception 'Max uses must be greater than 0.';
  end if;

  insert into public.promo_codes (
    code, title_en, title_ar,
    star1_crates, star2_crates, star3_crates,
    general_exp_units, standard_sub_days,
    focus_points, avatar_id,
    starts_at, expires_at, max_uses, created_by
  )
  values (
    v_norm_code,
    nullif(trim(coalesce(p_title_en, '')), ''),
    nullif(trim(coalesce(p_title_ar, '')), ''),
    v_s1, v_s2, v_s3,
    v_exp_units, v_std_days,
    v_focus_pts, v_avatar_id,
    p_starts_at, p_expires_at, p_max_uses, auth.uid()
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.redeem_promo_code(
  p_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_norm_code text := upper(trim(coalesce(p_code, '')));
  v_code public.promo_codes%rowtype;
  v_payload jsonb := '{}'::jsonb;
  v_title_en text;
  v_title_ar text;
  v_body_en text;
  v_body_ar text;
  v_inbox_row public.user_inbox%rowtype;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error_code', 'UNAUTHENTICATED');
  end if;

  if length(v_norm_code) = 0 then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_CODE');
  end if;

  select * into v_code from public.promo_codes where code = v_norm_code for update;
  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_CODE');
  end if;

  if not v_code.is_active then
    return jsonb_build_object('ok', false, 'error_code', 'INACTIVE');
  end if;

  if v_code.starts_at is not null and v_code.starts_at > now() then
    return jsonb_build_object('ok', false, 'error_code', 'NOT_STARTED');
  end if;

  if v_code.expires_at is not null and v_code.expires_at < now() then
    return jsonb_build_object('ok', false, 'error_code', 'EXPIRED');
  end if;

  if exists (
    select 1 from public.promo_code_redemptions r
    where r.code_id = v_code.id and r.user_id = v_user_id
  ) then
    return jsonb_build_object('ok', false, 'error_code', 'ALREADY_REDEEMED');
  end if;

  if v_code.max_uses is not null and v_code.used_count >= v_code.max_uses then
    return jsonb_build_object('ok', false, 'error_code', 'MAX_USES_REACHED');
  end if;

  insert into public.promo_code_redemptions (code_id, user_id, redeemed_at)
  values (v_code.id, v_user_id, now());

  update public.promo_codes set used_count = used_count + 1 where id = v_code.id;

  if v_code.star1_crates > 0 then v_payload := v_payload || jsonb_build_object('star1Crates', v_code.star1_crates); end if;
  if v_code.star2_crates > 0 then v_payload := v_payload || jsonb_build_object('star2Crates', v_code.star2_crates); end if;
  if v_code.star3_crates > 0 then v_payload := v_payload || jsonb_build_object('star3Crates', v_code.star3_crates); end if;
  if v_code.general_exp_units > 0 then v_payload := v_payload || jsonb_build_object('generalExp', v_code.general_exp_units * 10); end if;
  if v_code.standard_sub_days > 0 then
    v_payload := v_payload || jsonb_build_object(
      'subscriptionGrant', jsonb_build_object('tier', 'standard', 'days', v_code.standard_sub_days)
    );
  end if;
  if coalesce(v_code.focus_points, 0) > 0 then
    v_payload := v_payload || jsonb_build_object('focusPoints', v_code.focus_points);
  end if;
  if nullif(trim(coalesce(v_code.avatar_id, '')), '') is not null then
    v_payload := v_payload || jsonb_build_object('unlockAvatarIds', jsonb_build_array(trim(v_code.avatar_id)));
  end if;

  v_title_en := coalesce(nullif(v_code.title_en, ''), 'Promo Code Reward: ' || v_code.code);
  v_title_ar := coalesce(nullif(v_code.title_ar, ''), 'مكافأة الكود: ' || v_code.code);
  v_body_en := 'You redeemed code ' || v_code.code || '. Claim your reward below!';
  v_body_ar := 'تم تفعيل الكود ' || v_code.code || ' بنجاح. استلم مكافأتك من الأسفل!';

  insert into public.user_inbox (
    user_id, source_type, gift_key, title_en, title_ar, body_en, body_ar, reward_payload
  )
  values (
    v_user_id, 'code', null, v_title_en, v_title_ar, v_body_en, v_body_ar, v_payload
  )
  returning * into v_inbox_row;

  return jsonb_build_object('ok', true, 'message', to_jsonb(v_inbox_row));
end;
$$;

-- 8. Update claim_all_inbox_messages to also aggregate focusPoints & unlockAvatarIds
create or replace function public.claim_all_inbox_messages()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_rows jsonb := '[]'::jsonb;
  v_rec public.user_inbox%rowtype;
  v_s1 int := 0;
  v_s2 int := 0;
  v_s3 int := 0;
  v_gen_exp int := 0;
  v_focus_pts int := 0;
  v_comp_gen int := 0;
  v_comp_track int := 0;
  v_sub_grants jsonb := '[]'::jsonb;
  v_cosmetics jsonb := '[]'::jsonb;
  v_avatars jsonb := '[]'::jsonb;
  v_cos_id text;
  v_av_id text;
  v_grants_first_trial boolean := false;
  v_combined jsonb := '{}'::jsonb;
begin
  if v_user_id is null then
    raise exception 'Unauthorized.';
  end if;

  for v_rec in
    update public.user_inbox
    set claimed = true, claimed_at = now()
    where user_id = v_user_id and claimed = false
    returning *
  loop
    v_rows := v_rows || jsonb_build_array(to_jsonb(v_rec));
    v_s1 := v_s1 + greatest(0, coalesce((v_rec.reward_payload ->> 'star1Crates')::int, 0));
    v_s2 := v_s2 + greatest(0, coalesce((v_rec.reward_payload ->> 'star2Crates')::int, 0));
    v_s3 := v_s3 + greatest(0, coalesce((v_rec.reward_payload ->> 'star3Crates')::int, 0));
    v_gen_exp := v_gen_exp + greatest(0, coalesce((v_rec.reward_payload ->> 'generalExp')::int, 0));
    v_focus_pts := v_focus_pts + greatest(0, coalesce((v_rec.reward_payload ->> 'focusPoints')::int, 0));
    v_comp_gen := v_comp_gen + greatest(0, coalesce((v_rec.reward_payload ->> 'compensationGeneralExp')::int, 0));
    v_comp_track := v_comp_track + greatest(0, coalesce((v_rec.reward_payload ->> 'compensationSeasonTrackExp')::int, 0));

    if jsonb_typeof(v_rec.reward_payload -> 'subscriptionGrant') = 'object' then
      v_sub_grants := v_sub_grants || jsonb_build_array(v_rec.reward_payload -> 'subscriptionGrant');
    end if;

    for v_cos_id in
      select jsonb_array_elements_text(coalesce(v_rec.reward_payload -> 'unlockCosmeticIds', '[]'::jsonb))
    loop
      if not (v_cosmetics ? v_cos_id) then
        v_cosmetics := v_cosmetics || to_jsonb(v_cos_id);
      end if;
      if v_cos_id = 'ex-first-trial-title' then
        v_grants_first_trial := true;
      end if;
    end loop;

    for v_av_id in
      select jsonb_array_elements_text(coalesce(v_rec.reward_payload -> 'unlockAvatarIds', '[]'::jsonb))
    loop
      if not (v_avatars ? v_av_id) then
        v_avatars := v_avatars || to_jsonb(v_av_id);
      end if;
    end loop;
  end loop;

  if jsonb_array_length(v_rows) = 0 then
    return jsonb_build_object(
      'ok', true,
      'claimed_count', 0,
      'messages', '[]'::jsonb,
      'reward_payload', '{}'::jsonb,
      'granted_first_trial', false
    );
  end if;

  if v_grants_first_trial then
    perform set_config('app.bypass_profile_guard', 'true', true);
    update public.profiles
    set is_first_trial = true, updated_at = now()
    where id = v_user_id;
  end if;

  if v_s1 > 0 then v_combined := v_combined || jsonb_build_object('star1Crates', v_s1); end if;
  if v_s2 > 0 then v_combined := v_combined || jsonb_build_object('star2Crates', v_s2); end if;
  if v_s3 > 0 then v_combined := v_combined || jsonb_build_object('star3Crates', v_s3); end if;
  if v_gen_exp > 0 then v_combined := v_combined || jsonb_build_object('generalExp', v_gen_exp); end if;
  if v_focus_pts > 0 then v_combined := v_combined || jsonb_build_object('focusPoints', v_focus_pts); end if;
  if v_comp_gen > 0 then v_combined := v_combined || jsonb_build_object('compensationGeneralExp', v_comp_gen); end if;
  if v_comp_track > 0 then v_combined := v_combined || jsonb_build_object('compensationSeasonTrackExp', v_comp_track); end if;
  if jsonb_array_length(v_sub_grants) > 0 then
    v_combined := v_combined || jsonb_build_object('subscriptionGrants', v_sub_grants);
  end if;
  if jsonb_array_length(v_cosmetics) > 0 then
    v_combined := v_combined || jsonb_build_object('unlockCosmeticIds', v_cosmetics);
  end if;
  if jsonb_array_length(v_avatars) > 0 then
    v_combined := v_combined || jsonb_build_object('unlockAvatarIds', v_avatars);
  end if;

  return jsonb_build_object(
    'ok', true,
    'claimed_count', jsonb_array_length(v_rows),
    'messages', v_rows,
    'reward_payload', v_combined,
    'granted_first_trial', v_grants_first_trial
  );
end;
$$;

-- 9. Explicit execute grants
revoke all on function public.owner_send_direct_gift(uuid, text, text, text, text, int, int, int, int, text, int, int, text) from public;
revoke all on function public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int, int, int, text) from public;
revoke all on function public.redeem_promo_code(text) from public;
revoke all on function public.claim_all_inbox_messages() from public;

grant execute on function public.owner_send_direct_gift(uuid, text, text, text, text, int, int, int, int, text, int, int, text) to authenticated;
grant execute on function public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int, int, int, text) to authenticated;
grant execute on function public.redeem_promo_code(text) to authenticated;
grant execute on function public.claim_all_inbox_messages() to authenticated;
