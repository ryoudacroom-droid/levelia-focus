-- ============================================================================
-- Levelia Focus — Universal Standard Competition Ranking (RANK())
-- & Monthly General / Weekly Season Automated Reward Settlement
-- ============================================================================

-- 1. Extend public.profiles with period-scoped fair leaderboard columns
alter table public.profiles
  add column if not exists season_leaderboard_exp int not null default 0,
  add column if not exists monthly_general_exp int not null default 0,
  add column if not exists monthly_period_id text not null default to_char(now() at time zone 'UTC', 'YYYY-MM'),
  add column if not exists yearly_general_exp int not null default 0,
  add column if not exists yearly_period_id text not null default to_char(now() at time zone 'UTC', 'YYYY');

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_season_lb_exp_nonneg'
  ) then
    alter table public.profiles
      add constraint profiles_season_lb_exp_nonneg check (season_leaderboard_exp >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_monthly_gen_exp_nonneg'
  ) then
    alter table public.profiles
      add constraint profiles_monthly_gen_exp_nonneg check (monthly_general_exp >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_yearly_gen_exp_nonneg'
  ) then
    alter table public.profiles
      add constraint profiles_yearly_gen_exp_nonneg check (yearly_general_exp >= 0);
  end if;
end $$;

-- Backfill season_leaderboard_exp for existing profiles
update public.profiles
set season_leaderboard_exp = greatest(
  season_leaderboard_exp,
  greatest(0, (season_level - 1) * 10 + season_exp)
)
where season_leaderboard_exp < greatest(0, (season_level - 1) * 10 + season_exp);

-- Leaderboard performance indexes
create index if not exists idx_profiles_weekly_lb
  on public.profiles (season_id, season_leaderboard_exp desc);

create index if not exists idx_profiles_monthly_lb
  on public.profiles (monthly_period_id, monthly_general_exp desc);

create index if not exists idx_profiles_yearly_lb
  on public.profiles (yearly_period_id, yearly_general_exp desc);

-- 2. Snapshot & Settlement Guard Tables
create table if not exists public.monthly_leaderboard_snapshots (
  month_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  score int not null default 0 check (score >= 0),
  final_rank int not null default 0 check (final_rank >= 0),
  created_at timestamptz not null default now(),
  primary key (month_id, user_id)
);

create table if not exists public.weekly_leaderboard_snapshots (
  season_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  score int not null default 0 check (score >= 0),
  final_rank int not null default 0 check (final_rank >= 0),
  created_at timestamptz not null default now(),
  primary key (season_id, user_id)
);

create table if not exists public.monthly_leaderboard_settlements (
  month_id text primary key,
  settled_by uuid references auth.users(id) on delete set null,
  rewarded_count int not null default 0,
  top3_summary jsonb not null default '[]'::jsonb,
  settled_at timestamptz not null default now()
);

create table if not exists public.weekly_leaderboard_settlements (
  season_id text primary key,
  settled_by uuid references auth.users(id) on delete set null,
  rewarded_count int not null default 0,
  top3_summary jsonb not null default '[]'::jsonb,
  settled_at timestamptz not null default now()
);

grant select on table public.monthly_leaderboard_snapshots to authenticated;
grant select on table public.weekly_leaderboard_snapshots to authenticated;
grant select on table public.monthly_leaderboard_settlements to authenticated;
grant select on table public.weekly_leaderboard_settlements to authenticated;

alter table public.monthly_leaderboard_snapshots enable row level security;
alter table public.weekly_leaderboard_snapshots enable row level security;
alter table public.monthly_leaderboard_settlements enable row level security;
alter table public.weekly_leaderboard_settlements enable row level security;

drop policy if exists "Monthly snapshots readable by authenticated" on public.monthly_leaderboard_snapshots;
create policy "Monthly snapshots readable by authenticated"
  on public.monthly_leaderboard_snapshots for select to authenticated using (true);

drop policy if exists "Weekly snapshots readable by authenticated" on public.weekly_leaderboard_snapshots;
create policy "Weekly snapshots readable by authenticated"
  on public.weekly_leaderboard_snapshots for select to authenticated using (true);

drop policy if exists "Monthly settlements readable by authenticated" on public.monthly_leaderboard_settlements;
create policy "Monthly settlements readable by authenticated"
  on public.monthly_leaderboard_settlements for select to authenticated using (true);

drop policy if exists "Weekly settlements readable by authenticated" on public.weekly_leaderboard_settlements;
create policy "Weekly settlements readable by authenticated"
  on public.weekly_leaderboard_settlements for select to authenticated using (true);

-- 3. Period Rollover Snapshot Trigger (preserves previous period score before reset)
create or replace function public.archive_profile_period_rollover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.monthly_period_id is distinct from new.monthly_period_id
     and coalesce(old.monthly_general_exp, 0) > 0 then
    insert into public.monthly_leaderboard_snapshots (month_id, user_id, score, final_rank)
    values (old.monthly_period_id, old.id, old.monthly_general_exp, 0)
    on conflict (month_id, user_id) do update
      set score = greatest(public.monthly_leaderboard_snapshots.score, excluded.score);
  end if;

  if old.season_id is distinct from new.season_id
     and coalesce(old.season_leaderboard_exp, 0) > 0 then
    insert into public.weekly_leaderboard_snapshots (season_id, user_id, score, final_rank)
    values (old.season_id, old.id, old.season_leaderboard_exp, 0)
    on conflict (season_id, user_id) do update
      set score = greatest(public.weekly_leaderboard_snapshots.score, excluded.score);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_archive_profile_period_rollover on public.profiles;
create trigger trg_archive_profile_period_rollover
  before update on public.profiles
  for each row execute function public.archive_profile_period_rollover();

-- 4. Update owner_reset_user to also zero period leaderboard scores
create or replace function public.owner_reset_user(
  target_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  v_today text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD');
  v_season_id text := to_char(now() at time zone 'UTC', 'IYYY-"W"IW');
  v_month_id text := to_char(now() at time zone 'UTC', 'YYYY-MM');
  v_year_id text := to_char(now() at time zone 'UTC', 'YYYY');
  v_username text;
  v_new_nonce int;
  v_game_state jsonb;
  v_study_state jsonb;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  select p.username into v_username
  from public.profiles p
  where p.id = target_user_id;

  if v_username is null then
    raise exception 'Target user profile not found.';
  end if;

  perform set_config('app.bypass_profile_guard', 'true', true);

  update public.profiles
  set
    general_level = 1,
    general_exp = 0,
    boost_count = 0,
    season_level = 1,
    season_exp = 0,
    season_id = v_season_id,
    season_leaderboard_exp = 0,
    monthly_general_exp = 0,
    monthly_period_id = v_month_id,
    yearly_general_exp = 0,
    yearly_period_id = v_year_id,
    equipped_title = null,
    equipped_frame = null,
    equipped_name_color = null,
    reset_nonce = reset_nonce + 1,
    updated_at = now()
  where id = target_user_id
  returning reset_nonce into v_new_nonce;

  v_game_state := jsonb_build_object(
    'version', 1,
    'profile', jsonb_build_object('username', v_username, 'createdAt', v_now_ms),
    'general', jsonb_build_object('level', 1, 'exp', 0, 'boost', 0, 'allTimeExp', 0),
    'season', jsonb_build_object('number', 1, 'level', 1, 'exp', 0, 'totalExp', 0, 'startTimestamp', v_now_ms, 'starterGiftSeasonNumber', 1),
    'bankedMinutes', 0,
    'bankedHalfStar', 0,
    'halfStarRolloverDate', v_today,
    'monthlyGeneralExp', 0,
    'monthlyPeriodId', v_month_id,
    'yearlyGeneralExp', 0,
    'yearlyPeriodId', v_year_id,
    'seasonLeaderboardExp', 0,
    'seasonPeriodId', v_season_id,
    'streaks', jsonb_build_object(
      'pomodoro', jsonb_build_object('current', 0, 'best', 0, 'lastCompletedDate', null),
      'tasks', jsonb_build_object('current', 0, 'best', 0, 'lastCompletedDate', null),
      'studyHub', jsonb_build_object('current', 0, 'best', 0, 'lastCompletedDate', null)
    ),
    'tasksByDate', '{}'::jsonb,
    'dailyHistory', jsonb_build_object(
      v_today, jsonb_build_object(
        'date', v_today,
        'generalExpEarned', 0,
        'seasonExpEarned', 0,
        'focusedMinutes', 0,
        'pomodoroSessions', 0,
        'pomodoroStreakDone', false,
        'tasksStreakDone', false,
        'studyStars', 0,
        'studyStreakDone', false,
        'todoRawStars', 0,
        'seasonTrackExpEarned', 0
      )
    ),
    'unopenedCrates', jsonb_build_array(
      jsonb_build_object('id', 'starter_s1_lv1', 'type', 'star1', 'sourceLevel', 1, 'earnedAt', v_now_ms)
    ),
    'inventory', '{}'::jsonb,
    'itemCounts', '{}'::jsonb,
    'equipped', jsonb_build_object('titleId', null, 'frameId', null, 'nameColorId', null),
    'dev', jsonb_build_object('simulatedDayOffset', 0)
  );

  v_study_state := jsonb_build_object(
    'version', 1,
    'folders', jsonb_build_array(
      jsonb_build_object('id', 'folder-mcq-part-1', 'section', 'mcq', 'name', 'Part 1', 'createdAt', v_now_ms),
      jsonb_build_object('id', 'folder-study-part-1', 'section', 'study', 'name', 'Part 1', 'createdAt', v_now_ms)
    ),
    'files', '[]'::jsonb
  );

  insert into public.user_saves (user_id, game_state, study_hub_state)
  values (target_user_id, v_game_state, v_study_state)
  on conflict (user_id) do update
    set game_state = excluded.game_state,
        study_hub_state = excluded.study_hub_state,
        updated_at = now();

  return jsonb_build_object(
    'user_id', target_user_id,
    'username', v_username,
    'reset_nonce', v_new_nonce
  );
end;
$$;

-- 5. Universal Standard Competition Ranking RPC: get_leaderboard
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
      p.reset_nonce,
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
    from public.profiles p
  ),
  ranked as (
    select
      s.*,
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
            'reset_nonce', r.reset_nonce,
            'updated_at', r.updated_at
          )
          order by r.rnk asc, r.score desc, r.updated_at asc
        )
        from (
          select * from ranked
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

-- 6. Idempotent Monthly General Leaderboard Settlement RPC
create or replace function public.settle_monthly_leaderboard_rewards(
  p_month_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_caller_role text;
  v_current_month text := to_char(now() at time zone 'UTC', 'YYYY-MM');
  v_target_month text := coalesce(
    nullif(trim(p_month_id), ''),
    to_char((date_trunc('month', now() at time zone 'UTC') - interval '1 day'), 'YYYY-MM')
  );
  v_row record;
  v_reward_payload jsonb;
  v_title_en text;
  v_title_ar text;
  v_body_en text;
  v_body_ar text;
  v_rewarded_count int := 0;
  v_top3 jsonb := '[]'::jsonb;
  v_gift_key text;
  v_crates int;
  v_sub_tier text;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  if v_target_month !~ '^\d{4}-\d{2}$' then
    raise exception 'Invalid month_id format (expected YYYY-MM).';
  end if;

  select p.role into v_caller_role
  from public.profiles p
  where p.id = v_uid;

  if v_target_month >= v_current_month and v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Only the Owner can settle an active/future month.';
  end if;

  if exists (
    select 1 from public.monthly_leaderboard_settlements s where s.month_id = v_target_month
  ) then
    return jsonb_build_object(
      'ok', true,
      'already_settled', true,
      'month_id', v_target_month,
      'rewarded_count', 0
    );
  end if;

  v_gift_key := 'monthly_general_rank_' || v_target_month;

  -- Upsert merged snapshots with true Standard Competition RANK()
  with merged as (
    select user_id, max(score)::int as score
    from (
      select s.user_id, s.score
      from public.monthly_leaderboard_snapshots s
      where s.month_id = v_target_month and s.score > 0
      union all
      select p.id as user_id, p.monthly_general_exp as score
      from public.profiles p
      where p.monthly_period_id = v_target_month and p.monthly_general_exp > 0
    ) src
    group by user_id
  ),
  ranked as (
    select
      m.user_id,
      m.score,
      (rank() over (order by m.score desc))::int as final_rank
    from merged m
  )
  insert into public.monthly_leaderboard_snapshots (month_id, user_id, score, final_rank)
  select v_target_month, r.user_id, r.score, r.final_rank
  from ranked r
  on conflict (month_id, user_id) do update
    set score = greatest(public.monthly_leaderboard_snapshots.score, excluded.score),
        final_rank = excluded.final_rank;

  -- Award each player the highest bracket satisfied (rank <= max_rank AND score >= min_exp)
  for v_row in
    select ms.user_id, ms.score, ms.final_rank, coalesce(p.username, 'Player') as username
    from public.monthly_leaderboard_snapshots ms
    left join public.profiles p on p.id = ms.user_id
    where ms.month_id = v_target_month
      and ms.score >= 200
      and ms.final_rank <= 10000
    order by ms.final_rank asc, ms.score desc
  loop
    v_reward_payload := null;
    v_crates := 0;
    v_sub_tier := null;

    if v_row.final_rank <= 1 and v_row.score >= 1000 then
      v_sub_tier := 'legendary';
      v_reward_payload := jsonb_build_object('subscriptionGrant', jsonb_build_object('tier', 'legendary', 'days', 30));
      v_title_en := 'Monthly General #' || v_row.final_rank || ' Champion (' || v_target_month || ')';
      v_title_ar := 'بطل الجينرال الشهري #' || v_row.final_rank || ' (' || v_target_month || ')';
      v_body_en := 'You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' study General EXP! Reward: 2× Legendary Subscription (30 days).';
      v_body_ar := 'أنهيت الشهر في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' General EXP! مكافأتك: باقة 2× الأسطورية (30 يوماً).';
    elsif v_row.final_rank <= 2 and v_row.score >= 800 then
      v_sub_tier := 'premium';
      v_reward_payload := jsonb_build_object('subscriptionGrant', jsonb_build_object('tier', 'premium', 'days', 30));
      v_title_en := 'Monthly General #' || v_row.final_rank || ' Reward (' || v_target_month || ')';
      v_title_ar := 'مكافأة الجينرال الشهري #' || v_row.final_rank || ' (' || v_target_month || ')';
      v_body_en := 'You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' study General EXP! Reward: 2× Premium Subscription (30 days).';
      v_body_ar := 'أنهيت الشهر في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' General EXP! مكافأتك: باقة 2× المميزة (30 يوماً).';
    elsif v_row.final_rank <= 3 and v_row.score >= 600 then
      v_sub_tier := 'standard';
      v_crates := 100;
      v_reward_payload := jsonb_build_object(
        'subscriptionGrant', jsonb_build_object('tier', 'standard', 'days', 30),
        'star1Crates', 100
      );
      v_title_en := 'Monthly General #' || v_row.final_rank || ' Reward (' || v_target_month || ')';
      v_title_ar := 'مكافأة الجينرال الشهري #' || v_row.final_rank || ' (' || v_target_month || ')';
      v_body_en := 'You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' study General EXP! Reward: 2× Standard Subscription (30 days) + 100× 1★ Crates.';
      v_body_ar := 'أنهيت الشهر في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' General EXP! مكافأتك: باقة 2× العادية (30 يوماً) + 100 صندوق 1★.';
    elsif v_row.final_rank <= 10 and v_row.score >= 500 then
      v_crates := 75;
    elsif v_row.final_rank <= 50 and v_row.score >= 400 then
      v_crates := 60;
    elsif v_row.final_rank <= 100 and v_row.score >= 400 then
      v_crates := 50;
    elsif v_row.final_rank <= 1000 and v_row.score >= 300 then
      v_crates := 30;
    elsif v_row.final_rank <= 5000 and v_row.score >= 250 then
      v_crates := 20;
    elsif v_row.final_rank <= 10000 and v_row.score >= 200 then
      v_crates := 10;
    end if;

    if v_reward_payload is null and v_crates > 0 then
      v_reward_payload := jsonb_build_object('star1Crates', v_crates);
      v_title_en := 'Monthly General Reward — Rank #' || v_row.final_rank || ' (' || v_target_month || ')';
      v_title_ar := 'مكافأة الجينرال الشهري — المركز #' || v_row.final_rank || ' (' || v_target_month || ')';
      v_body_en := 'You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' study General EXP! Reward: ' || v_crates || '× 1★ Crates.';
      v_body_ar := 'أنهيت الشهر في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' General EXP! مكافأتك: ' || v_crates || ' صندوق 1★.';
    end if;

    if v_reward_payload is not null then
      insert into public.user_inbox (
        user_id, source_type, gift_key, title_en, title_ar, body_en, body_ar, reward_payload
      )
      values (
        v_row.user_id, 'gift', v_gift_key, v_title_en, v_title_ar, v_body_en, v_body_ar, v_reward_payload
      )
      on conflict (user_id, gift_key) where gift_key is not null do nothing;

      v_rewarded_count := v_rewarded_count + 1;

      if v_row.final_rank <= 3 then
        v_top3 := v_top3 || jsonb_build_array(
          jsonb_build_object(
            'rank', v_row.final_rank,
            'user_id', v_row.user_id,
            'username', v_row.username,
            'score', v_row.score,
            'sub_tier', v_sub_tier,
            'crates', v_crates
          )
        );
      end if;
    end if;
  end loop;

  insert into public.monthly_leaderboard_settlements (month_id, settled_by, rewarded_count, top3_summary, settled_at)
  values (v_target_month, v_uid, v_rewarded_count, v_top3, now())
  on conflict (month_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'already_settled', false,
    'month_id', v_target_month,
    'rewarded_count', v_rewarded_count,
    'top3_summary', v_top3
  );
end;
$$;

-- 7. Idempotent Weekly Season Leaderboard Settlement RPC
create or replace function public.settle_weekly_leaderboard_rewards(
  p_season_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_caller_role text;
  v_current_season text := to_char(now() at time zone 'UTC', 'IYYY-"W"IW');
  v_target_season text := coalesce(
    nullif(trim(p_season_id), ''),
    to_char((now() at time zone 'UTC') - interval '7 days', 'IYYY-"W"IW')
  );
  v_already_awarded_top3 boolean := false;
  v_row record;
  v_reward_payload jsonb;
  v_title_en text;
  v_title_ar text;
  v_body_en text;
  v_body_ar text;
  v_rewarded_count int := 0;
  v_top3 jsonb := '[]'::jsonb;
  v_awarded_winners jsonb := '[]'::jsonb;
  v_gift_key text;
  v_crates int;
  v_is_top3_bracket boolean;
  v_new_top3_count int;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  if v_target_season !~ '^\d{4}-W\d{2}$' then
    raise exception 'Invalid season_id format (expected YYYY-Www).';
  end if;

  select p.role into v_caller_role
  from public.profiles p
  where p.id = v_uid;

  if v_target_season >= v_current_season and v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Only the Owner can settle an active/future season.';
  end if;

  if exists (
    select 1 from public.weekly_leaderboard_settlements s where s.season_id = v_target_season
  ) then
    return jsonb_build_object(
      'ok', true,
      'already_settled', true,
      'season_id', v_target_season,
      'rewarded_count', 0
    );
  end if;

  select exists (
    select 1 from public.awarded_seasons a where a.season_id = v_target_season
  ) into v_already_awarded_top3;

  v_gift_key := 'weekly_season_rank_' || v_target_season;

  -- Upsert merged snapshots with true Standard Competition RANK()
  with merged as (
    select user_id, max(score)::int as score
    from (
      select s.user_id, s.score
      from public.weekly_leaderboard_snapshots s
      where s.season_id = v_target_season and s.score > 0
      union all
      select p.id as user_id,
             greatest(coalesce(p.season_leaderboard_exp, 0), greatest(0, (p.season_level - 1) * 10 + p.season_exp)) as score
      from public.profiles p
      where p.season_id = v_target_season
        and greatest(coalesce(p.season_leaderboard_exp, 0), greatest(0, (p.season_level - 1) * 10 + p.season_exp)) > 0
    ) src
    group by user_id
  ),
  ranked as (
    select
      m.user_id,
      m.score,
      (rank() over (order by m.score desc))::int as final_rank
    from merged m
  )
  insert into public.weekly_leaderboard_snapshots (season_id, user_id, score, final_rank)
  select v_target_season, r.user_id, r.score, r.final_rank
  from ranked r
  on conflict (season_id, user_id) do update
    set score = greatest(public.weekly_leaderboard_snapshots.score, excluded.score),
        final_rank = excluded.final_rank;

  perform set_config('app.bypass_profile_guard', 'true', true);

  -- Award each player highest bracket satisfied (rank <= max_rank AND score >= min_exp)
  for v_row in
    select ws.user_id, ws.score, ws.final_rank,
           coalesce(p.username, 'Player') as username,
           coalesce(p.top3_finishes, 0) as top3_finishes,
           coalesce(p.season_level, 1) as season_level,
           coalesce(p.season_exp, 0) as season_exp
    from public.weekly_leaderboard_snapshots ws
    left join public.profiles p on p.id = ws.user_id
    where ws.season_id = v_target_season
      and ws.score >= 100
      and ws.final_rank <= 10000
    order by ws.final_rank asc, ws.score desc
  loop
    v_reward_payload := null;
    v_crates := 0;
    v_is_top3_bracket := false;

    if v_row.final_rank <= 1 and v_row.score >= 500 then
      v_is_top3_bracket := true;
    elsif v_row.final_rank <= 2 and v_row.score >= 400 then
      v_is_top3_bracket := true;
    elsif v_row.final_rank <= 3 and v_row.score >= 300 then
      v_is_top3_bracket := true;
    elsif v_row.final_rank <= 10 and v_row.score >= 250 then
      v_crates := 25;
    elsif v_row.final_rank <= 50 and v_row.score >= 200 then
      v_crates := 20;
    elsif v_row.final_rank <= 100 and v_row.score >= 200 then
      v_crates := 15;
    elsif v_row.final_rank <= 1000 and v_row.score >= 150 then
      v_crates := 10;
    elsif v_row.final_rank <= 5000 and v_row.score >= 125 then
      v_crates := 7;
    elsif v_row.final_rank <= 10000 and v_row.score >= 100 then
      v_crates := 5;
    end if;

    if v_is_top3_bracket then
      v_new_top3_count := v_row.top3_finishes;
      if not v_already_awarded_top3 then
        update public.profiles
        set top3_finishes = top3_finishes + 1,
            updated_at = now()
        where id = v_row.user_id
        returning top3_finishes into v_new_top3_count;
      end if;

      v_reward_payload := jsonb_build_object('top3Awarded', true);
      v_title_en := 'Weekly Season Top 3 — Rank #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_title_ar := 'أفضل 3 في الموسم الأسبوعي — المركز #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_body_en := 'Congratulations! You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' Season EXP and earned +1 Top 3 Prestige Credit (0 crates).';
      v_body_ar := 'مبروك! أنهيت الأسبوع في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' Season EXP وحصلت على +1 رصيد Top 3 (بدون صناديق).';

      v_awarded_winners := v_awarded_winners || jsonb_build_array(
        jsonb_build_object(
          'rank', v_row.final_rank,
          'user_id', v_row.user_id,
          'username', v_row.username,
          'season_level', v_row.season_level,
          'season_exp', v_row.season_exp,
          'score', v_row.score,
          'new_top3_finishes', v_new_top3_count
        )
      );
      v_top3 := v_top3 || jsonb_build_array(
        jsonb_build_object(
          'rank', v_row.final_rank,
          'user_id', v_row.user_id,
          'username', v_row.username,
          'score', v_row.score,
          'top3_only', true,
          'crates', 0
        )
      );
    elsif v_crates > 0 then
      v_reward_payload := jsonb_build_object('star1Crates', v_crates);
      v_title_en := 'Weekly Season Reward — Rank #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_title_ar := 'مكافأة الموسم الأسبوعي — المركز #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_body_en := 'You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' Season EXP! Reward: ' || v_crates || '× 1★ Crates.';
      v_body_ar := 'أنهيت الأسبوع في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' Season EXP! مكافأتك: ' || v_crates || ' صندوق 1★.';
    end if;

    if v_reward_payload is not null then
      insert into public.user_inbox (
        user_id, source_type, gift_key, title_en, title_ar, body_en, body_ar, reward_payload
      )
      values (
        v_row.user_id, 'gift', v_gift_key, v_title_en, v_title_ar, v_body_en, v_body_ar, v_reward_payload
      )
      on conflict (user_id, gift_key) where gift_key is not null do nothing;

      v_rewarded_count := v_rewarded_count + 1;
    end if;
  end loop;

  if not v_already_awarded_top3 and jsonb_array_length(v_awarded_winners) > 0 then
    insert into public.awarded_seasons (season_id, awarded_by, winners, awarded_at)
    values (v_target_season, v_uid, v_awarded_winners, now())
    on conflict (season_id) do nothing;
  end if;

  insert into public.weekly_leaderboard_settlements (season_id, settled_by, rewarded_count, top3_summary, settled_at)
  values (v_target_season, v_uid, v_rewarded_count, v_top3, now())
  on conflict (season_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'already_settled', false,
    'season_id', v_target_season,
    'rewarded_count', v_rewarded_count,
    'top3_summary', v_top3
  );
end;
$$;

-- 8. Update owner_award_current_season_top3 to use RANK() (ties share Top 3)
create or replace function public.owner_award_current_season_top3(
  p_season_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role text;
  v_season_id text;
  v_winners jsonb := '[]'::jsonb;
  v_row record;
begin
  select p.role into v_caller_role
  from public.profiles p
  where p.id = auth.uid();

  if v_caller_role is distinct from 'owner' then
    raise exception 'Unauthorized: Owner access required.';
  end if;

  v_season_id := coalesce(
    nullif(trim(p_season_id), ''),
    to_char(now() at time zone 'UTC', 'IYYY-"W"IW')
  );

  if exists (
    select 1 from public.awarded_seasons a where a.season_id = v_season_id
  ) then
    raise exception 'Season % has already been awarded.', v_season_id;
  end if;

  perform set_config('app.bypass_profile_guard', 'true', true);

  for v_row in
    with ranked as (
      select
        p.id,
        p.username,
        p.season_level,
        p.season_exp,
        p.top3_finishes,
        greatest(coalesce(p.season_leaderboard_exp, 0), greatest(0, (p.season_level - 1) * 10 + p.season_exp)) as score,
        (rank() over (
          order by greatest(coalesce(p.season_leaderboard_exp, 0), greatest(0, (p.season_level - 1) * 10 + p.season_exp)) desc
        ))::int as rnk
      from public.profiles p
      where p.season_id = v_season_id
    )
    select * from ranked where rnk <= 3 order by rnk asc, score desc
  loop
    update public.profiles
    set
      top3_finishes = top3_finishes + 1,
      updated_at = now()
    where id = v_row.id;

    v_winners := v_winners || jsonb_build_array(
      jsonb_build_object(
        'rank', v_row.rnk,
        'user_id', v_row.id,
        'username', v_row.username,
        'season_level', v_row.season_level,
        'season_exp', v_row.season_exp,
        'score', v_row.score,
        'new_top3_finishes', v_row.top3_finishes + 1
      )
    );
  end loop;

  if jsonb_array_length(v_winners) = 0 then
    raise exception 'No players found in season % to award.', v_season_id;
  end if;

  insert into public.awarded_seasons (season_id, awarded_by, winners, awarded_at)
  values (v_season_id, auth.uid(), v_winners, now());

  return jsonb_build_object(
    'season_id', v_season_id,
    'winners', v_winners
  );
end;
$$;

grant execute on function public.get_leaderboard(text) to authenticated;
grant execute on function public.settle_monthly_leaderboard_rewards(text) to authenticated;
grant execute on function public.settle_weekly_leaderboard_rewards(text) to authenticated;
grant execute on function public.owner_award_current_season_top3(text) to authenticated;
grant execute on function public.owner_reset_user(uuid) to authenticated;
