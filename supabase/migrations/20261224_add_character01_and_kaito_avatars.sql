-- ============================================================================
-- Levelia Focus — Add Character 01 (Owner-Toggleable Admin Exclusive) & Kaito
-- Migration: 20261224_add_character01_and_kaito_avatars.sql (Idempotent)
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
    'avatar_kaito'
  ));

-- 2. Merge default pricing WITHOUT overwriting existing Owner-customized values
update public.store_settings
set pricing_config = jsonb_build_object(
  'avatar_character_01', jsonb_build_object('egp', 350, 'usd', 7, 'points', 5000, 'adminOnly', true),
  'avatar_kaito', jsonb_build_object('egp', 120, 'usd', 2.5, 'points', 2500)
) || coalesce(pricing_config, '{}'::jsonb)
where id = 1;

-- 3. Update submit_topup_order (blocks buying any avatar with adminOnly = true)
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
    'avatar_kaito'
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
    user_id,
    package_id,
    currency,
    amount,
    instapay_ref,
    receipt_path,
    status,
    general_exp_at_order,
    season_track_exp_at_order,
    season_id_at_order
  )
  values (
    v_user_id,
    p_package_id,
    v_curr,
    v_amount,
    v_ref,
    v_path,
    'pending',
    greatest(0, coalesce(p_general_exp_now, 0)),
    greatest(0, coalesce(p_season_track_exp_now, 0)),
    v_curr_season_id
  )
  returning * into v_order;

  return to_jsonb(v_order);
end;
$$;

-- 4. Update owner_approve_topup_order names for character_01 and kaito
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
  set
    status = 'approved',
    reviewed_by = auth.uid(),
    reviewed_at = now()
  where id = p_order_id
    and status = 'pending'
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
