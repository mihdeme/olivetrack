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
rollback;
