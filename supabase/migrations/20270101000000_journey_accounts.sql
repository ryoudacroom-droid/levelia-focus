begin;
create schema if not exists levelia_private;
revoke all on schema levelia_private from public, anon, authenticated;
create table if not exists levelia_private.accounts(
 uid uuid primary key references auth.users(id) on delete cascade,
 login text unique, import_id uuid unique, imported_at timestamptz,
 eligible boolean not null, recovery_email_reward_claimed boolean not null default false,
 deletion_requested_at timestamptz
);
create table if not exists levelia_private.claims(
 uid uuid references auth.users(id) on delete cascade, event text not null,
 outcome jsonb not null, claimed_at timestamptz default now(), primary key(uid,event)
);
create table if not exists levelia_private.throttles(
 subject text primary key, since timestamptz not null, attempts integer not null
);
alter table levelia_private.accounts enable row level security;
alter table levelia_private.claims enable row level security;
alter table levelia_private.throttles enable row level security;
revoke all on all tables in schema levelia_private from public,anon,authenticated;
-- Legacy sign-in was derived from the synthetic address, never the mutable display name.
insert into levelia_private.accounts(uid,login,eligible)
select id,case when lower(email) like '%@leveliafocus.app' then split_part(lower(email),'@',1) end,
 email_confirmed_at is null or coalesce(lower(email) like '%@leveliafocus.app',false)
from auth.users on conflict(uid) do nothing;

create or replace function levelia_private.register_account() returns trigger
language plpgsql security definer set search_path='' as $$
declare handle text;
begin
 handle:=case when lower(new.email) like '%@leveliafocus.app' then split_part(lower(new.email),'@',1)
 else lower(trim(new.raw_user_meta_data->>'username')) end;
 if handle is not null and handle !~ '^[a-z0-9_]{3,20}$' then raise exception 'invalid login'; end if;
 insert into levelia_private.accounts(uid,login,eligible,import_id)
 values(new.id,handle,true,nullif(new.raw_user_meta_data->>'guest_import','')::uuid);
 return new;
end $$;
drop trigger if exists levelia_register on auth.users;
create trigger levelia_register after insert on auth.users for each row execute function levelia_private.register_account();

-- Service-role only. Never expose an address to an unauthenticated caller.
create or replace function public.levelia_resolve(identifier text) returns text
language sql security definer set search_path='' as $$
 select u.email from levelia_private.accounts a join auth.users u on u.id=a.uid
 where (a.login=lower(trim(identifier)) or lower(u.email)=lower(trim(identifier)))
 and u.email_confirmed_at is not null and lower(u.email) not like '%@leveliafocus.app'
$$;
create or replace function public.levelia_limit(subject_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare n int;
begin
 delete from levelia_private.throttles where since<now()-interval '15 minutes';
 insert into levelia_private.throttles as t values(subject_key,now(),1)
 on conflict(subject) do update set attempts=t.attempts+1 returning attempts into n;
 return n<=6;
end $$;
create or replace function public.levelia_delete_request(account_id uuid) returns boolean
language sql security definer set search_path='' as $$
 update levelia_private.accounts set deletion_requested_at=coalesce(deletion_requested_at,now())
 where uid=account_id returning true
$$;
revoke all on function public.levelia_resolve(text),public.levelia_limit(text),public.levelia_delete_request(uuid) from public,anon,authenticated;
grant execute on function public.levelia_resolve(text),public.levelia_limit(text),public.levelia_delete_request(uuid) to service_role;

-- A stale pre-reward upload must refetch before it can replace the save.
create or replace function levelia_private.check_receipts() returns trigger
language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') then
  if (new.game_state#>>'{journey,recoveryEmailRewardClaimed}')::boolean is distinct from
     (old.game_state#>>'{journey,recoveryEmailRewardClaimed}')::boolean
     or coalesce((new.game_state#>>'{journey,studyHubTutorialRewardClaimed}')::boolean,false)
       <> coalesce((old.game_state#>>'{journey,studyHubTutorialRewardClaimed}')::boolean,false)
  then raise exception 'reload rewards' using errcode='40001'; end if;
 end if;
 return new;
end $$;
drop trigger if exists levelia_receipts on public.user_saves;
create trigger levelia_receipts before insert or update on public.user_saves for each row execute function levelia_private.check_receipts();

create or replace function public.claim_journey(event_key text, finish_study boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); g jsonb; j jsonb; result jsonb; boxes jsonb;
begin
 if who is null then raise exception 'authentication required'; end if;
 select game_state into strict g from public.user_saves where user_id=who for update;
 select outcome into result from levelia_private.claims where uid=who and event=event_key;
 if found then return result; end if;
 j:=coalesce(g->'journey','{}'::jsonb);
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
 return result;
end $$;

-- The snapshot already includes guest payouts. Register receipts without adding balances.
create or replace function public.import_journey(ticket uuid, game jsonb, hub jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); prior timestamptz; j jsonb:=coalesce(game->'journey','{}'::jsonb);
begin
 select imported_at into strict prior from levelia_private.accounts where uid=who and import_id=ticket for update;
 if prior is not null then return true; end if;
 if exists(select 1 from public.profiles where id=who) then raise exception 'existing account'; end if;
 j:=j-'wizard'-'dashboard'-'recoveryEmailRewardClaimed'-'studyHubTutorialRewardClaimed';
 if (j->'events') ? 'dashboard.v1' then
  insert into levelia_private.claims(uid,event,outcome) values(who,'dashboard.v1','{"fp":1,"imported":true}');
 end if;
 if (j->'events') ? 'study.v1' then
  insert into levelia_private.claims(uid,event,outcome) values(who,'study.v1','{"fp":50,"imported":true}');
  j:=j||'{"claim":"confirmed","studyHubTutorialCompleted":true,"studyHubTutorialRewardClaimed":true}';
 end if;
 insert into public.user_saves(user_id,game_state,study_hub_state) values(who,jsonb_set(game,'{journey}',j),hub);
 update levelia_private.accounts set imported_at=now() where uid=who;
 return true;
end $$;
revoke all on function public.claim_journey(text,boolean),public.import_journey(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.claim_journey(text,boolean),public.import_journey(uuid,jsonb,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
