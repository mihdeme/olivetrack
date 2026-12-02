\set ON_ERROR_STOP on
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);
do $$
declare d uuid; d2 uuid; g uuid; w uuid; w2 uuid; w3 uuid; b uuid; sale uuid; legacy uuid; adj uuid; req uuid:=gen_random_uuid(); s record;
begin
 insert into public.work_days(work_date) values('2026-01-01') returning id into d;
 insert into public.work_days(work_date) values('2026-01-02') returning id into d2;
 insert into public.workers(full_name) values('Test Collectif') returning id into w;
 insert into public.workers(full_name) values('Test Individuel') returning id into w2;
 insert into public.workers(full_name) values('Test Journalier') returning id into w3;
 insert into public.harvest_groups(work_day_id,name) values(d,'Test Groupe') returning id into g;
 insert into public.attendances(work_day_id,worker_id,group_id) values(d,w,g),(d,w2,null),(d,w3,null);
 perform public.save_group_harvest(g,20,10000);
 perform public.save_individual_compensation(d,w2,'individual_sacks',5,10000);
 perform public.save_individual_compensation(d,w3,'daily',1,12000);
 perform public.save_daily_extra_production(d,8,'Production journaliers hors groupes');
 insert into public.olives_buyers(name) values('Test Acheteur') returning id into b;
 select * into s from public.stock_summary;
 if s.harvested_sacks<>33 or s.remaining_sacks<>33 or s.enabled then raise exception 'Incorrect initial stock: %',s;end if;
 legacy:=public.record_campaign_entry('sale','2026-01-02',b,100000,800,null,null,null,null,null,'OLD','Ancien bon',gen_random_uuid());
 begin
  perform public.activate_stock_control();
  raise exception 'Activation accepted unknown legacy delivery';
 exception when check_violation then null;end;
 perform public.reverse_campaign_entry(legacy,'Annulation du bon de test',gen_random_uuid());
 perform public.activate_stock_control();
 sale:=public.record_campaign_entry('sale','2026-01-02',b,100000,800,25,null,null,null,null,'SALE','Livraison',gen_random_uuid());
 execute 'set constraints all immediate';
 execute 'set constraints all deferred';
 select * into s from public.stock_summary;
 if not s.enabled or s.harvested_sacks<>33 or s.delivered_sacks<>25 or s.remaining_sacks<>8 then raise exception 'Incorrect stock after sale: %',s;end if;
 begin
  perform public.record_campaign_entry('sale','2026-01-02',b,10000,800,9,null,null,null,null,'OVER','Survente',gen_random_uuid());
  execute 'set constraints all immediate';
  raise exception 'Oversale accepted';
 exception when check_violation then null;end;
 begin
  perform public.record_campaign_entry('sale','2026-01-02',b,10000,800,null,null,null,null,null,'NULL','Missing sacks',gen_random_uuid());
  execute 'set constraints all immediate';
  raise exception 'Missing sack count accepted';
 exception when check_violation then null;end;
 begin
  perform public.save_group_harvest(g,10,10000);
  execute 'set constraints all immediate';
  raise exception 'Retroactive negative balance accepted';
 exception when check_violation then null;end;
 begin
  perform public.record_stock_adjustment('2025-12-31',-1,'Before production',gen_random_uuid());
  execute 'set constraints all immediate';
  raise exception 'Negative historical daily balance accepted';
 exception when check_violation then null;end;
 adj:=public.record_stock_adjustment('2026-01-02',-2,'Pertes',req);
 if adj<>public.record_stock_adjustment('2026-01-02',-2,'Pertes',req) then raise exception 'Adjustment not idempotent';end if;
 execute 'set constraints all immediate';
 execute 'set constraints all deferred';
 -- Status RPC deletes then reinserts an individual accrual; valid final state must pass.
 perform public.change_worker_day_status(d,w2,'individual_sacks',null,5,11000);
 execute 'set constraints all immediate';
 execute 'set constraints all deferred';
 select * into s from public.stock_summary;
 if s.remaining_sacks<>6 then raise exception 'Retry or wage edit changed physical stock: %',s;end if;
 -- Atomic reclassification preserves 33 physical sacks when pay changes.
 perform public.change_worker_status_with_stock(d,w2,'daily',null,1,12000,8,13,'Reclassement de 5 sacs');
 execute 'set constraints all immediate';
 execute 'set constraints all deferred';
 select * into s from public.stock_summary;
 if s.remaining_sacks<>6 or s.harvested_sacks<>33 then raise exception 'Reclassification changed stock';end if;
 begin
  perform public.save_group_harvest_with_stock(g,15,10000,8,18,'Stale extra');
  raise exception 'Stale extra overwrite accepted';
 exception when serialization_failure then null;end;
 if (select sacks from public.group_harvests where group_id=g)<>20 then raise exception 'Stale correction not atomic';end if;
 perform public.save_group_harvest_with_stock(g,15,10000,13,18,'Reclassement de 5 sacs');
 execute 'set constraints all immediate';
 execute 'set constraints all deferred';
 select * into s from public.stock_summary;
 if s.remaining_sacks<>6 or s.harvested_sacks<>33 then raise exception 'Group reclassification changed physical stock';end if;
 perform public.save_group_harvest_with_stock(g,20,10000,18,13,'Rétablissement');
 execute 'set constraints all immediate';
 execute 'set constraints all deferred';
 perform public.reverse_campaign_entry(sale,'Annulation',gen_random_uuid());
 execute 'set constraints all immediate';
 execute 'set constraints all deferred';
 select * into s from public.stock_summary;
 if s.delivered_sacks<>0 or s.remaining_sacks<>31 then raise exception 'Wrong sale reversal stock: %',s;end if;
 if (select amount_cents from public.worker_day_compensations where worker_id=w3)<>12000 then raise exception 'Daily wage modified by production';end if;
 -- Verify failed edits rolled back and immutable adjustments cannot be altered.
 if (select sacks from public.group_harvests where group_id=g)<>20 then raise exception 'Rejected correction persisted';end if;
 begin
  update public.stock_adjustments set delta_sacks=2 where id=adj;
  raise exception 'Direct adjustment edit accepted';
 exception when insufficient_privilege then null;end;
 if (select count(*) from public.stock_adjustments)<>1 then raise exception 'Unexpected adjustments';end if;
end $$;
set constraints all immediate;
rollback;

-- Owner authorization and RLS, including security-invoker views.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$
begin
 if exists(select 1 from public.stock_summary) then raise exception 'Other user sees summary';end if;
 begin
  perform public.record_stock_adjustment(current_date,1,'Unauthorized',gen_random_uuid());
  raise exception 'Unauthorized adjustment accepted';
 exception when insufficient_privilege then null;end;
 begin
  perform public.activate_stock_control();
  raise exception 'Unauthorized activation accepted';
 exception when insufficient_privilege then null;end;
end $$;
rollback;

do $$
begin
 if has_table_privilege('anon','public.stock_summary','SELECT') or
 has_table_privilege('authenticated','public.stock_adjustments','INSERT') or
 has_table_privilege('authenticated','public.stock_control','UPDATE') or
 has_function_privilege('anon','public.record_stock_adjustment(date,integer,text,uuid)','EXECUTE')
 then raise exception 'Unexpected stock privileges';end if;
end $$;
