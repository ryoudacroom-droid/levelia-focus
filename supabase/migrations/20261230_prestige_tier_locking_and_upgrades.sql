-- ============================================================================
-- Levelia Focus — Prestige Tier Locking & Price-Difference Upgrades
-- Migration: 20261230_prestige_tier_locking_and_upgrades.sql (Idempotent)
--
-- REVIEWABLE MIGRATION ONLY — DO NOT EXECUTE WITHOUT OWNER APPROVAL.
--
-- CREDIT-CHAIN RULE (SERVER-AUTHORITATIVE MONEY LOGIC):
-- 1. Money credit NEVER comes from user_saves.game_state -> subscription
--    (which the client can edit). user_saves is used ONLY for tier/expiry/
--    plan-length lock checks.
-- 2. At order creation (submit_topup_order), credit comes from the user's
--    LATEST approved sub_% order that is still active:
--      coalesce(chain_started_at, reviewed_at)
--        + coalesce(target_days, 30 or 365 derived from package_id) * interval '1 day' > now()
--    Credit = that single latest order's (credited_amount + coalesce(net_amount_charged, amount)).
--    We NEVER sum multiple orders, because each upgrade order already carries
--    the prior chain value inside credited_amount + net_amount_charged.
-- 3. Same currency ONLY (no FX conversion). Cross-currency = 0 credit.
--    Expired latest order = 0 credit. Promo/gift/admin passes have no order
--    rows and therefore naturally give 0 credit.
-- 4. `chain_started_at` is frozen on the order row by the server (kept from
--    the prior chain order on upgrades, set to now() on approval for fresh
--    orders) so upgrade expiry is anchored to the true chain start instead of
--    resetting to reviewed_at.
-- 5. LIMITATIONS / CASES NOT COVERED BY THIS RULE:
--    - Approved-but-not-yet-claimed passes: the order row exists as approved
--      before the player claims it from Inbox; its chain timer starts at
--      approval time (reviewed_at/chain_started_at) rather than claim time.
--    - A paid Standard pass paused under a gifted Premium pass: the latest
--      approved order is still checked against its own chain_started_at +
--      target_days wall clock, which does not pause when a gift overlays it.
--    - Legacy accounts already merged before this migration are NOT rewritten.
--    - Legacy approved orders created before this migration have
--      chain_started_at = NULL and fall back to reviewed_at.
--
-- ADDITIONAL GUARANTEES:
-- - Replaces credited_egp_snapshot/credited_usd_snapshot with paid_egp_delta
--   and paid_usd_delta (stores ONLY what the user actually paid in the order
--   currency; the other currency stays 0).
-- - Pre-checks for duplicate pending Prestige orders before creating the
--   partial unique index (raises an exception listing offending user_ids;
--   never auto-rejects or deletes rows).
-- - is_upgrade = (credited_amount > 0). Full-price purchases on top of a
--   gifted/promo pass have is_upgrade = false.
-- - Uses the pass's real plan length (no rounding to 30/365), so a 7-day
--   gifted pass does not block a same-tier 30-day or 365-day purchase.
-- - Re-validates at approval time with FOR UPDATE row lock; if an upgrade's
--   active pass or credit basis no longer exists, leaves the order pending
--   (reviewable/rejectable), credits nothing, and raises
--   'PRESTIGE_ORDER_NO_LONGER_VALID'.
-- - Signatures of submit_topup_order and owner_approve_topup_order match
--   20261227_phase4_store_points_packs_and_rewards.sql exactly so CREATE OR
--   REPLACE replaces rather than overloads.
-- ============================================================================

-- 1. Additive columns on public.topup_orders
alter table public.topup_orders
  add column if not exists original_price numeric,
  add column if not exists credited_amount numeric not null default 0,
  add column if not exists net_amount_charged numeric,
  add column if not exists is_upgrade boolean not null default false,
  add column if not exists paid_egp_delta numeric not null default 0,
  add column if not exists paid_usd_delta numeric not null default 0,
  add column if not exists chain_started_at timestamptz,
  add column if not exists target_tier text,
  add column if not exists target_days int;

-- 2. Pre-check & partial unique index: max ONE pending Prestige Pass order per user
do $$
declare
  v_dup_users text;
begin
  select string_agg(user_id::text, ', ' order by user_id::text)
  into v_dup_users
  from (
    select user_id
    from public.topup_orders
    where status = 'pending' and package_id like 'sub_%'
    group by user_id
    having count(*) > 1
  ) d;

  if v_dup_users is not null then
    raise exception 'Cannot create idx_topup_orders_one_pending_prestige_per_user: duplicate pending Prestige orders exist for user_ids: %', v_dup_users;
  end if;
end $$;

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

-- 4. Update submit_topup_order (signature identical to 20261227)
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
  v_prev_order public.topup_orders%rowtype;
  v_prev_days int := 30;
  v_prev_anchor timestamptz;
  v_prev_end timestamptz;
  v_curr text := upper(trim(coalesce(p_currency, '')));
  v_ref text := trim(coalesce(p_instapay_ref, ''));
  v_path text := trim(coalesce(p_receipt_path, ''));
  v_list_price numeric;
  v_amount numeric;
  v_credited numeric := 0;
  v_paid_egp_delta numeric := 0;
  v_paid_usd_delta numeric := 0;
  v_chain_started_at timestamptz := null;
  v_is_upgrade boolean := false;
  v_points_amount int := 0;
  v_target_tier text := null;
  v_target_days int := null;
  v_active_tier text := 'none';
  v_active_exp_raw text;
  v_active_start_raw text;
  v_active_exp timestamptz;
  v_active_start timestamptz;
  v_active_days int := 0;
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

  v_list_price := case
    when v_curr = 'EGP' then coalesce((v_settings.pricing_config -> p_package_id ->> 'egp')::numeric, -1)
    else coalesce((v_settings.pricing_config -> p_package_id ->> 'usd')::numeric, -1)
  end;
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

    -- Read user_saves ONLY for active tier / expiry / real plan-length lock check (NEVER for money!)
    select * into v_save from public.user_saves where user_id = v_user_id;
    v_sub := v_save.game_state -> 'subscription';

    if v_sub is not null then
      v_active_exp_raw := nullif(trim(coalesce(v_sub ->> 'expiresAt', '')), '');
      if v_active_exp_raw is not null then
        v_active_exp := v_active_exp_raw::timestamptz;
        if v_active_exp > now() then
          v_active_tier := coalesce(v_sub ->> 'tier', 'none');
          v_active_rank := public.prestige_tier_rank(v_active_tier);
          -- Use real plan length without rounding to 30 or 365
          v_active_days := coalesce((v_sub ->> 'durationDays')::int, 0);
          if v_active_days <= 0 then
            v_active_start_raw := nullif(trim(coalesce(v_sub ->> 'startedAt', '')), '');
            if v_active_start_raw is not null then
              v_active_start := v_active_start_raw::timestamptz;
              v_active_days := greatest(1, ceil(extract(epoch from (v_active_exp - v_active_start)) / 86400.0)::int);
            else
              v_active_days := greatest(1, ceil(extract(epoch from (v_active_exp - now())) / 86400.0)::int);
            end if;
          end if;
        end if;
      end if;
    end if;

    if v_active_rank > 0 then
      -- Only allow step up (higher tier and/or longer real plan length, never lower in either)
      if not (
        v_target_rank >= v_active_rank
        and v_target_days >= v_active_days
        and (v_target_rank > v_active_rank or v_target_days > v_active_days)
      ) then
        raise exception 'PRESTIGE_TIER_LOCKED';
      end if;

      -- Server-authoritative credit chain from public.topup_orders ONLY (latest active approved sub_% order)
      select * into v_prev_order
      from public.topup_orders
      where user_id = v_user_id
        and status = 'approved'
        and package_id like 'sub_%'
        and reviewed_at is not null
      order by reviewed_at desc
      limit 1;

      if found then
        v_prev_days := coalesce(
          v_prev_order.target_days,
          case when v_prev_order.package_id like '%_yearly' then 365 else 30 end
        );
        v_prev_anchor := coalesce(v_prev_order.chain_started_at, v_prev_order.reviewed_at);
        v_prev_end := v_prev_anchor + (v_prev_days * interval '1 day');

        -- Same currency only (no FX conversion) and not expired
        if v_prev_end > now() and upper(trim(coalesce(v_prev_order.currency, ''))) = v_curr then
          v_credited := round((
            coalesce(v_prev_order.credited_amount, 0)
            + coalesce(v_prev_order.net_amount_charged, v_prev_order.amount, 0)
          )::numeric, 2);
          if v_credited > 0 then
            v_chain_started_at := v_prev_anchor;
          else
            v_credited := 0;
            v_chain_started_at := null;
          end if;
        end if;
      end if;
    end if;

    -- is_upgrade is true ONLY when real credit (> 0) is applied
    v_is_upgrade := (v_credited > 0);
    if v_is_upgrade then
      v_amount := round((v_list_price - v_credited)::numeric, 2);
      if v_amount <= 0 then
        raise exception 'UPGRADE_PRICE_INVALID';
      end if;
    else
      v_amount := v_list_price;
    end if;

    -- Record ONLY what the user actually pays in the order currency (other stays 0)
    v_paid_egp_delta := case when v_curr = 'EGP' then v_amount else 0 end;
    v_paid_usd_delta := case when v_curr = 'USD' then v_amount else 0 end;
  end if;

  insert into public.topup_orders (
    user_id, package_id, currency, amount, points_amount,
    original_price, credited_amount, net_amount_charged, is_upgrade,
    paid_egp_delta, paid_usd_delta, chain_started_at, target_tier, target_days,
    instapay_ref, receipt_path, status,
    general_exp_at_order, season_track_exp_at_order, season_id_at_order
  )
  values (
    v_user_id, p_package_id, v_curr, v_amount, v_points_amount,
    case when p_package_id like 'sub_%' then v_list_price else null end,
    case when p_package_id like 'sub_%' then v_credited else 0 end,
    case when p_package_id like 'sub_%' then v_amount else null end,
    v_is_upgrade,
    case when p_package_id like 'sub_%' then v_paid_egp_delta else 0 end,
    case when p_package_id like 'sub_%' then v_paid_usd_delta else 0 end,
    case when p_package_id like 'sub_%' then v_chain_started_at else null end,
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

-- 5. Update owner_approve_topup_order (signature identical to 20261227)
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
  v_prev_order public.topup_orders%rowtype;
  v_prev_days int := 30;
  v_prev_anchor timestamptz;
  v_prev_end timestamptz;
  v_prev_chain_value numeric := 0;
  v_profile public.profiles%rowtype;
  v_save public.user_saves%rowtype;
  v_sub jsonb;
  v_active_exp_raw text;
  v_active_start_raw text;
  v_active_exp timestamptz;
  v_active_start timestamptz;
  v_active_rank int := 0;
  v_active_days int := 0;
  v_target_rank int := 0;
  v_is_real_upgrade boolean := false;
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
    v_is_real_upgrade := (coalesce(v_order.credited_amount, 0) > 0);

    select * into v_save from public.user_saves where user_id = v_order.user_id;
    v_sub := v_save.game_state -> 'subscription';
    if v_sub is not null then
      v_active_exp_raw := nullif(trim(coalesce(v_sub ->> 'expiresAt', '')), '');
      if v_active_exp_raw is not null then
        v_active_exp := v_active_exp_raw::timestamptz;
        if v_active_exp > now() then
          v_active_rank := public.prestige_tier_rank(v_sub ->> 'tier');
          -- Real plan length without rounding to 30 or 365
          v_active_days := coalesce((v_sub ->> 'durationDays')::int, 0);
          if v_active_days <= 0 then
            v_active_start_raw := nullif(trim(coalesce(v_sub ->> 'startedAt', '')), '');
            if v_active_start_raw is not null then
              v_active_start := v_active_start_raw::timestamptz;
              v_active_days := greatest(1, ceil(extract(epoch from (v_active_exp - v_active_start)) / 86400.0)::int);
            else
              v_active_days := greatest(1, ceil(extract(epoch from (v_active_exp - now())) / 86400.0)::int);
            end if;
          end if;
        end if;
      end if;
    end if;

    -- Re-validate active tier/plan-length step up
    if v_active_rank > 0 and not (
      v_target_rank >= v_active_rank
      and v_days >= v_active_days
      and (v_target_rank > v_active_rank or v_days > v_active_days)
    ) then
      raise exception 'PRESTIGE_ORDER_NO_LONGER_VALID';
    end if;

    -- Never grant a full pass at a discounted price if active pass or credit basis disappeared
    if coalesce(v_order.is_upgrade, false) or v_is_real_upgrade then
      if v_active_rank <= 0 then
        raise exception 'PRESTIGE_ORDER_NO_LONGER_VALID';
      end if;

      select * into v_prev_order
      from public.topup_orders
      where user_id = v_order.user_id
        and id <> v_order.id
        and status = 'approved'
        and package_id like 'sub_%'
        and reviewed_at is not null
      order by reviewed_at desc
      limit 1;

      if not found then
        raise exception 'PRESTIGE_ORDER_NO_LONGER_VALID';
      end if;

      v_prev_days := coalesce(
        v_prev_order.target_days,
        case when v_prev_order.package_id like '%_yearly' then 365 else 30 end
      );
      v_prev_anchor := coalesce(v_prev_order.chain_started_at, v_prev_order.reviewed_at);
      v_prev_end := v_prev_anchor + (v_prev_days * interval '1 day');
      v_prev_chain_value := round((
        coalesce(v_prev_order.credited_amount, 0)
        + coalesce(v_prev_order.net_amount_charged, v_prev_order.amount, 0)
      )::numeric, 2);

      if v_prev_end <= now()
        or upper(trim(coalesce(v_prev_order.currency, ''))) <> upper(trim(coalesce(v_order.currency, '')))
        or v_prev_chain_value < coalesce(v_order.credited_amount, 0)
      then
        raise exception 'PRESTIGE_ORDER_NO_LONGER_VALID';
      end if;
    end if;
  end if;

  -- Atomically mark approved (idempotent single credit) and freeze chain_started_at
  update public.topup_orders
  set
    status = 'approved',
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    chain_started_at = case
      when package_id like 'sub_%' then coalesce(chain_started_at, now())
      else chain_started_at
    end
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
        'isUpgrade', v_is_real_upgrade,
        'paidEgpDelta', case
          when upper(trim(coalesce(v_order.currency, ''))) = 'EGP'
          then coalesce(nullif(v_order.paid_egp_delta, 0), v_order.net_amount_charged, v_order.amount, 0)
          else 0
        end,
        'paidUsdDelta', case
          when upper(trim(coalesce(v_order.currency, ''))) = 'USD'
          then coalesce(nullif(v_order.paid_usd_delta, 0), v_order.net_amount_charged, v_order.amount, 0)
          else 0
        end,
        'source', 'purchase'
      )
    );
    if v_comp_gen > 0 then
      v_payload := v_payload || jsonb_build_object('compensationGeneralExp', v_comp_gen);
    end if;
    if v_comp_track > 0 then
      v_payload := v_payload || jsonb_build_object('compensationSeasonTrackExp', v_comp_track);
    end if;

    v_title_en := case when v_is_real_upgrade then 'Upgrade Approved: 2× ' else 'Top-Up Approved: 2× ' end
      || initcap(v_tier) || ' (' || v_days || ' Days)';
    v_title_ar := case when v_is_real_upgrade then 'تمت الموافقة على الترقية: باقة 2× ' else 'تمت الموافقة: باقة 2× ' end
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
