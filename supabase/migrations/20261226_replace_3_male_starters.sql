-- ============================================================================
-- Levelia Focus — Replace 3 Old Male Starters with arcane_mage, azure_sentinel,
-- hooded_mage (free starters — removed from Store & Owner pricing_config)
-- Migration: 20261226_replace_3_male_starters.sql (Idempotent)
-- Safe whether or not 20261225_bulk_register_3d_avatars.sql has already run.
-- ============================================================================

-- 1. Remove the 3 promoted starters from store_settings.pricing_config
update public.store_settings
set pricing_config = coalesce(pricing_config, '{}'::jsonb)
  - 'avatar_arcane_mage'
  - 'avatar_azure_sentinel'
  - 'avatar_hooded_mage'
where id = 1;

-- 2. Update topup_orders package_id check constraint (excludes the 3 promoted starters)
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
    'avatar_formal_girl',
    'avatar_cyber_runner',
    'avatar_sung_jinwoo',
    'avatar_yamato_hybrid',
    'avatar_kaido_hybrid',
    'avatar_character_01',
    'avatar_kaito',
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

-- 3. Update submit_topup_order allow-list (excludes the 3 promoted starters)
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
  v_admin_only boolean := false;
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
    'avatar_formal_girl',
    'avatar_cyber_runner',
    'avatar_sung_jinwoo',
    'avatar_yamato_hybrid',
    'avatar_kaido_hybrid',
    'avatar_character_01',
    'avatar_kaito',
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
  ) then
    raise exception 'INVALID_PACKAGE';
  end if;

  v_admin_only := coalesce((v_settings.pricing_config -> p_package_id ->> 'adminOnly')::boolean, false);
  if v_admin_only then
    raise exception 'ADMIN_ONLY_AVATAR';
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
  if v_amount < 0 then
    raise exception 'PRICE_NOT_CONFIGURED';
  end if;

  insert into public.topup_orders (
    user_id, package_id, currency, amount, instapay_ref, receipt_path, status,
    general_exp_at_order, season_track_exp_at_order, season_id_at_order
  )
  values (
    v_user_id, p_package_id, v_curr, v_amount, v_ref, v_path, 'pending',
    greatest(0, coalesce(p_general_exp_now, 0)),
    greatest(0, coalesce(p_season_track_exp_now, 0)),
    v_curr_season_id
  )
  returning * into v_order;

  return to_jsonb(v_order);
end;
$$;
