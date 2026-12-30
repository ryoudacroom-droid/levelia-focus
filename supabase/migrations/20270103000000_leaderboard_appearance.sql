-- Requires backend_contracts. Keep the profile view and all table grants unchanged.
-- Owner rights are needed only to project a catalog ID from another player's save.
-- auth.uid() is mandatory. Only existing authenticated clients may call the RPC.
begin;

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
            'avatar_id', case
              when appearance.id in ('arcane_mage', 'azure_sentinel', 'hooded_mage',
                                     'female_scholar', 'female_guardian', 'female_sage')
                then appearance.id
              when appearance.id = 'character_01' and r.role in ('owner', 'admin')
                then appearance.id
              when appearance.id = 'character_01' and
                   (select pricing_config #>> '{avatar_character_01,adminOnly}'
                      from public.store_settings where id = 1) = 'true'
                then null
              when appearance.id in (
                'formal_girl', 'cyber_runner', 'sung_jinwoo', 'yamato_hybrid',
                'kaido_hybrid', 'character_01', 'kaito', 'flower_girl', 'royal_butler',
                'hinata', 'rem', 'mikasa_ackerman', 'violet_evergarden', 'yor_forger',
                'captain_america', 'loki', 'spider_man', 'naruto_sage_mode',
                'sasuke_uchiha', 'madara_uchiha', 'luffy_gear_5'
              ) and jsonb_typeof(s.game_state #> '{avatar,ownedIds}') = 'array'
                and (s.game_state #> '{avatar,ownedIds}') ? appearance.id
                then appearance.id
              else null
            end,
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
        -- Join only the bounded page. Never return the save or query per player.
        left join public.user_saves s on s.user_id = r.id
        cross join lateral (
          select case s.game_state #>> '{avatar,selectedId}'
            when 'male_scholar' then 'arcane_mage'
            when 'male_guardian' then 'azure_sentinel'
            when 'male_sage' then 'hooded_mage'
            else s.game_state #>> '{avatar,selectedId}'
          end as id
        ) appearance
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
