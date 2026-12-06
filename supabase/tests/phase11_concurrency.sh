#!/usr/bin/env bash
set -euo pipefail
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
auth="set local role authenticated; select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);"
d=33333333-3333-4333-8333-333333333301
g=33333333-3333-4333-8333-333333333302
w=33333333-3333-4333-8333-333333333303
k=33333333-3333-4333-8333-333333333304
psql -X -v ON_ERROR_STOP=1 <<SQL
begin;
$auth
insert into public.work_days(id,work_date) values('$d','2026-09-03');
insert into public.workers(id,full_name) values('$w','Concurrent residual');
insert into public.harvest_groups(id,work_day_id,name) values('$g','$d','Concurrent group');
select public.bulk_attendance('$d',array['$w'::uuid],'present',null);
select public.bulk_attendance('$d',array['$w'::uuid],'assign','$g');
commit;
SQL
call="select public.save_residual_contribution('$d','$g',null,60000,80000,10000,0,'$k');"
PGAPPNAME=residual-first psql -X -v ON_ERROR_STOP=1 >"$tmp/first" 2>&1 <<SQL &
begin;
$auth
$call
select pg_sleep(4);
commit;
SQL
pid=$!
ready=0
for i in $(seq 1 60); do
 if [[ "$(psql -X -Atc "select count(*) from pg_stat_activity where application_name='residual-first' and state='active' and query like '%pg_sleep%'")" == "1" ]]; then ready=1;break;fi
 sleep .1
done
if [[ "$ready" != 1 ]];then cat "$tmp/first";wait "$pid" || true;exit 1;fi
psql -X -v ON_ERROR_STOP=1 <<SQL
begin;
set local statement_timeout='15s';
$auth
$call
commit;
SQL
wait "$pid" || { cat "$tmp/first";exit 1; }
psql -X -v ON_ERROR_STOP=1 <<SQL
begin;
$auth
do \$\$
begin
 if (select count(*) from public.residual_contributions where group_id='$g')<>1 or (select sum(amount_cents) from public.residual_earnings where worker_id='$w')<>7500 then raise exception 'Duplicate residual';end if;
end \$\$;
commit;
SQL
rev=$(psql -X -Atc "select revision from public.residual_contributions where group_id='$g'")
PGAPPNAME=residual-correction psql -X -v ON_ERROR_STOP=1 >"$tmp/correct" 2>&1 <<SQL &
begin;
$auth
select public.save_residual_contribution('$d','$g',null,20000,80000,10000,$rev,gen_random_uuid());
select pg_sleep(4);
commit;
SQL
pid=$!
ready=0
for i in $(seq 1 60); do
 if [[ "$(psql -X -Atc "select count(*) from pg_stat_activity where application_name='residual-correction' and state='active' and query like '%pg_sleep%'")" == "1" ]]; then ready=1;break;fi
 sleep .1
done
if [[ "$ready" != 1 ]];then cat "$tmp/correct";wait "$pid" || true;exit 1;fi
if psql -X -v ON_ERROR_STOP=1 >"$tmp/payment" 2>&1 <<SQL
begin;
set local statement_timeout='15s';
$auth
select public.record_worker_payment('$w',7500,'final','2026-09-04','Concurrent ceiling',gen_random_uuid());
commit;
SQL
then wait "$pid" || true;echo 'Overpayment accepted';exit 1;fi
wait "$pid" || { cat "$tmp/correct";exit 1; }
grep -q 'Paiement supérieur au solde disponible' "$tmp/payment" || { cat "$tmp/payment";exit 1; }
psql -X -v ON_ERROR_STOP=1 <<SQL
begin;
$auth
select public.record_worker_payment('$w',2500,'final','2026-09-04','Corrected ceiling',gen_random_uuid());
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do \$\$
begin
 if exists(select 1 from public.residual_contributions) or exists(select 1 from public.residual_earnings) or exists(select 1 from public.residual_requests) then raise exception 'Non-owner residual read';end if;
end \$\$;
commit;
SQL
echo 'Residual concurrency: identical retry once, corrected payment ceiling, populated RLS OK'
