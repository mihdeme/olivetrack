-- Apply only after phase 8, after CI and review. No production deployment by CI.
begin;
create function public.delete_unused_worker(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 delete from public.workers where id=p_id and owner_id=(select auth.uid());
 if not found then raise exception 'Ouvrier introuvable';end if;
exception when foreign_key_violation then raise exception 'Cet ouvrier possède un historique. Archive-le plutôt que de le supprimer.';
end $$;
revoke all on function public.delete_unused_worker(uuid) from public,anon,authenticated;
grant execute on function public.delete_unused_worker(uuid) to authenticated;
create function public.delete_empty_work_day(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 update public.stock_control set revision=revision+1 where id;
 perform 1 from public.work_days where id=p_id and owner_id=(select auth.uid()) for update;
 if not found then raise exception 'Journée introuvable';end if;
 if exists(select 1 from public.attendances where work_day_id=p_id) or exists(select 1 from public.harvest_groups where work_day_id=p_id)
 or exists(select 1 from public.worker_day_compensations where work_day_id=p_id) or exists(select 1 from public.daily_extra_production where work_day_id=p_id)
 or exists(select 1 from public.group_harvests where work_day_id=p_id) then raise exception 'Journée non vide : retire les éléments avant de la supprimer.';end if;
 delete from public.work_days where id=p_id and owner_id=(select auth.uid());
end $$;
revoke all on function public.delete_empty_work_day(uuid) from public,anon,authenticated;
grant execute on function public.delete_empty_work_day(uuid) to authenticated;

-- Copy only roster and group assignments to an EMPTY target day. Atomic, no wages/sacks.
create function public.copy_previous_team(p_date date) returns integer
language plpgsql security definer set search_path='' as $$
declare o uuid:=(select auth.uid()); prev uuid; target uuid; n integer;
begin
 if o is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 if p_date is null then raise exception 'Date invalide';end if;
 update public.stock_control set revision=revision+1 where id;
 select id into prev from public.work_days where owner_id=o and work_date=p_date-1;
 if prev is null then raise exception 'Aucune journée la veille';end if;
 insert into public.work_days(owner_id,work_date) values(o,p_date) on conflict(owner_id,work_date) do nothing;
 select id into target from public.work_days where owner_id=o and work_date=p_date for update;
 if exists(select 1 from public.attendances where work_day_id=target) or exists(select 1 from public.harvest_groups where work_day_id=target)
 or exists(select 1 from public.worker_day_compensations where work_day_id=target) or exists(select 1 from public.daily_extra_production where work_day_id=target) then raise exception 'La journée doit être vide pour reprendre les groupes.';end if;
 insert into public.harvest_groups(owner_id,work_day_id,name)
 select o,target,name from public.harvest_groups where work_day_id=prev and owner_id=o;
 insert into public.attendances(owner_id,work_day_id,worker_id,group_id)
 select o,target,a.worker_id,ng.id from public.attendances a join public.workers w on w.id=a.worker_id and w.owner_id=o and w.is_active
 left join public.harvest_groups og on og.id=a.group_id and og.owner_id=o
 left join public.harvest_groups ng on ng.work_day_id=target and ng.owner_id=o and ng.name=og.name
 where a.work_day_id=prev and a.owner_id=o;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function public.copy_previous_team(date) from public,anon,authenticated;
grant execute on function public.copy_previous_team(date) to authenticated;

-- Explicit linked inverse; one reversal per adjustment; same effective date.
alter table public.stock_adjustments add column reversal_of uuid unique references public.stock_adjustments(id) on delete restrict;
create function public.reverse_stock_adjustment(p_id uuid,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare o uuid:=(select auth.uid()); a public.stock_adjustments%rowtype; rid uuid;
begin
 if o is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 if p_reason is null or length(btrim(p_reason)) not between 1 and 400 then raise exception 'Motif obligatoire';end if;
 update public.stock_control set revision=revision+1 where id;
 select * into a from public.stock_adjustments where id=p_id and owner_id=o and reversal_of is null;
 if not found then raise exception 'Ajustement original introuvable';end if;
 select id into rid from public.stock_adjustments where reversal_of=p_id and owner_id=o;
 if rid is not null then return rid;end if;
 insert into public.stock_adjustments(owner_id,movement_date,delta_sacks,reason,request_id,reversal_of)
 values(o,a.movement_date,-a.delta_sacks,btrim(p_reason),gen_random_uuid(),a.id) returning id into rid;
 if (select enabled from public.stock_control where id) then perform olivetrack_private.assert_stock_valid();end if;
 return rid;
end $$;
revoke all on function public.reverse_stock_adjustment(uuid,text) from public,anon,authenticated;
grant execute on function public.reverse_stock_adjustment(uuid,text) to authenticated;
commit;
