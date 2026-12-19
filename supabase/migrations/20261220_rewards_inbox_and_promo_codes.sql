-- ============================================================================
-- Levelia Focus — Rewards Inbox, Owner-Only Promo Codes & First Trial Gift
-- Migration: 20261220_rewards_inbox_and_promo_codes.sql (Idempotent)
-- ============================================================================

-- 1. Disable silent auto-unlock of First Trial on NEW sign-ups
--    (Existing users keep is_first_trial = true untouched; new users receive
--     & claim the First Trial Trio + 3x 1★ crates from their Rewards Inbox.)
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('app.bypass_profile_guard', true) = 'true'
     or current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if lower(trim(new.username)) = 'hamzaelsheikh' then
      new.role := 'owner';
    else
      new.role := 'user';
    end if;

    new.is_first_trial := false;
    new.is_promoter := false;
    new.top3_finishes := 0;
    new.reset_nonce := 0;
  elsif tg_op = 'UPDATE' then
    new.role := old.role;
    new.is_promoter := old.is_promoter;
    new.is_first_trial := old.is_first_trial;
    new.top3_finishes := old.top3_finishes;
    new.reset_nonce := old.reset_nonce;
  end if;

  return new;
end;
$$;

-- 2. promo_codes Table (strictly Owner-managed via SECURITY DEFINER RPCs)
create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  title_en text,
  title_ar text,
  star1_crates int not null default 0 check (star1_crates >= 0),
  star2_crates int not null default 0 check (star2_crates >= 0),
  star3_crates int not null default 0 check (star3_crates >= 0),
  general_exp_units int not null default 0 check (general_exp_units >= 0),
  starts_at timestamptz,
  expires_at timestamptz,
  max_uses int check (max_uses is null or max_uses > 0),
  used_count int not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint promo_codes_nonempty_code check (length(trim(code)) >= 2),
  constraint promo_codes_uppercase_code check (code = upper(trim(code))),
  constraint promo_codes_has_reward check (
    star1_crates > 0
    or star2_crates > 0
    or star3_crates > 0
    or general_exp_units > 0
  ),
  constraint promo_codes_valid_window check (
    starts_at is null
    or expires_at is null
    or expires_at > starts_at
  )
);

-- 3. promo_code_redemptions Table (prevents duplicate redemption per user/code)
create table if not exists public.promo_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.promo_codes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redeemed_at timestamptz not null default now(),
  constraint promo_code_redemptions_unique unique (code_id, user_id)
);

create index if not exists idx_promo_redemptions_user
  on public.promo_code_redemptions (user_id);

-- 4. user_inbox Table (supports Promo Codes, App Gifts, and future Top-Up/Recharge)
create table if not exists public.user_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('code', 'gift', 'topup')),
  gift_key text,
  title_en text not null,
  title_ar text not null,
  body_en text not null,
  body_ar text not null,
  reward_payload jsonb not null default '{}'::jsonb,
  claimed boolean not null default false,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_user_inbox_unique_gift_key
  on public.user_inbox (user_id, gift_key)
  where gift_key is not null;

create index if not exists idx_user_inbox_user_status
  on public.user_inbox (user_id, claimed asc, created_at desc);

-- 5. Strict Privileges & RLS
alter table public.promo_codes enable row level security;
alter table public.promo_code_redemptions enable row level security;
alter table public.user_inbox enable row level security;

revoke all on table public.promo_codes from public, anon, authenticated;
revoke all on table public.promo_code_redemptions from public, anon, authenticated;
revoke all on table public.user_inbox from public, anon, authenticated;

grant select on table public.user_inbox to authenticated;

drop policy if exists "Users can read own inbox" on public.user_inbox;
create policy "Users can read own inbox"
  on public.user_inbox
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- 6. STRICT OWNER-ONLY Promo Code RPCs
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
  p_max_uses int default null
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
  v_row public.promo_codes%rowtype;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  v_norm_code := upper(trim(coalesce(p_code, '')));
  if length(v_norm_code) < 2 then
    raise exception 'Code must be at least 2 characters.';
  end if;

  if v_s1 = 0 and v_s2 = 0 and v_s3 = 0 and v_exp_units = 0 then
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
    p_starts_at,
    p_expires_at,
    p_max_uses,
    auth.uid()
  )
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.owner_list_promo_codes()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_rows jsonb;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at desc), '[]'::jsonb)
  into v_rows
  from public.promo_codes c;

  return v_rows;
end;
$$;

create or replace function public.owner_toggle_promo_code(
  p_code_id uuid,
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_row public.promo_codes%rowtype;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  update public.promo_codes
  set is_active = coalesce(p_is_active, false)
  where id = p_code_id
  returning * into v_row;

  if not found then
    raise exception 'Promo code not found.';
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.owner_delete_promo_code(
  p_code_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  delete from public.promo_codes
  where id = p_code_id;

  if not found then
    raise exception 'Promo code not found.';
  end if;

  return jsonb_build_object('ok', true, 'id', p_code_id);
end;
$$;

-- 7. User RPC: redeem_promo_code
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

  select * into v_code
  from public.promo_codes
  where code = v_norm_code
  for update;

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

  update public.promo_codes
  set used_count = used_count + 1
  where id = v_code.id;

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

  return jsonb_build_object(
    'ok', true,
    'message', to_jsonb(v_inbox_row)
  );
end;
$$;

-- 8. User RPCs: claim_inbox_message & claim_all_inbox_messages (atomic double-claim safe)
create or replace function public.claim_inbox_message(
  p_message_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_row public.user_inbox%rowtype;
  v_grants_first_trial boolean := false;
begin
  if v_user_id is null then
    raise exception 'Unauthorized.';
  end if;

  update public.user_inbox
  set
    claimed = true,
    claimed_at = now()
  where id = p_message_id
    and user_id = v_user_id
    and claimed = false
  returning * into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'ALREADY_CLAIMED_OR_NOT_FOUND');
  end if;

  if coalesce(v_row.reward_payload -> 'unlockCosmeticIds', '[]'::jsonb) ? 'ex-first-trial-title' then
    perform set_config('app.bypass_profile_guard', 'true', true);
    update public.profiles
    set is_first_trial = true, updated_at = now()
    where id = v_user_id;
    v_grants_first_trial := true;
  end if;

  return jsonb_build_object(
    'ok', true,
    'message', to_jsonb(v_row),
    'reward_payload', v_row.reward_payload,
    'granted_first_trial', v_grants_first_trial
  );
end;
$$;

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
    set
      claimed = true,
      claimed_at = now()
    where user_id = v_user_id
      and claimed = false
    returning *
  loop
    v_rows := v_rows || jsonb_build_array(to_jsonb(v_rec));
    v_s1 := v_s1 + greatest(0, coalesce((v_rec.reward_payload ->> 'star1Crates')::int, 0));
    v_s2 := v_s2 + greatest(0, coalesce((v_rec.reward_payload ->> 'star2Crates')::int, 0));
    v_s3 := v_s3 + greatest(0, coalesce((v_rec.reward_payload ->> 'star3Crates')::int, 0));
    v_gen_exp := v_gen_exp + greatest(0, coalesce((v_rec.reward_payload ->> 'generalExp')::int, 0));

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

  if v_s1 > 0 then
    v_combined := v_combined || jsonb_build_object('star1Crates', v_s1);
  end if;
  if v_s2 > 0 then
    v_combined := v_combined || jsonb_build_object('star2Crates', v_s2);
  end if;
  if v_s3 > 0 then
    v_combined := v_combined || jsonb_build_object('star3Crates', v_s3);
  end if;
  if v_gen_exp > 0 then
    v_combined := v_combined || jsonb_build_object('generalExp', v_gen_exp);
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

-- 9. User RPC: sync_first_trial_inbox_gift (idempotent once-ever via gift_key)
create or replace function public.sync_first_trial_inbox_gift(
  p_has_first_trial boolean default false,
  p_is_existing_account boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_profile_first_trial boolean := false;
  v_first_trial_open boolean := false;
  v_has_existing_gift boolean := false;
  v_has_welcome_gift boolean := false;
begin
  if v_user_id is null then
    raise exception 'Unauthorized.';
  end if;

  select coalesce(p.is_first_trial, false) into v_profile_first_trial
  from public.profiles p
  where p.id = v_user_id;

  select coalesce((a.value)::boolean, false) into v_first_trial_open
  from public.app_settings a
  where a.key = 'first_trial_open';

  select exists (
    select 1 from public.user_inbox i
    where i.user_id = v_user_id and i.gift_key = 'first_trial_existing_3x_star1'
  ) into v_has_existing_gift;

  select exists (
    select 1 from public.user_inbox i
    where i.user_id = v_user_id and i.gift_key = 'first_trial_welcome_pack'
  ) into v_has_welcome_gift;

  if v_has_existing_gift or v_has_welcome_gift then
    return jsonb_build_object('ok', true, 'inserted', false, 'gift_key', null);
  end if;

  -- Existing accounts or users who already own First Trial keep all cosmetics untouched
  -- and receive 3x 1★ Crates only.
  if v_profile_first_trial or coalesce(p_has_first_trial, false) or coalesce(p_is_existing_account, false) then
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
      'gift',
      'first_trial_existing_3x_star1',
      'First Trial Appreciation Gift',
      'هدية تقدير التجربة الأولى',
      'Thank you for being an early Levelia Focus pioneer! Your existing cosmetics remain untouched — claim 3× 1★ Crates as a bonus gift.',
      'شكراً لكونك من أوائل روّاد Levelia Focus! مقتنياتك الحالية محفوظة كما هي — استلم 3× صناديق 1★ كهدية إضافية.',
      jsonb_build_object('star1Crates', 3)
    )
    on conflict (user_id, gift_key) where gift_key is not null do nothing;

    return jsonb_build_object('ok', true, 'inserted', true, 'gift_key', 'first_trial_existing_3x_star1');
  end if;

  -- New users joining while First Trial window is OPEN receive Trio + 3x 1★ Crates in Inbox
  if v_first_trial_open then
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
      'gift',
      'first_trial_welcome_pack',
      'First Trial Welcome Gift',
      'هدية الترحيب للتجربة الأولى',
      'Welcome to Levelia Focus! Claim your exclusive First Trial Trio (First Trial, Trial Crest, Platinum Pearl) plus 3× 1★ Crates.',
      'مرحباً بك في Levelia Focus! استلم طقم First Trial الحصري (First Trial, Trial Crest, Platinum Pearl) بالإضافة إلى 3× صناديق 1★.',
      jsonb_build_object(
        'star1Crates', 3,
        'unlockCosmeticIds', jsonb_build_array(
          'ex-first-trial-title',
          'ex-first-trial-frame',
          'ex-first-trial-color'
        )
      )
    )
    on conflict (user_id, gift_key) where gift_key is not null do nothing;

    return jsonb_build_object('ok', true, 'inserted', true, 'gift_key', 'first_trial_welcome_pack');
  end if;

  return jsonb_build_object('ok', true, 'inserted', false, 'gift_key', null);
end;
$$;

-- 10. Revoke default PUBLIC execute & grant explicitly to authenticated
revoke all on function public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int) from public;
revoke all on function public.owner_list_promo_codes() from public;
revoke all on function public.owner_toggle_promo_code(uuid, boolean) from public;
revoke all on function public.owner_delete_promo_code(uuid) from public;
revoke all on function public.redeem_promo_code(text) from public;
revoke all on function public.claim_inbox_message(uuid) from public;
revoke all on function public.claim_all_inbox_messages() from public;
revoke all on function public.sync_first_trial_inbox_gift(boolean, boolean) from public;

grant execute on function public.owner_create_promo_code(text, text, text, int, int, int, int, timestamptz, timestamptz, int) to authenticated;
grant execute on function public.owner_list_promo_codes() to authenticated;
grant execute on function public.owner_toggle_promo_code(uuid, boolean) to authenticated;
grant execute on function public.owner_delete_promo_code(uuid) to authenticated;
grant execute on function public.redeem_promo_code(text) to authenticated;
grant execute on function public.claim_inbox_message(uuid) to authenticated;
grant execute on function public.claim_all_inbox_messages() to authenticated;
grant execute on function public.sync_first_trial_inbox_gift(boolean, boolean) to authenticated;

-- 11. Backfill one-time 3x 1★ Crate gift for existing First Trial owners (idempotent)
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
select
  p.id,
  'gift',
  'first_trial_existing_3x_star1',
  'First Trial Appreciation Gift',
  'هدية تقدير التجربة الأولى',
  'Thank you for being an early Levelia Focus pioneer! Your existing cosmetics remain untouched — claim 3× 1★ Crates as a bonus gift.',
  'شكراً لكونك من أوائل روّاد Levelia Focus! مقتنياتك الحالية محفوظة كما هي — استلم 3× صناديق 1★ كهدية إضافية.',
  jsonb_build_object('star1Crates', 3)
from public.profiles p
where p.is_first_trial = true
on conflict (user_id, gift_key) where gift_key is not null do nothing;
