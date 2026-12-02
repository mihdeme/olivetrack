-- ADMIN ONLY. Run after backup and explicit authorization, before phase 8 migration.
-- Default is a dry run: ROLLBACK. To execute, review counts and explicitly change
-- the final ROLLBACK to COMMIT in the reviewed execution copy, not this file.
begin;
set local lock_timeout='10s';
do $$
begin
 if to_regclass('public.stock_control') is not null then
  raise exception 'Reset intended BEFORE phase 8 migration only';
 end if;
 if current_user in ('anon','authenticated') then
  raise exception 'Administrator required';
 end if;
end $$;
lock table public.workers,public.work_days,public.harvest_groups,public.attendances,
 public.group_harvests,public.worker_earnings,public.worker_day_compensations,
 public.worker_payments,public.olives_buyers,public.campaign_ledger in access exclusive mode;
-- Single owner only: refuse to erase unexpected third-party records.
do $$
declare t text; n bigint;
begin
 foreach t in array array['workers','work_days','harvest_groups','attendances','group_harvests','worker_earnings','worker_day_compensations','worker_payments','olives_buyers','campaign_ledger'] loop
  execute format('select count(*) from public.%I where owner_id is distinct from $1',t) into n using '06070673-2b2b-4d95-bb32-c626404f0601'::uuid;
  if n<>0 then raise exception 'Unexpected owner in %',t;end if;
  execute format('select count(*) from public.%I',t) into n;
  raise notice 'Before reset: % = %',t,n;
 end loop;
end $$;
-- Explicit full FK closure; NO CASCADE, no auth schema, no schema or role changes.
truncate table public.worker_earnings,public.worker_day_compensations,
 public.worker_payments,public.campaign_ledger,public.attendances,public.group_harvests,
 public.harvest_groups,public.work_days,public.workers,public.olives_buyers;
do $$
declare t text; n bigint;
begin
 foreach t in array array['workers','work_days','harvest_groups','attendances','group_harvests','worker_earnings','worker_day_compensations','worker_payments','olives_buyers','campaign_ledger'] loop
  execute format('select count(*) from public.%I',t) into n;
  if n<>0 then raise exception 'Reset incomplete: %',t;end if;
 end loop;
end $$;
rollback;
