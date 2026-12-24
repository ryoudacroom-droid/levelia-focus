-- Requires the existing baseline through 20270101000100. See BACKEND-CONTRACTS.md.
begin;

revoke all on schema levelia_private from public, anon, authenticated;
revoke all on all tables in schema levelia_private from public, anon, authenticated;
revoke all on public.user_inbox, public.promo_codes, public.promo_code_redemptions,
  public.topup_orders, public.study_material_bodies, public.study_reward_ledger,
  public.study_groups, public.study_group_members, public.awarded_seasons,
  public.monthly_leaderboard_snapshots, public.weekly_leaderboard_snapshots,
  public.monthly_leaderboard_settlements, public.weekly_leaderboard_settlements
  from public, anon;

alter table public.user_saves enable row level security;
revoke all on public.user_saves from public, anon, authenticated;
grant select, insert, update on public.user_saves to authenticated;
-- Retain the three permissive owner policies from schema.sql.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'user_saves'
      and policyname = 'levelia_save_owner'
  ) then
    create policy levelia_save_owner on public.user_saves as restrictive
      for all to authenticated using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;
end;
$$;

-- Group policies query membership recursively without these two helpers.
alter function public.is_study_group_member(uuid,uuid) set search_path = '';
alter function public.study_group_member_count(uuid) set search_path = '';
revoke execute on function public.is_study_group_member(uuid,uuid),
  public.study_group_member_count(uuid) from public, anon;

-- Only the owner console needs other players' reset nonces. Avoid recursive RLS.
create or replace function levelia_private.is_profile_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'owner')
$$;
revoke all on function levelia_private.is_profile_owner() from public, anon;
grant execute on function levelia_private.is_profile_owner() to authenticated;

-- Preserve assigned roles. A newly supplied display handle cannot establish ownership.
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
    new.role := 'user';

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

  -- Strip Owner-exclusive cosmetics if caller is not actually an owner.
  -- PostgREST .upsert() runs BEFORE INSERT before ON CONFLICT (id) DO UPDATE,
  -- so preserve an existing owner's exclusive cosmetics during that self-upsert path.
  if new.role is distinct from 'owner'
     and not coalesce(
       tg_op = 'INSERT'
       and new.id = auth.uid()
       and exists (
         select 1 from public.profiles p
         where p.id = auth.uid() and p.role = 'owner'
       ),
       false
     ) then
    if coalesce(new.equipped_title, '') like 'ex-owner-%' then
      new.equipped_title := null;
    end if;
    if coalesce(new.equipped_frame, '') like 'ex-owner-%' then
      new.equipped_frame := null;
    end if;
    if coalesce(new.equipped_name_color, '') like 'ex-owner-%' then
      new.equipped_name_color := null;
    end if;
  end if;

  return new;
end;
$$;

alter table public.profiles enable row level security;
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and policyname = 'levelia_profile_detail'
  ) then
    create policy levelia_profile_detail on public.profiles as restrictive
      for select to authenticated using (id = (select auth.uid()) or (select levelia_private.is_profile_owner()));
  end if;
end;
$$;
revoke all on public.profiles from public, anon, authenticated;
grant select (
  id, username, display_name, general_level, general_exp, boost_count,
  season_level, season_exp, season_id, season_leaderboard_exp,
  monthly_general_exp, monthly_period_id, yearly_general_exp,
  yearly_period_id, equipped_title, equipped_frame, equipped_name_color,
  role, is_promoter, is_first_trial, top3_finishes, updated_at,
  reset_nonce
) on public.profiles to authenticated;
grant insert (
  id, username, display_name, general_level, general_exp, boost_count,
  season_level, season_exp, season_id, season_leaderboard_exp,
  monthly_general_exp, monthly_period_id, yearly_general_exp,
  yearly_period_id, equipped_title, equipped_frame, equipped_name_color
), update (
  id, username, display_name, general_level, general_exp, boost_count,
  season_level, season_exp, season_id, season_leaderboard_exp,
  monthly_general_exp, monthly_period_id, yearly_general_exp,
  yearly_period_id, equipped_title, equipped_frame, equipped_name_color
) on public.profiles to authenticated;

-- Owner-rights projection deliberately shares only these fields across profile rows.
create or replace view public.public_profiles with (security_barrier = true) as
select
  id, username, display_name, general_level, general_exp, boost_count,
  season_level, season_exp, season_id, season_leaderboard_exp,
  monthly_general_exp, monthly_period_id, yearly_general_exp,
  yearly_period_id, equipped_title, equipped_frame, equipped_name_color,
  role, is_promoter, is_first_trial, top3_finishes, updated_at
from public.profiles;
revoke all on public.public_profiles from public, anon, authenticated;
grant select on public.public_profiles to authenticated;

create or replace function public.owner_set_user_badges(
  target_user_id uuid,
  new_role text,
  new_is_promoter boolean,
  new_top3_finishes int,
  new_is_first_trial boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_updated public.profiles%rowtype;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  if new_role not in ('owner', 'admin', 'user') then
    raise exception 'Invalid role: must be owner, admin, or user.';
  end if;

  if new_top3_finishes is null or new_top3_finishes < 0 then
    raise exception 'Invalid top3_finishes: must be >= 0.';
  end if;

  if target_user_id = auth.uid() and new_role <> 'owner' then
    raise exception 'Owner cannot revoke their own owner role.';
  end if;

  perform set_config('app.bypass_profile_guard', 'true', true);

  update public.profiles
  set
    role = new_role,
    is_promoter = coalesce(new_is_promoter, false),
    top3_finishes = new_top3_finishes,
    is_first_trial = coalesce(new_is_first_trial, is_first_trial),
    updated_at = now()
  where id = target_user_id
  returning * into v_updated;

  perform set_config('app.bypass_profile_guard', 'false', true);

  if not found then
    raise exception 'Target user profile not found.';
  end if;

  return jsonb_build_object(
    'id', v_updated.id,
    'username', v_updated.username,
    'display_name', v_updated.display_name,
    'general_level', v_updated.general_level,
    'general_exp', v_updated.general_exp,
    'boost_count', v_updated.boost_count,
    'season_level', v_updated.season_level,
    'season_exp', v_updated.season_exp,
    'season_id', v_updated.season_id,
    'season_leaderboard_exp', v_updated.season_leaderboard_exp,
    'monthly_general_exp', v_updated.monthly_general_exp,
    'monthly_period_id', v_updated.monthly_period_id,
    'yearly_general_exp', v_updated.yearly_general_exp,
    'yearly_period_id', v_updated.yearly_period_id,
    'equipped_title', v_updated.equipped_title,
    'equipped_frame', v_updated.equipped_frame,
    'equipped_name_color', v_updated.equipped_name_color,
    'role', v_updated.role,
    'is_promoter', v_updated.is_promoter,
    'is_first_trial', v_updated.is_first_trial,
    'top3_finishes', v_updated.top3_finishes,
    'updated_at', v_updated.updated_at,
    'reset_nonce', v_updated.reset_nonce
  );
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
      jsonb_build_object(
        'id', o.id,
        'user_id', o.user_id,
        'package_id', o.package_id,
        'currency', o.currency,
        'amount', o.amount,
        'points_amount', o.points_amount,
        'original_price', o.original_price,
        'credited_amount', o.credited_amount,
        'net_amount_charged', o.net_amount_charged,
        'is_upgrade', o.is_upgrade,
        'paid_egp_delta', o.paid_egp_delta,
        'paid_usd_delta', o.paid_usd_delta,
        'chain_started_at', o.chain_started_at,
        'target_tier', o.target_tier,
        'target_days', o.target_days,
        'instapay_ref', o.instapay_ref,
        'receipt_path', o.receipt_path,
        'status', o.status,
        'rejection_reason', o.rejection_reason,
        'general_exp_at_order', o.general_exp_at_order,
        'season_track_exp_at_order', o.season_track_exp_at_order,
        'season_id_at_order', o.season_id_at_order,
        'reviewed_by', o.reviewed_by,
        'reviewed_at', o.reviewed_at,
        'created_at', o.created_at,
        'username', p.username,
        'email', null,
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
  left join public.user_saves s on s.user_id = o.user_id;

  return v_rows;
end;
$$;

create or replace function public.levelia_erasure_plan(account_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare files jsonb;
begin
 perform 1 from levelia_private.accounts where uid=account_id and deletion_requested_at is not null for update;
 if not found or exists(select 1 from public.profiles where id=account_id and role in ('owner','admin'))
 then raise exception 'review required'; end if;
 if exists(select 1 from storage.objects where
  (owner_id=account_id::text or (bucket_id='topup-receipts' and split_part(name,'/',1)=account_id::text))
  and (owner_id is distinct from account_id::text or bucket_id<>'topup-receipts' or split_part(name,'/',1)<>account_id::text))
 then raise exception 'unresolved ownership'; end if;

 -- Reject unprocessable plans before freezing writes. Bound the aggregate too.
 select coalesce(jsonb_agg(case when octet_length(name) <= 1024 then name end),'[]'::jsonb)
 into files from (
   select name from storage.objects
   where owner_id=account_id::text and bucket_id='topup-receipts' limit 1001
 ) receipts;
 if jsonb_array_length(files)>1000 or exists (
   select 1 from jsonb_array_elements_text(files) as f(path)
   where path is null or path ~ '(^|/)([.]{1,2})?(/|$)' or strpos(path, chr(92))>0
 ) then raise exception 'review required'; end if;
 update levelia_private.accounts set erasing=true where uid=account_id;
 return files;
end $$;
revoke all on function public.levelia_erasure_plan(uuid) from public, anon, authenticated;
grant execute on function public.levelia_erasure_plan(uuid) to service_role;

create or replace function public.get_leaderboard(
  p_board_type text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_period_id text;
  v_total int := 0;
  v_entries jsonb := '[]'::jsonb;
  v_caller jsonb := null;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  if p_board_type = 'weekly_season' then
    v_period_id := to_char(now() at time zone 'UTC', 'IYYY-"W"IW');
  elsif p_board_type = 'monthly_general' then
    v_period_id := to_char(now() at time zone 'UTC', 'YYYY-MM');
  elsif p_board_type = 'yearly_general' then
    v_period_id := to_char(now() at time zone 'UTC', 'YYYY');
  else
    raise exception 'Invalid board_type: must be weekly_season, monthly_general, or yearly_general.';
  end if;

  with scored as (
    select
      p.id,
      p.username,
      p.general_level,
      p.general_exp,
      p.boost_count,
      p.season_level,
      p.season_exp,
      p.season_id,
      p.season_leaderboard_exp,
      p.monthly_general_exp,
      p.monthly_period_id,
      p.yearly_general_exp,
      p.yearly_period_id,
      p.equipped_title,
      p.equipped_frame,
      p.equipped_name_color,
      p.role,
      p.is_promoter,
      p.is_first_trial,
      p.top3_finishes,
      p.display_name,
      p.updated_at,
      case
        when p_board_type = 'weekly_season' then
          case when p.season_id = v_period_id
               then greatest(coalesce(p.season_leaderboard_exp, 0), greatest(0, (p.season_level - 1) * 10 + p.season_exp))
               else 0 end
        when p_board_type = 'monthly_general' then
          case when p.monthly_period_id = v_period_id
               then coalesce(p.monthly_general_exp, 0)
               else 0 end
        else
          case when p.yearly_period_id = v_period_id
               then coalesce(p.yearly_general_exp, 0)
               else 0 end
      end as score
    from public.public_profiles p
  ),
  ranked as (
    select
      s.id, s.username, s.display_name, s.general_level, s.general_exp,
      s.boost_count, s.season_level, s.season_exp, s.season_id,
      s.season_leaderboard_exp, s.monthly_general_exp, s.monthly_period_id,
      s.yearly_general_exp, s.yearly_period_id, s.equipped_title,
      s.equipped_frame, s.equipped_name_color, s.role, s.is_promoter,
      s.is_first_trial, s.top3_finishes, s.updated_at, s.score,
      (rank() over (order by s.score desc))::int as rnk
    from scored s
  )
  select
    (select count(*)::int from ranked),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'rank', r.rnk,
            'score', r.score,
            'id', r.id,
            'username', r.username,
            'general_level', r.general_level,
            'general_exp', r.general_exp,
            'boost_count', r.boost_count,
            'season_level', r.season_level,
            'season_exp', r.season_exp,
            'season_id', r.season_id,
            'season_leaderboard_exp', r.season_leaderboard_exp,
            'monthly_general_exp', r.monthly_general_exp,
            'monthly_period_id', r.monthly_period_id,
            'yearly_general_exp', r.yearly_general_exp,
            'yearly_period_id', r.yearly_period_id,
            'equipped_title', r.equipped_title,
            'equipped_frame', r.equipped_frame,
            'equipped_name_color', r.equipped_name_color,
            'role', r.role,
            'is_promoter', r.is_promoter,
            'is_first_trial', r.is_first_trial,
            'top3_finishes', r.top3_finishes,
            'display_name', r.display_name,
            'updated_at', r.updated_at
          )
          order by r.rnk asc, r.score desc, r.updated_at asc
        )
        from (
          select id, username, display_name, general_level, general_exp, boost_count,
            season_level, season_exp, season_id, season_leaderboard_exp,
            monthly_general_exp, monthly_period_id, yearly_general_exp,
            yearly_period_id, equipped_title, equipped_frame, equipped_name_color,
            role, is_promoter, is_first_trial, top3_finishes, updated_at,
            score, rnk from ranked
          order by rnk asc, score desc, updated_at asc
          limit 100
        ) r
      ),
      '[]'::jsonb
    ),
    (
      select jsonb_build_object(
        'user_id', r.id,
        'rank', r.rnk,
        'score', r.score
      )
      from ranked r
      where r.id = v_uid
      limit 1
    )
  into v_total, v_entries, v_caller;

  return jsonb_build_object(
    'board_type', p_board_type,
    'period_id', v_period_id,
    'total_players', v_total,
    'entries', v_entries,
    'caller', v_caller
  );
end;
$$;

create or replace function public.claim_journey(event_key text, finish_study boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); g jsonb; j jsonb; result jsonb; boxes jsonb;
begin
 if who is null then raise exception 'authentication required'; end if;
 -- Return the original outcome even after a save reset. Recheck after
 -- waiting for another claimant on the same save.
 select outcome into result from levelia_private.claims where uid=who and event=event_key;
 if found then return result; end if;
 select game_state into strict g from public.user_saves where user_id=who for update;
 select outcome into result from levelia_private.claims where uid=who and event=event_key;
 if found then return result; end if;
 j:=coalesce(g->'journey','{}'::jsonb);
 if jsonb_typeof(g) <> 'object' or jsonb_typeof(j) <> 'object'
    or (event_key='email.v1' and g ? 'unopenedCrates' and jsonb_typeof(g->'unopenedCrates') <> 'array')
 then raise exception 'invalid reward snapshot'; end if;
 if event_key='study.v1' then
  if not coalesce(finish_study,false) and j->>'studyHubTutorialCompleted' is distinct from 'true' then raise exception 'finish first'; end if;
  result:='{"fp":50}';
  g:=jsonb_set(g,'{focusPoints}',to_jsonb(coalesce((g->>'focusPoints')::int,0)+50));
  j:=j||'{"claim":"confirmed","studyHubTutorialCompleted":true,"studyHubTutorialRewardClaimed":true}';
 elsif event_key='email.v1' then
  update levelia_private.accounts a set recovery_email_reward_claimed=true
  from auth.users u where u.id=who and a.uid=who and a.eligible and not a.recovery_email_reward_claimed
   and u.email_confirmed_at is not null and u.email<>'' and lower(u.email) not like '%@leveliafocus.app';
  if not found then raise exception 'verification or review required'; end if;
  select jsonb_agg(jsonb_build_object('id','email.v1:'||who::text||':'||i,'type','star1',
    'sourceLevel',1,'earnedAt',floor(extract(epoch from now())*1000))) into boxes from generate_series(1,5) i;
  result:=jsonb_build_object('crates',boxes);
  g:=jsonb_set(g,'{unopenedCrates}',coalesce(g->'unopenedCrates','[]'::jsonb)||boxes);
  j:=j||'{"recoveryEmailRewardClaimed":true}';
 else raise exception 'unknown event'; end if;
 insert into levelia_private.claims(uid,event,outcome) values(who,event_key,result);
 update public.user_saves set game_state=jsonb_set(g,'{journey}',j),updated_at=clock_timestamp() where user_id=who;
 if not found then raise exception 'save unavailable'; end if;
 return result;
end $$;

-- A single logical gift has two alternative payloads. Other gifts are unaffected.
create unique index if not exists levelia_one_first_trial_gift on public.user_inbox (user_id)
  where gift_key in ('first_trial_existing_3x_star1', 'first_trial_welcome_pack');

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
    on conflict do nothing;
    if not found then
      return jsonb_build_object('ok', true, 'inserted', false, 'gift_key', null);
    end if;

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
    on conflict do nothing;
    if not found then
      return jsonb_build_object('ok', true, 'inserted', false, 'gift_key', null);
    end if;

    return jsonb_build_object('ok', true, 'inserted', true, 'gift_key', 'first_trial_welcome_pack');
  end if;

  return jsonb_build_object('ok', true, 'inserted', false, 'gift_key', null);
end;
$$;

revoke execute on function public.owner_list_topup_orders(), public.get_leaderboard(text), public.claim_journey(text,boolean),
  public.owner_set_user_badges(uuid,text,boolean,int,boolean),
  public.sync_first_trial_inbox_gift(boolean,boolean) from public, anon;
grant execute on function public.owner_list_topup_orders(), public.get_leaderboard(text), public.claim_journey(text,boolean),
  public.owner_set_user_badges(uuid,text,boolean,int,boolean),
  public.sync_first_trial_inbox_gift(boolean,boolean) to authenticated;

-- Fail the transaction on inherited access that direct revocations could not remove.
do $$
declare
  relation regclass;
begin
  foreach relation in array array[
    'public.user_saves'::regclass, 'public.profiles', 'public.public_profiles',
    'levelia_private.accounts', 'levelia_private.claims', 'levelia_private.throttles',
    'public.user_inbox', 'public.topup_orders', 'public.promo_codes',
    'public.promo_code_redemptions', 'public.study_material_bodies',
    'public.study_reward_ledger', 'public.study_groups', 'public.study_group_members'
  ] loop
    if has_table_privilege('anon', relation, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       or has_any_column_privilege('anon', relation, 'SELECT,INSERT,UPDATE,REFERENCES') then
      raise exception 'Unexpected anonymous privileges on %', relation;
    end if;
  end loop;
end;
$$;
notify pgrst, 'reload schema';
commit;
