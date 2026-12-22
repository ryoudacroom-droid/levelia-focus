-- ============================================================================
-- Levelia Focus — Prestige Tier Locking & Price-Difference Upgrades
-- Migration: 20261230_prestige_tier_locking_and_upgrades.sql (Idempotent)
--
-- REVIEWABLE MIGRATION ONLY — DO NOT EXECUTE WITHOUT OWNER APPROVAL.
--
-- Guarantees:
-- 1. Freezes original_price, credited_amount, net_amount_charged, is_upgrade,
--    target_tier, target_days, credited_egp_snapshot, credited_usd_snapshot on
--    public.topup_orders at order creation time (never affected by later price edits).
-- 2. Enforces max ONE pending Prestige (sub_%) order per user.
-- 3. Server recomputes Prestige eligibility & price difference from active
--    subscription + store_settings (never trusts client amounts).
-- 4. Rejects locked/incompatible Prestige purchases with 'PRESTIGE_TIER_LOCKED'.
-- 5. Rejects non-positive upgrade prices with 'UPGRADE_PRICE_INVALID' (never free).
-- 6. Re-validates at approval time; if no longer valid, leaves order pending
--    (reviewable/rejectable), credits nothing, and raises
--    'PRESTIGE_ORDER_NO_LONGER_VALID'.
-- 7. Legacy orders/subscriptions remain readable and fully compatible.
--    Promo, gift, admin, and legacy subscriptions without snapshots lock tier
--    and duration with 0 cash credit.
-- ============================================================================

-- 1. Additive columns on public.topup_orders
alter table public.topup_orders
  add column if not exists original_price numeric,
  add column if not exists credited_amount numeric not null default 0,
  add column if not exists net_amount_charged numeric,
  add column if not exists is_upgrade boolean not null default false,
  add column if not exists credited_egp_snapshot numeric not null default 0,
  add column if not exists credited_usd_snapshot numeric not null default 0,
  add column if not exists target_tier text,
  add column if not exists target_days int;

-- 2. Partial unique index: max ONE pending Prestige Pass order per user
create unique index if not exists idx_topup_orders_one_pending_prestige_per_user
  on public.topup_orders (user_id)
  where status = 'pending' and package_id like 'sub_%';

-- 3. Helper: tier rank mapping (none=0, standard=1, premium=2, legendary=3)
create or replace function public.prestige_tier_rank(p_tier text)
returns int
language sql
immutable
as $$
  select case lower(trim(coalesce(p_tier, 'none')))
    when 'standard' then 1
    when 'premium' then 2
    when 'legendary' then 3
    else 0
  end;
$$;

-- 4. Update submit_topup_order with server-side tier locking, price-difference
--    upgrade math, snapshots, and single-pending-order guard.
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
  v_save public.user_saves%rowtype;
  v_sub jsonb;
  v_curr text := upper(trim(coalesce(p_currency, '')));
  v_ref text := trim(coalesce(p_instapay_ref, ''));
  v_path text := trim(coalesce(p_receipt_path, ''));
  v_price_key text;
  v_list_price numeric;
  v_egp_list numeric;
  v_usd_list numeric;
  v_amount numeric;
  v_credited numeric := 0;
  v_credited_egp numeric := 0;
  v_credited_usd numeric := 0;
  v_is_upgrade boolean := false;
  v_points_amount int := 0;
  v_target_tier text := null;
  v_target_days int := null;
  v_active_tier text := 'none';
  v_active_exp_raw text;
  v_active_exp timestamptz;
  v_active_days int := 30;
  v_active_source text := 'legacy';
  v_active_rank int := 0;
  v_target_rank int := 0;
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
  v_egp_list := coalesce((v_settings.pricing_config -> p_package_id ->> 'egp')::numeric, -1);
  v_usd_list := coalesce((v_settings.pricing_config -> p_package_id ->> 'usd')::numeric, -1);
  v_list_price := case when v_curr = 'EGP' then v_egp_list else v_usd_list end;
  if v_list_price <= 0 then
    raise exception 'PRICE_NOT_CONFIGURED';
  end if;

  v_amount := v_list_price;

  if p_package_id like 'points_pack_%' then
    v_points_amount := coalesce((v_settings.pricing_config -> p_package_id ->> 'points')::int, 0);
    if v_points_amount <= 0 then
      raise exception 'POINTS_AMOUNT_NOT_CONFIGURED';
    end if;
  elsif p_package_id like 'sub_%' then
    -- Enforce single pending Prestige Pass order per user
    if exists (
      select 1 from public.topup_orders
      where user_id = v_user_id
        and status = 'pending'
        and package_id like 'sub_%'
    ) then
      raise exception 'PENDING_PRESTIGE_ORDER_EXISTS';
    end if;

    v_target_tier := case
      when p_package_id like 'sub_legendary_%' then 'legendary'
      when p_package_id like 'sub_premium_%' then 'premium'
      else 'standard'
    end;
    v_target_days := case when p_package_id like '%_yearly' then 365 else 30 end;
    v_target_rank := public.prestige_tier_rank(v_target_tier);

    select * into v_save from public.user_saves where user_id = v_user_id;
    v_sub := v_save.game_state -> 'subscription';

    if v_sub is not null then
      v_active_exp_raw := nullif(trim(coalesce(v_sub ->> 'expiresAt', '')), '');
      if v_active_exp_raw is not null then
        v_active_exp := v_active_exp_raw::timestamptz;
        if v_active_exp > now() then
          v_active_tier := coalesce(v_sub ->> 'tier', 'none');
          v_active_rank := public.prestige_tier_rank(v_active_tier);
          v_active_source := coalesce(v_sub ->> 'source', 'legacy');
          v_active_days := coalesce((v_sub ->> 'durationDays')::int, 0);
          if v_active_days <= 0 then
            if v_active_exp - now() > interval '35 days' then
              v_active_days := 365;
            else
              v_active_days := 30;
            end if;
          elsif v_active_days >= 180 then
            v_active_days := 365;
          else
            v_active_days := 30;
          end if;
        end if;
      end if;
    end if;

    if v_active_rank > 0 then
      -- Only allow strict upgrade (higher tier and/or longer duration, never lower in either)
      if not (
        v_target_rank >= v_active_rank
        and v_target_days >= v_active_days
        and (v_target_rank > v_active_rank or v_target_days > v_active_days)
      ) then
        raise exception 'PRESTIGE_TIER_LOCKED';
      end if;

      v_is_upgrade := true;
      if v_active_source = 'purchase' then
        v_credited_egp := greatest(0, coalesce((v_sub ->> 'paidEgp')::numeric, 0));
        v_credited_usd := greatest(0, coalesce((v_sub ->> 'paidUsd')::numeric, 0));
        v_credited := case when v_curr = 'EGP' then v_credited_egp else v_credited_usd end;
      else
        -- Promo, gift, admin, and legacy subscriptions give 0 cash credit
        v_credited := 0;
        v_credited_egp := 0;
        v_credited_usd := 0;
      end if;

      v_amount := round((v_list_price - v_credited)::numeric, 2);
      if v_amount <= 0 then
        raise exception 'UPGRADE_PRICE_INVALID';
      end if;
      v_credited_egp := greatest(0, round((v_egp_list - v_credited_egp)::numeric, 2));
      v_credited_usd := greatest(0, round((v_usd_list - v_credited_usd)::numeric, 2));
    else
      v_is_upgrade := false;
      v_credited := 0;
      v_amount := v_list_price;
      v_credited_egp := greatest(0, v_egp_list);
      v_credited_usd := greatest(0, v_usd_list);
    end if;
  end if;

  insert into public.topup_orders (
    user_id, package_id, currency, amount, points_amount,
    original_price, credited_amount, net_amount_charged, is_upgrade,
    credited_egp_snapshot, credited_usd_snapshot, target_tier, target_days,
    instapay_ref, receipt_path, status,
    general_exp_at_order, season_track_exp_at_order, season_id_at_order
  )
  values (
    v_user_id, p_package_id, v_curr, v_amount, v_points_amount,
    case when p_package_id like 'sub_%' then v_list_price else null end,
    case when p_package_id like 'sub_%' then v_credited else 0 end,
    case when p_package_id like 'sub_%' then v_amount else null end,
    v_is_upgrade,
    case when p_package_id like 'sub_%' then v_credited_egp else 0 end,
    case when p_package_id like 'sub_%' then v_credited_usd else 0 end,
    v_target_tier,
    v_target_days,
    v_ref, v_path, 'pending',
    greatest(0, coalesce(p_general_exp_now, 0)),
    greatest(0, coalesce(p_season_track_exp_now, 0)),
    v_curr_season_id
  )
  returning * into v_order;

  return to_jsonb(v_order);
end;
$$;

-- 5. Update owner_approve_topup_order with approval-time re-validation
--    (leaves order pending/reviewable/rejectable if no longer valid; 0 credit on reject).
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
  v_sub jsonb;
  v_active_exp_raw text;
  v_active_exp timestamptz;
  v_active_rank int := 0;
  v_active_days int := 30;
  v_target_rank int := 0;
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

  -- Lock & inspect order FIRST (before changing status) so invalid Prestige orders stay pending
  select * into v_order from public.topup_orders where id = p_order_id for update;
  if not found or v_order.status <> 'pending' then
    raise exception 'Order not found or already reviewed.';
  end if;

  if v_order.package_id like 'sub_%' then
    v_tier := coalesce(
      v_order.target_tier,
      case
        when v_order.package_id like 'sub_legendary_%' then 'legendary'
        when v_order.package_id like 'sub_premium_%' then 'premium'
        else 'standard'
      end
    );
    v_days := coalesce(
      v_order.target_days,
      case when v_order.package_id like '%_yearly' then 365 else 30 end
    );
    v_target_rank := public.prestige_tier_rank(v_tier);

    select * into v_save from public.user_saves where user_id = v_order.user_id;
    v_sub := v_save.game_state -> 'subscription';
    if v_sub is not null then
      v_active_exp_raw := nullif(trim(coalesce(v_sub ->> 'expiresAt', '')), '');
      if v_active_exp_raw is not null then
        v_active_exp := v_active_exp_raw::timestamptz;
        if v_active_exp > now() then
          v_active_rank := public.prestige_tier_rank(v_sub ->> 'tier');
          v_active_days := coalesce((v_sub ->> 'durationDays')::int, 0);
          if v_active_days <= 0 then
            v_active_days := case when v_active_exp - now() > interval '35 days' then 365 else 30 end;
          elsif v_active_days >= 180 then
            v_active_days := 365;
          else
            v_active_days := 30;
          end if;
        end if;
      end if;
    end if;

    -- Re-validate: if subscription changed since order submission and target is no longer a valid upgrade,
    -- leave the order pending (reviewable/rejectable) and credit nothing.
    if v_active_rank > 0 and not (
      v_target_rank >= v_active_rank
      and v_days >= v_active_days
      and (v_target_rank > v_active_rank or v_days > v_active_days)
    ) then
      raise exception 'PRESTIGE_ORDER_NO_LONGER_VALID';
    end if;
  end if;

  -- Atomically mark approved (idempotent single credit)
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
      'subscriptionGrant', jsonb_build_object(
        'tier', v_tier,
        'days', v_days,
        'isUpgrade', coalesce(v_order.is_upgrade, false),
        'paidEgpDelta', coalesce(nullif(v_order.credited_egp_snapshot, 0), case when v_order.currency = 'EGP' then v_order.amount else 0 end),
        'paidUsdDelta', coalesce(nullif(v_order.credited_usd_snapshot, 0), case when v_order.currency = 'USD' then v_order.amount else 0 end),
        'source', 'purchase'
      )
    );
    if v_comp_gen > 0 then
      v_payload := v_payload || jsonb_build_object('compensationGeneralExp', v_comp_gen);
    end if;
    if v_comp_track > 0 then
      v_payload := v_payload || jsonb_build_object('compensationSeasonTrackExp', v_comp_track);
    end if;

    v_title_en := case when v_order.is_upgrade then 'Upgrade Approved: 2× ' else 'Top-Up Approved: 2× ' end
      || initcap(v_tier) || ' (' || v_days || ' Days)';
    v_title_ar := case when v_order.is_upgrade then 'تمت الموافقة على الترقية: باقة 2× ' else 'تمت الموافقة: باقة 2× ' end
      || case v_tier when 'legendary' then 'الأسطورية' when 'premium' then 'المميزة' else 'العادية' end
      || ' (' || v_days || ' يوم)';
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

revoke all on function public.prestige_tier_rank(text) from public;
grant execute on function public.prestige_tier_rank(text) to authenticated;
