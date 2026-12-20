-- ============================================================================
-- Levelia Focus — Consolidated Bulk Registration of 24 Shop/Admin 3D Avatars
-- Migration: 20261225_bulk_register_3d_avatars.sql (Idempotent)
-- Run ONCE in Supabase SQL Editor.
-- ============================================================================

-- 1. Expand topup_orders package_id check constraint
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

-- 2. Merge default pricing for all 17 newly added avatars WITHOUT overwriting
--    any existing prices or adminOnly toggles already saved by the Owner.
update public.store_settings
set pricing_config = jsonb_build_object(
  'avatar_arcane_mage', jsonb_build_object('egp', 90, 'usd', 2, 'points', 1800),
  'avatar_azure_sentinel', jsonb_build_object('egp', 90, 'usd', 2, 'points', 1800),
  'avatar_hooded_mage', jsonb_build_object('egp', 90, 'usd', 2, 'points', 1800),
  'avatar_flower_girl', jsonb_build_object('egp', 100, 'usd', 2, 'points', 2000),
  'avatar_royal_butler', jsonb_build_object('egp', 110, 'usd', 2.5, 'points', 2200),
  'avatar_hinata', jsonb_build_object('egp', 120, 'usd', 2.5, 'points', 2500),
  'avatar_rem', jsonb_build_object('egp', 120, 'usd', 2.5, 'points', 2500),
  'avatar_mikasa_ackerman', jsonb_build_object('egp', 140, 'usd', 3, 'points', 2800),
  'avatar_violet_evergarden', jsonb_build_object('egp', 140, 'usd', 3, 'points', 2800),
  'avatar_yor_forger', jsonb_build_object('egp', 150, 'usd', 3, 'points', 3000),
  'avatar_captain_america', jsonb_build_object('egp', 160, 'usd', 3.5, 'points', 3200),
  'avatar_loki', jsonb_build_object('egp', 175, 'usd', 3.5, 'points', 3500),
  'avatar_spider_man', jsonb_build_object('egp', 190, 'usd', 4, 'points', 3800),
  'avatar_naruto_sage_mode', jsonb_build_object('egp', 200, 'usd', 4, 'points', 4000),
  'avatar_sasuke_uchiha', jsonb_build_object('egp', 200, 'usd', 4, 'points', 4000),
  'avatar_madara_uchiha', jsonb_build_object('egp', 225, 'usd', 4.5, 'points', 4500),
  'avatar_luffy_gear_5', jsonb_build_object('egp', 250, 'usd', 5, 'points', 5000)
) || coalesce(pricing_config, '{}'::jsonb)
where id = 1;

-- 3. Update submit_topup_order with full avatar allow-list & dynamic adminOnly check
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

-- 4. Update owner_approve_topup_order EN/AR display names for all 24 avatars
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

  if v_order.package_id like 'avatar_%' then
    v_avatar_id := substring(v_order.package_id from 8);
    v_avatar_name_en := case v_avatar_id
      when 'formal_girl' then 'Formal Girl'
      when 'cyber_runner' then 'Cyber Runner'
      when 'sung_jinwoo' then 'Sung Jinwoo'
      when 'yamato_hybrid' then 'Yamato'
      when 'kaido_hybrid' then 'Kaido'
      when 'character_01' then 'Character 01'
      when 'kaito' then 'Kaito'
      when 'arcane_mage' then 'Arcane Mage'
      when 'azure_sentinel' then 'Azure Sentinel'
      when 'hooded_mage' then 'Hooded Mage'
      when 'flower_girl' then 'Flower Girl'
      when 'royal_butler' then 'Royal Butler'
      when 'hinata' then 'Hinata'
      when 'rem' then 'Rem'
      when 'mikasa_ackerman' then 'Mikasa Ackerman'
      when 'violet_evergarden' then 'Violet Evergarden'
      when 'yor_forger' then 'Yor Forger'
      when 'captain_america' then 'Captain America'
      when 'loki' then 'Loki'
      when 'spider_man' then 'Spider-Man'
      when 'naruto_sage_mode' then 'Naruto Sage Mode'
      when 'sasuke_uchiha' then 'Sasuke Uchiha'
      when 'madara_uchiha' then 'Madara Uchiha'
      when 'luffy_gear_5' then 'Luffy Gear 5'
      else initcap(replace(v_avatar_id, '_', ' '))
    end;
    v_avatar_name_ar := case v_avatar_id
      when 'formal_girl' then 'الفتاة الرسمية'
      when 'cyber_runner' then 'سايبر رانر'
      when 'sung_jinwoo' then 'سونغ جينوو'
      when 'yamato_hybrid' then 'ياماتو'
      when 'kaido_hybrid' then 'كايدو'
      when 'character_01' then 'الشخصية 01'
      when 'kaito' then 'كايتو'
      when 'arcane_mage' then 'ساحر الأركان'
      when 'azure_sentinel' then 'الحارس اللازوردي'
      when 'hooded_mage' then 'الساحر المقنّع'
      when 'flower_girl' then 'فتاة الزهور'
      when 'royal_butler' then 'النادل الملكي'
      when 'hinata' then 'هيناتا'
      when 'rem' then 'ريم'
      when 'mikasa_ackerman' then 'ميكاسا أكرمان'
      when 'violet_evergarden' then 'فايوليت إيفرغاردن'
      when 'yor_forger' then 'يور فورجر'
      when 'captain_america' then 'كابتن أمريكا'
      when 'loki' then 'لوكي'
      when 'spider_man' then 'سبايدرمان'
      when 'naruto_sage_mode' then 'ناروتو طور الناسك'
      when 'sasuke_uchiha' then 'ساسكي أوتشيها'
      when 'madara_uchiha' then 'مادارا أوتشيها'
      when 'luffy_gear_5' then 'لوفي جير 5'
      else v_avatar_name_en
    end;
    v_payload := jsonb_build_object('unlockAvatarIds', jsonb_build_array(v_avatar_id));
    v_title_en := '3D Avatar Unlocked: ' || v_avatar_name_en;
    v_title_ar := 'تمت الموافقة: شخصية 3D — ' || v_avatar_name_ar;
    v_body_en := 'Your InstaPay payment was verified! Claim below to permanently unlock ' || v_avatar_name_en || ' (3D Avatar).';
    v_body_ar := 'تم تأكيد تحويل InstaPay! اضغط استلام بالأسفل لفتح شخصية ' || v_avatar_name_ar || ' (3D) نهائياً في حسابك.';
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
