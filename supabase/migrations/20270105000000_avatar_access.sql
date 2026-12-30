-- A session-scoped view of what equip_avatar and get_leaderboard allow.
-- Existing rights, pending historical evidence, saves and balances are untouched.
begin;
create or replace function public.my_avatar_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  with viewer as (
    select id,role from public.profiles where id=auth.uid()
  ), candidates(item) as (
    select item from levelia_private.avatar_rights where uid=auth.uid() and revoked_at is null
    union select 'character_01'
    union select substr(k,8) from public.store_settings s,
      lateral jsonb_object_keys(case when jsonb_typeof(s.pricing_config)='object'
        then s.pricing_config else '{}'::jsonb end) as keys(k)
      where s.id=1 and left(k,7)='avatar_'
  )
  select jsonb_build_object('uid',v.id,'items',array(
    select item from candidates where levelia_private.avatar_shop(item)
    and levelia_private.avatar_allowed(v.id,item,v.role) order by item
  )) from viewer v
$$;
revoke all on function public.my_avatar_access() from public,anon;
grant execute on function public.my_avatar_access() to authenticated;

-- Group membership is client writable. Apply the same check to lobby changes.
create or replace function levelia_private.check_group_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(levelia_private.avatar_allowed(new.user_id,new.avatar_id,
       (select role from public.profiles where id=new.user_id)),false) then
    new.avatar_id := 'arcane_mage';
  end if;
  return new;
end $$;
revoke all on function levelia_private.check_group_avatar() from public,anon,authenticated;
create or replace trigger check_group_avatar before insert or update of user_id,avatar_id
on public.study_group_members for each row execute function levelia_private.check_group_avatar();

-- A lobby stores a copy of the portrait. Recheck it when a grant disappears,
-- even if the member never writes another lobby update. A second valid grant
-- or a valid role still authorizes that same portrait.
create or replace function levelia_private.recheck_group_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(levelia_private.avatar_allowed(old.uid,old.item,
        (select role from public.profiles where id=old.uid)),false) then
    update public.study_group_members set avatar_id='arcane_mage'
      where user_id=old.uid and avatar_id=old.item;
  end if;
  return null;
end $$;
revoke all on function levelia_private.recheck_group_avatar() from public,anon,authenticated;
create or replace trigger recheck_group_avatar
after delete or update of uid,item,revoked_at on levelia_private.avatar_rights
for each row when (old.revoked_at is null)
execute function levelia_private.recheck_group_avatar();

-- Revalidate stored portraits, including those written by older clients.
-- A change of policy must never destroy evidence or the user's saved choice.
create or replace function levelia_private.refresh_group_avatars(subject uuid)
returns void language sql security definer set search_path = '' as $$
  update public.study_group_members m set avatar_id='arcane_mage'
  where (subject is null or m.user_id=subject)
    and m.avatar_id<>'arcane_mage'
    and not coalesce(levelia_private.avatar_allowed(m.user_id,m.avatar_id,
      (select role from public.profiles where id=m.user_id)),false)
$$;
create or replace function levelia_private.on_avatar_policy_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='profiles' then
    perform levelia_private.refresh_group_avatars(new.id);
  else
    perform levelia_private.refresh_group_avatars(null);
  end if;
  return null;
end $$;
revoke all on function levelia_private.refresh_group_avatars(uuid),
  levelia_private.on_avatar_policy_change() from public,anon,authenticated;
create or replace trigger refresh_member_role after update of role on public.profiles
for each row when (old.role is distinct from new.role)
execute function levelia_private.on_avatar_policy_change();
create or replace trigger refresh_member_prices after insert or delete or update of pricing_config
on public.store_settings for each statement execute function levelia_private.on_avatar_policy_change();
create or replace trigger refresh_member_policy after insert or update or delete
on levelia_private.avatar_policy for each statement execute function levelia_private.on_avatar_policy_change();
select levelia_private.refresh_group_avatars(null);
commit;
