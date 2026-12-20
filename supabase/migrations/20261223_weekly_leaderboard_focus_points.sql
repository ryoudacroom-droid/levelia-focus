-- ============================================================================
-- Levelia Focus — Replace Weekly Season Leaderboard Rewards with Focus Points
-- Migration: 20261223_weekly_leaderboard_focus_points.sql (Idempotent)
--
-- New Weekly Season Leaderboard Focus Points Rewards:
--   Rank 1:    300 Focus Points + Top 3 Prestige Credit (no Top 100 bonus)
--   Rank 2:    200 Focus Points + Top 3 Prestige Credit (no Top 100 bonus)
--   Rank 3:    150 Focus Points + Top 3 Prestige Credit (no Top 100 bonus)
--   Rank 4-100: +75 Focus Points
-- (Season completion +75 pts is granted in-app when reaching Season Lv. 100)
-- ============================================================================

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
    to_char(date_trunc('week', now() at time zone 'UTC') - interval '1 day', 'IYYY-"W"IW')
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
  v_focus_pts int;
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

  for v_row in
    select ws.user_id, ws.score, ws.final_rank,
           coalesce(p.username, 'Player') as username,
           coalesce(p.top3_finishes, 0) as top3_finishes,
           coalesce(p.season_level, 1) as season_level,
           coalesce(p.season_exp, 0) as season_exp
    from public.weekly_leaderboard_snapshots ws
    left join public.profiles p on p.id = ws.user_id
    where ws.season_id = v_target_season
      and ws.score >= 150
      and ws.final_rank <= 100
    order by ws.final_rank asc, ws.score desc
  loop
    v_reward_payload := null;
    v_focus_pts := 0;
    v_is_top3_bracket := false;

    if v_row.final_rank = 1 and v_row.score >= 500 then
      v_is_top3_bracket := true;
      v_focus_pts := 300;
    elsif v_row.final_rank = 2 and v_row.score >= 400 then
      v_is_top3_bracket := true;
      v_focus_pts := 200;
    elsif v_row.final_rank = 3 and v_row.score >= 300 then
      v_is_top3_bracket := true;
      v_focus_pts := 150;
    elsif v_row.final_rank >= 4 and v_row.final_rank <= 100 and v_row.score >= 150 then
      v_focus_pts := 75;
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

      v_reward_payload := jsonb_build_object(
        'top3Awarded', true,
        'focusPoints', v_focus_pts
      );
      v_title_en := 'Weekly Season Top 3 — Rank #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_title_ar := 'أفضل 3 في الموسم الأسبوعي — المركز #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_body_en := 'Congratulations! You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' Season EXP and earned ' || v_focus_pts || ' Focus Points + Top 3 Prestige Credit.';
      v_body_ar := 'مبروك! أنهيت الأسبوع في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' Season EXP وحصلت على ' || v_focus_pts || ' نقطة تركيز + شارة Top 3.';

      v_awarded_winners := v_awarded_winners || jsonb_build_array(
        jsonb_build_object(
          'rank', v_row.final_rank,
          'user_id', v_row.user_id,
          'username', v_row.username,
          'season_level', v_row.season_level,
          'season_exp', v_row.season_exp,
          'score', v_row.score,
          'focus_points', v_focus_pts,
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
          'focus_points', v_focus_pts,
          'crates', 0
        )
      );
    elsif v_focus_pts > 0 then
      v_reward_payload := jsonb_build_object('focusPoints', v_focus_pts);
      v_title_en := 'Weekly Season Top 100 — Rank #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_title_ar := 'أفضل 100 في الموسم الأسبوعي — المركز #' || v_row.final_rank || ' (' || v_target_season || ')';
      v_body_en := 'You finished Rank #' || v_row.final_rank || ' with ' || v_row.score || ' Season EXP! Reward: +' || v_focus_pts || ' Focus Points.';
      v_body_ar := 'أنهيت الأسبوع في المركز #' || v_row.final_rank || ' بـ ' || v_row.score || ' Season EXP! مكافأتك: +' || v_focus_pts || ' نقطة تركيز.';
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
