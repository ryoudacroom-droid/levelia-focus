-- ============================================================================
-- Levelia Focus — Top-Up Store, 2x EXP Subscriptions, Receipt Bucket,
-- Owner Direct Gift Sender & Promo Code Standard 2x Days
-- Migration: 20261220_topup_store_subscriptions_and_gifts.sql (Idempotent)
-- ============================================================================

-- 1. Private Storage Bucket for InstaPay Receipts (max 5MB, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'topup-receipts',
  'topup-receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

drop policy if exists "Users upload own topup receipts" on storage.objects;
create policy "Users upload own topup receipts"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'topup-receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users read own topup receipts" on storage.objects;
create policy "Users read own topup receipts"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'topup-receipts'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Owner reads all topup receipts" on storage.objects;
create policy "Owner reads all topup receipts"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'topup-receipts'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'owner'
    )
  );

-- 2. Single-row Store Settings Table
create table if not exists public.store_settings (
  id int primary key default 1 check (id = 1),
  instapay_link text not null default '',
  is_store_open boolean not null default true,
  pricing_config jsonb not null default jsonb_build_object(
    'sub_standard_monthly', jsonb_build_object('egp', 60, 'usd', 1),
    'sub_standard_yearly', jsonb_build_object('egp', 550, 'usd', 10),
    'sub_premium_monthly', jsonb_build_object('egp', 180, 'usd', 3),
    'sub_premium_yearly', jsonb_build_object('egp', 1650, 'usd', 30),
    'sub_legendary_monthly', jsonb_build_object('egp', 300, 'usd', 5),
    'sub_legendary_yearly', jsonb_build_object('egp', 2800, 'usd', 50),
    'crates_3star_2', jsonb_build_object('egp', 60, 'usd', 1),
    'crates_3star_10', jsonb_build_object('egp', 250, 'usd', 5),
    'crates_3star_100', jsonb_build_object('egp', 2000, 'usd', 40)
  ),
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id)
values (1)
on conflict (id) do nothing;

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
  before update on public.store_settings
  for each row execute function public.handle_updated_at();

-- 3. Top-Up Orders Table
create table if not exists public.topup_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  package_id text not null check (package_id in (
    'sub_standard_monthly',
    'sub_standard_yearly',
    'sub_premium_monthly',
    'sub_premium_yearly',
    'sub_legendary_monthly',
    'sub_legendary_yearly',
    'crates_3star_2',
    'crates_3star_10',
    'crates_3star_100'
  )),
  currency text not null check (currency in ('EGP', 'USD')),
  amount numeric not null check (amount >= 0),
  instapay_ref text not null,
  receipt_path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  rejection_reason text,
  general_exp_at_order int not null default 0 check (general_exp_at_order >= 0),
  season_track_exp_at_order int not null default 0 check (season_track_exp_at_order >= 0),
  season_id_at_order text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_topup_orders_user_created
  on public.topup_orders (user_id, created_at desc);

create index if not exists idx_topup_orders_status_created
  on public.topup_orders (status, created_at desc);

-- 4. Alter promo_codes to add standard_sub_days (STRICTLY Standard 2x tier only)
alter table public.promo_codes
  add column if not exists standard_sub_days int not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'promo_codes_standard_sub_days_check'
  ) then
    alter table public.promo_codes
      add constraint promo_codes_standard_sub_days_check check (standard_sub_days >= 0);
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
  );

-- 5. RLS & Privileges
alter table public.store_settings enable row level security;
alter table public.topup_orders enable row level security;

revoke all on table public.store_settings from public, anon, authenticated;
revoke all on table public.topup_orders from public, anon, authenticated;

grant select on table public.store_settings to anon, authenticated;
grant select on table public.topup_orders to authenticated;

drop policy if exists "Store settings readable by everyone" on public.store_settings;
create policy "Store settings readable by everyone"
  on public.store_settings
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Users read own topup orders" on public.topup_orders;
create policy "Users read own topup orders"
  on public.topup_orders
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 6. Store & Order RPCs
create or replace function public.get_store_settings()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.store_settings%rowtype;
begin
  select * into v_row from public.store_settings where id = 1;
  if not found then
    insert into public.store_settings (id) values (1) returning * into v_row;
  end if;
  return to_jsonb(v_row);
end;
$$;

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
    'crates_3star_100'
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

create or replace function public.get_my_topup_orders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_rows jsonb;
begin
  if v_user_id is null then
    raise exception 'Unauthorized.';
  end if;

  select coalesce(jsonb_agg(to_jsonb(o) order by o.created_at desc), '[]'::jsonb)
  into v_rows
  from public.topup_orders o
  where o.user_id = v_user_id;

  return v_rows;
end;
$$;

-- 7. STRICT OWNER-ONLY Store, Order & Direct Gift RPCs
create or replace function public.owner_update_store_settings(
  p_instapay_link text,
  p_is_store_open boolean,
  p_pricing_config jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_row public.store_settings%rowtype;
begin
  select p.role into v_caller_role from public.profiles p where p.id = auth.uid();
  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  if p_pricing_config is null or jsonb_typeof(p_pricing_config) <> 'object' then
    raise exception 'Invalid pricing_config.';
  end if;

  insert into public.store_settings (id, instapay_link, is_store_open, pricing_config, updated_at)
  values (1, trim(coalesce(p_instapay_link, '')), coalesce(p_is_store_open, true), p_pricing_config, now())
  on conflict (id) do update set
    instapay_link = excluded.instapay_link,
    is_store_open = excluded.is_store_open,
    pricing_config = excluded.pricing_config,
    updated_at = now()
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.owner_list_topup_orders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_rows jsonb;
begin
  select p.role into v_caller_role from public.profiles p where p.id = auth.uid();
  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  select coalesce(
    jsonb_agg(
      to_jsonb(o) || jsonb_build_object(
        'username', p.username,
        'email', u.email,
        'current_general_exp', coalesce((s.game_state -> 'general' ->> 'allTimeExp')::int, 0),
        'current_season_track_exp', coalesce(
          (s.game_state ->> 'seasonTrackExp')::int,
          (s.game_state -> 'season' ->> 'totalExp')::int,
          0
        ),
        'current_season_id', p.season_id,
        'preview_comp_general_exp', case
          when o.package_id like 'sub_%' then
            greatest(0, coalesce((s.game_state -> 'general' ->> 'allTimeExp')::int, 0) - o.general_exp_at_order)
          else 0
        end,
        'preview_comp_season_track_exp', case
          when o.package_id like 'sub_%' and o.season_id_at_order is not distinct from p.season_id then
            greatest(
              0,
              coalesce(
                (s.game_state ->> 'seasonTrackExp')::int,
                (s.game_state -> 'season' ->> 'totalExp')::int,
                0
              ) - o.season_track_exp_at_order
            )
          else 0
        end
      )
      order by o.created_at desc
    ),
    '[]'::jsonb
  )
  into v_rows
  from public.topup_orders o
  left join public.profiles p on p.id = o.user_id
  left join auth.users u on u.id = o.user_id
  left join public.user_saves s on s.user_id = o.user_id;

  return v_rows;
end;
$$;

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

  if v_order.package_id = 'crates_3star_2' then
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
    -- 2x EXP Subscriptions with automatic pending-window EXP compensation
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
    user_id,
    source_type,
    gift_key,
    title_en,
    title_ar,
    body_en,
    body_ar,
    reward_payload
  )
  values (
    v_order.user_id,
    'topup',
    null,
    v_title_en,
    v_title_ar,
    v_body_en,
    v_body_ar,
    v_payload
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

create or replace function public.owner_reject_topup_order(
  p_order_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_order public.topup_orders%rowtype;
begin
  select p.role into v_caller_role from public.profiles p where p.id = auth.uid();
  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  update public.topup_orders
  set
    status = 'rejected',
    rejection_reason = nullif(trim(coalesce(p_reason, '')), ''),
    reviewed_by = auth.uid(),
    reviewed_at = now()
  where id = p_order_id
    and status = 'pending'
  returning * into v_order;

  if not found then
    raise exception 'Order not found or already reviewed.';
  end if;

  return to_jsonb(v_order);
end;
$$;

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
  p_sub_days int default 0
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

  if v_s1 > 0 then
    v_payload := v_payload || jsonb_build_object('star1Crates', v_s1);
  end if;
  if v_s2 > 0 then
    v_payload := v_payload || jsonb_build_object('star2Crates', v_s2);
  end if;
  if v_s3 > 0 then
    v_payload := v_payload || jsonb_build_object('star3Crates', v_s3);
  end if;
  if v_exp_units > 0 then
    v_payload := v_payload || jsonb_build_object('generalExp', v_exp_units * 10);
  end if;

  if v_payload = '{}'::jsonb then
    raise exception 'At least one reward must be included.';
  end if;

  insert into public.user_inbox (
    user_id,
    source_type,
    gift_key,
    title_en,
    title_ar,
    body_en,
    body_ar,
    reward_payload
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

-- 8. Update Promo Code RPCs to support standard_sub_days (STRICTLY Standard 2x only)
drop function if exists public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int);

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
  p_standard_sub_days int default 0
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

  if v_s1 = 0 and v_s2 = 0 and v_s3 = 0 and v_exp_units = 0 and v_std_days = 0 then
    raise exception 'At least one reward must be greater than 0.';
  end if;

  if p_starts_at is not null and p_expires_at is not null and p_expires_at <= p_starts_at then
    raise exception 'Expiry date must be after start date.';
  end if;

  if p_max_uses is not null and p_max_uses <= 0 then
    raise exception 'Max uses must be greater than 0.';
  end if;

  insert into public.promo_codes (
    code,
    title_en,
    title_ar,
    star1_crates,
    star2_crates,
    star3_crates,
    general_exp_units,
    standard_sub_days,
    starts_at,
    expires_at,
    max_uses,
    created_by
  )
  values (
    v_norm_code,
    nullif(trim(coalesce(p_title_en, '')), ''),
    nullif(trim(coalesce(p_title_ar, '')), ''),
    v_s1,
    v_s2,
    v_s3,
    v_exp_units,
    v_std_days,
    p_starts_at,
    p_expires_at,
    p_max_uses,
    auth.uid()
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

  if v_code.star1_crates > 0 then
    v_payload := v_payload || jsonb_build_object('star1Crates', v_code.star1_crates);
  end if;
  if v_code.star2_crates > 0 then
    v_payload := v_payload || jsonb_build_object('star2Crates', v_code.star2_crates);
  end if;
  if v_code.star3_crates > 0 then
    v_payload := v_payload || jsonb_build_object('star3Crates', v_code.star3_crates);
  end if;
  if v_code.general_exp_units > 0 then
    v_payload := v_payload || jsonb_build_object('generalExp', v_code.general_exp_units * 10);
  end if;
  if v_code.standard_sub_days > 0 then
    v_payload := v_payload || jsonb_build_object(
      'subscriptionGrant', jsonb_build_object('tier', 'standard', 'days', v_code.standard_sub_days)
    );
  end if;

  v_title_en := coalesce(nullif(v_code.title_en, ''), 'Promo Code Reward: ' || v_code.code);
  v_title_ar := coalesce(nullif(v_code.title_ar, ''), 'مكافأة الكود: ' || v_code.code);
  v_body_en := 'You redeemed code ' || v_code.code || '. Claim your reward below!';
  v_body_ar := 'تم تفعيل الكود ' || v_code.code || ' بنجاح. استلم مكافأتك من الأسفل!';

  insert into public.user_inbox (
    user_id,
    source_type,
    gift_key,
    title_en,
    title_ar,
    body_en,
    body_ar,
    reward_payload
  )
  values (
    v_user_id,
    'code',
    null,
    v_title_en,
    v_title_ar,
    v_body_en,
    v_body_ar,
    v_payload
  )
  returning * into v_inbox_row;

  return jsonb_build_object('ok', true, 'message', to_jsonb(v_inbox_row));
end;
$$;

-- 9. Update claim_all_inbox_messages to aggregate subscriptionGrants & compensations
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
  v_comp_gen int := 0;
  v_comp_track int := 0;
  v_sub_grants jsonb := '[]'::jsonb;
  v_cosmetics jsonb := '[]'::jsonb;
  v_cos_id text;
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
    v_comp_gen := v_comp_gen + greatest(0, coalesce((v_rec.reward_payload ->> 'compensationGeneralExp')::int, 0));
    v_comp_track := v_comp_track + greatest(0, coalesce((v_rec.reward_payload ->> 'compensationSeasonTrackExp')::int, 0));

    if jsonb_typeof(v_rec.reward_payload -> 'subscriptionGrant') = 'object' then
      v_sub_grants := v_sub_grants || jsonb_build_array(v_rec.reward_payload -> 'subscriptionGrant');
    end if;

    for v_cos_id in
      select jsonb_array_elements_text(
        coalesce(v_rec.reward_payload -> 'unlockCosmeticIds', '[]'::jsonb)
      )
    loop
      if not (v_cosmetics ? v_cos_id) then
        v_cosmetics := v_cosmetics || to_jsonb(v_cos_id);
      end if;
      if v_cos_id = 'ex-first-trial-title' then
        v_grants_first_trial := true;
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
  if v_comp_gen > 0 then v_combined := v_combined || jsonb_build_object('compensationGeneralExp', v_comp_gen); end if;
  if v_comp_track > 0 then v_combined := v_combined || jsonb_build_object('compensationSeasonTrackExp', v_comp_track); end if;
  if jsonb_array_length(v_sub_grants) > 0 then
    v_combined := v_combined || jsonb_build_object('subscriptionGrants', v_sub_grants);
  end if;
  if jsonb_array_length(v_cosmetics) > 0 then
    v_combined := v_combined || jsonb_build_object('unlockCosmeticIds', v_cosmetics);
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

-- 10. Revoke PUBLIC execute & grant explicitly to authenticated
revoke all on function public.get_store_settings() from public;
revoke all on function public.submit_topup_order(text, text, text, text, int, int, text) from public;
revoke all on function public.get_my_topup_orders() from public;
revoke all on function public.owner_update_store_settings(text, boolean, jsonb) from public;
revoke all on function public.owner_list_topup_orders() from public;
revoke all on function public.owner_approve_topup_order(uuid) from public;
revoke all on function public.owner_reject_topup_order(uuid, text) from public;
revoke all on function public.owner_send_direct_gift(uuid, text, text, text, text, int, int, int, int, text, int) from public;
revoke all on function public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int, int) from public;
revoke all on function public.redeem_promo_code(text) from public;
revoke all on function public.claim_all_inbox_messages() from public;

grant execute on function public.get_store_settings() to authenticated, anon;
grant execute on function public.submit_topup_order(text, text, text, text, int, int, text) to authenticated;
grant execute on function public.get_my_topup_orders() to authenticated;
grant execute on function public.owner_update_store_settings(text, boolean, jsonb) to authenticated;
grant execute on function public.owner_list_topup_orders() to authenticated;
grant execute on function public.owner_approve_topup_order(uuid) to authenticated;
grant execute on function public.owner_reject_topup_order(uuid, text) to authenticated;
grant execute on function public.owner_send_direct_gift(uuid, text, text, text, text, int, int, int, int, text, int) to authenticated;
grant execute on function public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int, int) to authenticated;
grant execute on function public.redeem_promo_code(text) to authenticated;
grant execute on function public.claim_all_inbox_messages() to authenticated;
