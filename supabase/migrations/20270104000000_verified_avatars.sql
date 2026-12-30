-- Apply after 20270103000000. Save data is never evidence of a grant.
begin;
revoke insert,update,delete,truncate on public.user_inbox,public.topup_orders,
  public.promo_codes,public.promo_code_redemptions,public.store_settings from public,anon,authenticated;

create table if not exists levelia_private.avatar_rights (
  uid uuid not null references auth.users(id) on delete cascade,
  item text not null, evidence text not null, granted_at timestamptz not null default now(),
  revoked_at timestamptz, primary key(uid,item,evidence)
);
create table if not exists levelia_private.avatar_review (
  uid uuid not null references auth.users(id) on delete cascade,
  item text not null, recorded_at timestamptz not null default now(),
  primary key(uid,item)
);
create table if not exists levelia_private.avatar_equipped (
  uid uuid primary key references auth.users(id) on delete cascade,
  item text not null
);
create table if not exists levelia_private.avatar_policy (
  singleton boolean primary key default true check(singleton),
  starters_only boolean not null default false
);
insert into levelia_private.avatar_policy default values on conflict do nothing;
alter table levelia_private.avatar_rights enable row level security;
alter table levelia_private.avatar_review enable row level security;
alter table levelia_private.avatar_equipped enable row level security;
alter table levelia_private.avatar_policy enable row level security;
revoke all on levelia_private.avatar_rights,levelia_private.avatar_review,
 levelia_private.avatar_equipped,levelia_private.avatar_policy from public,anon,authenticated;

create or replace function levelia_private.avatar_shop(item text) returns boolean
language sql immutable set search_path = '' as $$
 select item = any(array['formal_girl', 'cyber_runner', 'sung_jinwoo', 'yamato_hybrid', 'kaido_hybrid', 'character_01', 'kaito', 'flower_girl', 'royal_butler', 'hinata', 'rem', 'mikasa_ackerman', 'violet_evergarden', 'yor_forger', 'captain_america', 'loki', 'spider_man', 'naruto_sage_mode', 'sasuke_uchiha', 'madara_uchiha', 'luffy_gear_5'])
$$;

-- Source rows can only be issued by privileged reward and review procedures.
-- Never infer payments from the receipt path, client payload, or FP total.
create or replace function levelia_private.avatar_evidence() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
 if tg_table_name='user_inbox' then
   if new.claimed and new.source_type in ('gift','code') then
     insert into levelia_private.avatar_rights(uid,item,evidence)
       select new.user_id,v,'inbox:'||new.id from jsonb_array_elements_text(
         case when jsonb_typeof(new.reward_payload->'unlockAvatarIds')='array'
          then new.reward_payload->'unlockAvatarIds' else '[]'::jsonb end) v
       where levelia_private.avatar_shop(v) on conflict do nothing;
   end if;
 elsif new.status='approved' and new.reviewed_at is not null and new.reviewed_by is not null
       and left(new.package_id,7)='avatar_'
       and levelia_private.avatar_shop(substr(new.package_id,8)) then
   insert into levelia_private.avatar_rights(uid,item,evidence)
    values(new.user_id,substr(new.package_id,8),'order:'||new.id) on conflict do nothing;
 elsif tg_op='UPDATE' and old.status='approved' and new.status<>'approved' then
   -- A reversed order cannot invalidate a separate gift or another order.
   update levelia_private.avatar_rights set revoked_at=now()
    where uid=old.user_id and item=substr(old.package_id,8)
      and evidence='order:'||old.id and revoked_at is null;
 end if;
 return new;
end $$;
create or replace trigger avatar_claim after insert or update of claimed on public.user_inbox
 for each row execute function levelia_private.avatar_evidence();
create or replace trigger avatar_approval after insert or update of status,reviewed_at,reviewed_by on public.topup_orders
 for each row execute function levelia_private.avatar_evidence();

insert into levelia_private.avatar_rights(uid,item,evidence)
 select i.user_id,v,'inbox:'||i.id from public.user_inbox i
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(i.reward_payload->'unlockAvatarIds')='array'
  then i.reward_payload->'unlockAvatarIds' else '[]'::jsonb end) v
 where i.claimed and i.source_type in ('gift','code') and levelia_private.avatar_shop(v)
 on conflict do nothing;
insert into levelia_private.avatar_rights(uid,item,evidence)
 select user_id,substr(package_id,8),'order:'||id from public.topup_orders
 where status='approved' and reviewed_at is not null and reviewed_by is not null
   and left(package_id,7)='avatar_' and levelia_private.avatar_shop(substr(package_id,8))
 on conflict do nothing;
-- Snapshot only unresolved catalog claims. Original saves remain untouched.
insert into levelia_private.avatar_review(uid,item)
 select s.user_id,v from public.user_saves s cross join lateral jsonb_array_elements_text(
  case when jsonb_typeof(s.game_state#>'{avatar,ownedIds}')='array'
    then s.game_state#>'{avatar,ownedIds}' else '[]'::jsonb end ||
  jsonb_build_array(s.game_state#>>'{avatar,selectedId}')) v
 where levelia_private.avatar_shop(v) and not exists(
  select 1 from levelia_private.avatar_rights a where a.uid=s.user_id and a.item=v)
 on conflict do nothing;

create or replace function levelia_private.avatar_allowed(who uuid, choice text, player_role text)
returns boolean language sql stable set search_path = '' as $$
 select case
  when choice = any(array['arcane_mage', 'azure_sentinel', 'hooded_mage', 'female_scholar', 'female_guardian', 'female_sage']) then true
  when not coalesce(levelia_private.avatar_shop(choice),false) then false
  when not exists(select 1 from levelia_private.avatar_policy where not starters_only) then false
  when (select pricing_config->('avatar_'||choice)->>'adminOnly' from public.store_settings where id=1)='true'
    then coalesce(player_role in ('owner','admin'),false)
  when choice='character_01' and player_role in ('owner','admin') then true
  else exists(select 1 from levelia_private.avatar_rights a
    where a.uid=who and a.item=choice and a.revoked_at is null)
 end
$$;
revoke all on function levelia_private.avatar_shop(text),levelia_private.avatar_allowed(uuid,text,text),
 levelia_private.avatar_evidence() from public,anon,authenticated;

-- At cutover a prior selection may be restored only with independent evidence.
-- Locked free choices come from the existing protected profile columns.
insert into levelia_private.avatar_equipped(uid,item)
 select p.id,choice from public.profiles p join public.user_saves s on s.user_id=p.id
 cross join lateral (select s.game_state#>>'{avatar,selectedId}' as choice) saved
 where (choice=p.locked_free_avatar_id or levelia_private.avatar_shop(choice))
   and levelia_private.avatar_allowed(p.id,choice,p.role)
 on conflict do nothing;

-- Owner-only recovery for a new client, independent of local backups.
create or replace function public.my_avatar_rights() returns table(avatar_id text)
language sql stable security definer set search_path = '' as $$
 select distinct a.item from levelia_private.avatar_rights a
 where a.uid=auth.uid() and a.revoked_at is null
$$;
revoke all on function public.my_avatar_rights() from public,anon;
grant execute on function public.my_avatar_rights() to authenticated;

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
  v_is_free boolean := false;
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

  v_is_free := v_avatar_id = any(v_free_ids);

  if not levelia_private.avatar_allowed(v_user_id,v_avatar_id,v_profile.role) then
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

  insert into levelia_private.avatar_equipped(uid,item) values(v_user_id,v_avatar_id)
    on conflict(uid) do update set item=excluded.item;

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

revoke all on function public.equip_avatar(text) from public,anon;
grant execute on function public.equip_avatar(text) to authenticated;

create or replace function public.get_leaderboard(
  p_board_type text
)
returns jsonb
language plpgsql
security definer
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
            'avatar_id', case when levelia_private.avatar_allowed(r.id,e.item,r.role)
              then e.item else 'arcane_mage' end,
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
        left join levelia_private.avatar_equipped e on e.uid=r.id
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

revoke execute on function public.get_leaderboard(text) from public, anon;
grant execute on function public.get_leaderboard(text) to authenticated;

commit;
