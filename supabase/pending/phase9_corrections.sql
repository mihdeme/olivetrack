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
-- A correction fixes a data-entry error, not a new real cash event. The inverse
-- has the original effective date; the replacement has the explicitly chosen date.
-- A deterministic inverse key binds it to the replacement key on retries.
create function public.correct_campaign_entry(p_id uuid,p_reason text,p_entry_date date,p_buyer_id uuid,p_weight_grams bigint,p_unit_price_cents integer,p_sacks integer,p_harvest_date date,p_amount_cents bigint,p_category text,p_method text,p_reference text,p_note text,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare o uuid:=(select auth.uid()); a public.campaign_ledger%rowtype; r public.campaign_ledger%rowtype; inverse_key uuid; result_id uuid;
begin
 if o is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 if p_request_id is null or p_reason is null or length(btrim(p_reason)) not between 1 and 400 then raise exception 'Motif et clé obligatoires';end if;
 inverse_key:=md5(p_request_id::text||':campaign-correction')::uuid;
 update public.stock_control set revision=revision+1 where id;
 select * into a from public.campaign_ledger where id=p_id and owner_id=o and reversal_of is null;
 if not found then raise exception 'Opération originale introuvable';end if;
 select * into r from public.campaign_ledger where reversal_of=a.id;
 if found then
  if r.request_id<>inverse_key or r.note<>btrim(p_reason) or not exists(select 1 from public.campaign_ledger where request_id=p_request_id and owner_id=o and reversal_of is null) then raise exception 'Cette opération est déjà annulée ou modifiée';end if;
 else
  if exists(select 1 from public.campaign_ledger where request_id=p_request_id) then raise exception 'Clé déjà utilisée';end if;
  insert into public.campaign_ledger(owner_id,kind,entry_date,buyer_id,harvest_date,sacks,weight_grams,unit_price_cents,amount_cents,category,method,reference,note,reversal_of,request_id)
  values(o,a.kind||'_reversal',a.entry_date,a.buyer_id,a.harvest_date,-a.sacks,-a.weight_grams,a.unit_price_cents,-a.amount_cents,a.category,a.method,a.reference,btrim(p_reason),a.id,inverse_key);
 end if;
 result_id:=public.record_campaign_entry(a.kind,p_entry_date,p_buyer_id,p_weight_grams,p_unit_price_cents,p_sacks,p_harvest_date,p_amount_cents,p_category,p_method,p_reference,p_note,p_request_id);
 if (select enabled from public.stock_control where id) then perform olivetrack_private.assert_stock_valid();end if;
 return result_id;
end $$;
revoke all on function public.correct_campaign_entry(uuid,text,date,uuid,bigint,integer,integer,date,bigint,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.correct_campaign_entry(uuid,text,date,uuid,bigint,integer,integer,date,bigint,text,text,text,text,uuid) to authenticated;
create function public.correct_worker_payment(p_id uuid,p_reason text,p_amount bigint,p_kind text,p_date date,p_note text,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare o uuid:=(select auth.uid()); a public.worker_payments%rowtype; r public.worker_payments%rowtype; inverse_key uuid;
begin
 if o is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 if p_request_id is null or p_reason is null or length(btrim(p_reason)) not between 1 and 400 then raise exception 'Motif et clé obligatoires';end if;
 inverse_key:=md5(p_request_id::text||':payment-correction')::uuid;
 select * into a from public.worker_payments where id=p_id and owner_id=o and reversal_of is null;
 if not found then raise exception 'Paiement original introuvable';end if;
 perform 1 from public.workers where id=a.worker_id and owner_id=o for update;
 select * into r from public.worker_payments where reversal_of=a.id;
 if found then
  if r.request_id<>inverse_key or r.note<>btrim(p_reason) or not exists(select 1 from public.worker_payments where request_id=p_request_id and owner_id=o and reversal_of is null) then raise exception 'Ce paiement est déjà annulé ou modifié';end if;
 else
  if exists(select 1 from public.worker_payments where request_id=p_request_id) then raise exception 'Clé déjà utilisée';end if;
  insert into public.worker_payments(owner_id,worker_id,payment_date,kind,amount_cents,note,request_id,reversal_of)
  values(o,a.worker_id,a.payment_date,'reversal',-a.amount_cents,btrim(p_reason),inverse_key,a.id);
 end if;
 return public.record_worker_payment(a.worker_id,p_amount,p_kind,p_date,p_note,p_request_id);
end $$;
revoke all on function public.correct_worker_payment(uuid,text,bigint,text,date,text,uuid) from public,anon,authenticated;
grant execute on function public.correct_worker_payment(uuid,text,bigint,text,date,text,uuid) to authenticated;
create function public.delete_unused_buyer(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 delete from public.olives_buyers where id=p_id and owner_id=(select auth.uid());
 if not found then raise exception 'Acheteur introuvable';end if;
exception when foreign_key_violation then raise exception 'Cet acheteur possède un historique. Désactive-le plutôt que de le supprimer.';
end $$;
revoke all on function public.delete_unused_buyer(uuid) from public,anon,authenticated;
grant execute on function public.delete_unused_buyer(uuid) to authenticated;
-- One transaction, explicit list of actually paid workers; never pay automatically.
create function public.record_weekly_batch(p_date date,p_rows jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare row record; n integer; distinct_workers integer; distinct_keys integer;
begin
 if (select auth.uid()) is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 if p_date is null or p_rows is null or jsonb_typeof(p_rows)<>'array' then raise exception 'Liste de paie invalide';end if;
 n:=jsonb_array_length(p_rows);
 if n not between 1 and 100 then raise exception 'Sélectionnez entre 1 et 100 ouvriers';end if;
 select count(distinct worker_id),count(distinct request_id) into distinct_workers,distinct_keys
 from jsonb_to_recordset(p_rows) as x(worker_id uuid,amount_cents bigint,request_id uuid);
 if distinct_workers<>n or distinct_keys<>n then raise exception 'Ouvrier ou clé en double dans la paie';end if;
 for row in select * from jsonb_to_recordset(p_rows) as x(worker_id uuid,amount_cents bigint,request_id uuid) order by worker_id loop
  perform public.record_worker_payment(row.worker_id,row.amount_cents,'weekly',p_date,'Paie collective',row.request_id);
 end loop;
 return n;
end $$;
revoke all on function public.record_weekly_batch(date,jsonb) from public,anon,authenticated;
grant execute on function public.record_weekly_batch(date,jsonb) to authenticated;
commit;
