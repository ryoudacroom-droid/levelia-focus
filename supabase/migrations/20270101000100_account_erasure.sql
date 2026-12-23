begin;
-- Fail closed until the owner has reconciled the actual buckets, policies,
-- retention obligations and foreign keys against this release's inventory.
alter table levelia_private.accounts add column if not exists erasing boolean not null default false;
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
 update levelia_private.accounts set erasing=true where uid=account_id;
 select coalesce(jsonb_agg(name),'[]'::jsonb) into files from storage.objects
 where owner_id=account_id::text and bucket_id='topup-receipts';
 return files;
end $$;
revoke all on function public.levelia_erasure_plan(uuid) from public,anon,authenticated;
grant execute on function public.levelia_erasure_plan(uuid) to service_role;

create or replace function levelia_private.guard_erasure() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from levelia_private.accounts where uid=new.user_id and erasing)
 then raise exception 'account removal in progress'; end if;
 return new;
end $$;
drop trigger if exists levelia_erasure on public.user_saves;
create trigger levelia_erasure before insert or update on public.user_saves for each row execute function levelia_private.guard_erasure();

-- Run in the Auth delete transaction alongside FK cascades, including hosted groups.
create or replace function levelia_private.remove_summaries() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from levelia_private.accounts where uid=old.id and erasing) then return old; end if;
 if exists(select 1 from storage.objects where owner_id=old.id::text) then raise exception 'storage pending'; end if;
 update public.awarded_seasons set winners=(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(winners) x where x->>'user_id' is distinct from old.id::text)
 where winners @> jsonb_build_array(jsonb_build_object('user_id',old.id));
 update public.monthly_leaderboard_settlements set top3_summary=(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(top3_summary) x where x->>'user_id' is distinct from old.id::text)
 where top3_summary @> jsonb_build_array(jsonb_build_object('user_id',old.id));
 update public.weekly_leaderboard_settlements set top3_summary=(select coalesce(jsonb_agg(x),'[]') from jsonb_array_elements(top3_summary) x where x->>'user_id' is distinct from old.id::text)
 where top3_summary @> jsonb_build_array(jsonb_build_object('user_id',old.id));
 return old;
end $$;
drop trigger if exists levelia_remove_summaries on auth.users;
create trigger levelia_remove_summaries before delete on auth.users for each row execute function levelia_private.remove_summaries();
notify pgrst,'reload schema';
commit;
