#!/usr/bin/env bash
set -euo pipefail
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
psql -X -v ON_ERROR_STOP=1 <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);
insert into public.olives_buyers(id,name) values('22222222-2222-4222-8222-222222222222','Test concurrent');
select public.record_stock_adjustment('2026-01-01',10,'Stock initial test',gen_random_uuid());
select public.activate_stock_control();
commit;
SQL
PGAPPNAME=olivetrack-stock-first psql -X -v ON_ERROR_STOP=1 >"$tmp/first.log" 2>&1 <<'SQL' &
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);
select public.record_campaign_entry('sale','2026-01-02','22222222-2222-4222-8222-222222222222',100000,800,7,null,null,null,null,'RACE1','Concurrent first',gen_random_uuid());
select pg_sleep(4);
commit;
SQL
pid=$!
ready=0
for i in $(seq 1 40); do
  if [[ "$(psql -X -Atc "select count(*) from pg_stat_activity where application_name='olivetrack-stock-first' and state='active' and query like '%pg_sleep%'")" == "1" ]]; then ready=1; break; fi
  sleep 0.1
done
if [[ "$ready" != "1" ]]; then cat "$tmp/first.log"; wait "$pid" || true; echo "First sale did not hold lock"; exit 1; fi
if PGAPPNAME=olivetrack-stock-second psql -X -v ON_ERROR_STOP=1 >"$tmp/second.log" 2>&1 <<'SQL'
begin;
set local statement_timeout='15s';
set local role authenticated;
select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);
select public.record_campaign_entry('sale','2026-01-02','22222222-2222-4222-8222-222222222222',100000,800,7,null,null,null,null,'RACE2','Concurrent second',gen_random_uuid());
commit;
SQL
then
  wait "$pid" || true
  echo "Second concurrent oversale was accepted"; exit 1
fi
wait "$pid" || { cat "$tmp/first.log"; exit 1; }
grep -q 'Stock insuffisant' "$tmp/second.log" || { cat "$tmp/second.log"; exit 1; }
psql -X -v ON_ERROR_STOP=1 <<'SQL'
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);
do $$
declare s record;
begin
 select * into s from public.stock_summary;
 if s.delivered_sacks<>7 or s.remaining_sacks<>3 then raise exception 'Concurrent stock incorrect: %',s;end if;
end $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
begin
 if exists(select 1 from public.stock_movements) or exists(select 1 from public.stock_adjustments) or exists(select 1 from public.stock_summary) then
 raise exception 'Non-owner can read populated stock';end if;
end $$;
rollback;
SQL
echo "Concurrent deliveries: exactly one accepted, three sacks remain; populated stock is owner-only."
