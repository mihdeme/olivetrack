begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);
do $$
declare w uuid; unused uuid; d uuid; g uuid; a uuid; r uuid; r2 uuid; target uuid;
begin
 insert into public.workers(full_name) values('Phase9 actif') returning id into w;
 insert into public.workers(full_name) values('Phase9 inutilisé') returning id into unused;
 perform public.delete_unused_worker(unused);
 if exists(select 1 from public.workers where id=unused) then raise exception 'Delete failed';end if;
 insert into public.work_days(work_date) values('2025-11-01') returning id into d;
 insert into public.harvest_groups(work_day_id,name) values(d,'Phase9 G') returning id into g;
 insert into public.attendances(work_day_id,worker_id,group_id) values(d,w,g);
 begin perform public.delete_unused_worker(w);raise exception 'Unexpected worker deletion';exception when others then if sqlerrm not like 'Cet ouvrier possède%' then raise;end if;end;
 begin perform public.delete_empty_work_day(d);raise exception 'Unexpected day deletion';exception when others then if sqlerrm not like 'Journée non vide%' then raise;end if;end;
 if public.copy_previous_team('2025-11-02')<>1 then raise exception 'Copy count';end if;
 select id into target from public.work_days where work_date='2025-11-02';
 if not exists(select 1 from public.attendances a join public.harvest_groups g on a.group_id=g.id where a.work_day_id=target and a.worker_id=w and g.name='Phase9 G') then raise exception 'Copy assignment';end if;
 if exists(select 1 from public.group_harvests where work_day_id=target) or exists(select 1 from public.worker_day_compensations where work_day_id=target) then raise exception 'Unexpected wages';end if;
 begin perform public.copy_previous_team('2025-11-02');raise exception 'Duplicate copy';exception when others then if sqlerrm not like 'La journée doit être vide%' then raise;end if;end;
 insert into public.work_days(work_date) values('2025-11-03') returning id into d;
 perform public.delete_empty_work_day(d);
 if exists(select 1 from public.work_days where id=d) then raise exception 'Day remains';end if;
 a:=public.record_stock_adjustment('2025-11-01',10,'Test',gen_random_uuid());
 r:=public.reverse_stock_adjustment(a,'Correction');
 r2:=public.reverse_stock_adjustment(a,'Correction');
 if r<>r2 or (select sum(delta_sacks) from public.stock_adjustments where id=a or reversal_of=a)<>0 then raise exception 'Reversal not idempotent';end if;
 begin perform public.reverse_stock_adjustment(r,'Invalid');raise exception 'Reversed reversal';exception when others then if sqlerrm not like 'Ajustement original%' then raise;end if;end;
end $$;
set constraints all immediate;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
do $$ begin
 begin perform public.delete_unused_worker(gen_random_uuid());raise exception 'Unauthorized';exception when insufficient_privilege then null;end;
 begin perform public.copy_previous_team('2025-11-03');raise exception 'Unauthorized';exception when insufficient_privilege then null;end;
 begin perform public.reverse_stock_adjustment(gen_random_uuid(),'Test');raise exception 'Unauthorized';exception when insufficient_privilege then null;end;
end $$;
-- Correction atomicity and retry: invalid replacement rolls back its inverse.
select set_config('request.jwt.claim.sub','06070673-2b2b-4d95-bb32-c626404f0601',true);
do $$
declare b uuid; w uuid; e uuid; p uuid; k uuid:=gen_random_uuid(); pk uuid:=gen_random_uuid(); result_id uuid; pr uuid; u uuid;
begin
 insert into public.olives_buyers(name) values('Correction test') returning id into b;
 insert into public.olives_buyers(name) values('Buyer unused') returning id into u;
 perform public.delete_unused_buyer(u);
 if exists(select 1 from public.olives_buyers where id=u) then raise exception 'Buyer deletion';end if;
 e:=public.record_campaign_entry('receipt','2025-11-01',b,null,null,null,null,10000,null,'cash','','',gen_random_uuid());
 begin perform public.correct_campaign_entry(e,'Invalid','2025-11-01',b,null,null,null,null,-1,null,'cash','','',gen_random_uuid());raise exception 'Invalid accepted';exception when sqlstate '22023' then null;end;
 if exists(select 1 from public.campaign_ledger where reversal_of=e) then raise exception 'Partial correction';end if;
 result_id:=public.correct_campaign_entry(e,'Fix','2025-11-01',b,null,null,null,null,20000,null,'cash','','',k);
 if result_id<>public.correct_campaign_entry(e,'Fix','2025-11-01',b,null,null,null,null,20000,null,'cash','','',k) then raise exception 'Retry mismatch';end if;
 if (select sum(amount_cents) from public.campaign_ledger where buyer_id=b)<>20000 then raise exception 'Corrected receipt sum';end if;
 if (select entry_date from public.campaign_ledger where reversal_of=e)<>'2025-11-01'::date then raise exception 'Correction date';end if;
 insert into public.workers(full_name) values('Paiement correction') returning id into w;
 p:=public.record_worker_payment(w,10000,'advance','2025-11-01','',gen_random_uuid());
 pr:=public.correct_worker_payment(p,'Fix',15000,'advance','2025-11-01','',pk);
 if pr<>public.correct_worker_payment(p,'Fix',15000,'advance','2025-11-01','',pk) then raise exception 'Payment retry';end if;
 if (select sum(amount_cents) from public.worker_payments where worker_id=w)<>15000 then raise exception 'Payment correction sum';end if;
end $$;
set constraints all immediate;
-- Batch payment: failed member rolls back every earlier write, retries are idempotent.
do $$
declare w1 uuid; w2 uuid; d uuid; rows jsonb; k1 uuid:=gen_random_uuid(); k2 uuid:=gen_random_uuid();
begin
 insert into public.workers(full_name) values('Batch 1') returning id into w1;
 insert into public.workers(full_name) values('Batch 2') returning id into w2;
 insert into public.work_days(work_date) values('2025-11-05') returning id into d;
 perform public.change_worker_day_status(d,w1,'daily',null,1,12000);
 perform public.change_worker_day_status(d,w2,'daily',null,1,12000);
 rows:=jsonb_build_array(jsonb_build_object('worker_id',w1,'amount_cents',10000,'request_id',k1),jsonb_build_object('worker_id',w2,'amount_cents',20000,'request_id',k2));
 begin perform public.record_weekly_batch('2025-11-05',rows);raise exception 'Invalid batch accepted';exception when sqlstate '22023' then null;end;
 if exists(select 1 from public.worker_payments where worker_id in(w1,w2)) then raise exception 'Partial batch';end if;
 rows:=jsonb_build_array(jsonb_build_object('worker_id',w1,'amount_cents',10000,'request_id',k1),jsonb_build_object('worker_id',w2,'amount_cents',12000,'request_id',k2));
 if public.record_weekly_batch('2025-11-05',rows)<>2 then raise exception 'Wrong batch count';end if;
 if public.record_weekly_batch('2025-11-05',rows)<>2 then raise exception 'Retry failed';end if;
 if (select count(*) from public.worker_payments where worker_id in(w1,w2))<>2 then raise exception 'Duplicate batch';end if;
end $$;
set constraints all immediate;
rollback;
