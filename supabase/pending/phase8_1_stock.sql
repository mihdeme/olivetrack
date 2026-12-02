-- Pending phase 8.1. Apply only after reactivation and approval.
-- No destructive changes and no automatic activation on legacy test data.
begin;
create schema if not exists olivetrack_private;
revoke all on schema olivetrack_private from public,anon,authenticated;

create table public.stock_control(
 id boolean primary key default true check(id),
 owner_id uuid not null check(owner_id='06070673-2b2b-4d95-bb32-c626404f0601'::uuid),
 enabled boolean not null default false,
 revision bigint not null default 0,
 activated_at timestamptz
);
insert into public.stock_control(owner_id) values('06070673-2b2b-4d95-bb32-c626404f0601');
create table public.daily_extra_production(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 work_day_id uuid not null unique,
 sacks integer not null check(sacks between 0 and 100000),
 note text not null default '' check(length(note)<=400),
 updated_at timestamptz not null default now(),
 foreign key(work_day_id,owner_id) references public.work_days(id,owner_id) on delete restrict
);
create table public.stock_adjustments(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 movement_date date not null,
 delta_sacks integer not null check(delta_sacks between -100000 and 100000 and delta_sacks<>0),
 reason text not null check(length(btrim(reason)) between 1 and 400),
 request_id uuid not null unique,
 created_at timestamptz not null default now()
);
create index stock_adjustments_owner_date on public.stock_adjustments(owner_id,movement_date);

alter table public.stock_control enable row level security;
alter table public.daily_extra_production enable row level security;
alter table public.stock_adjustments enable row level security;
create policy stock_control_read on public.stock_control for select to authenticated using(owner_id=(select auth.uid()) and owner_id='06070673-2b2b-4d95-bb32-c626404f0601'::uuid);
create policy extra_production_read on public.daily_extra_production for select to authenticated using(owner_id=(select auth.uid()) and owner_id='06070673-2b2b-4d95-bb32-c626404f0601'::uuid);
create policy stock_adjustment_read on public.stock_adjustments for select to authenticated using(owner_id=(select auth.uid()) and owner_id='06070673-2b2b-4d95-bb32-c626404f0601'::uuid);
revoke all on public.stock_control,public.daily_extra_production,public.stock_adjustments from public,anon,authenticated;
grant select on public.stock_control,public.daily_extra_production,public.stock_adjustments to authenticated;

-- Derived inventory: each physical sack is counted once, never copied into a second ledger.
create view public.stock_movements with (security_invoker=true) as
 select h.owner_id,d.work_date as movement_date,'group'::text as source,h.id as source_id,h.sacks::bigint as delta_sacks
 from public.group_harvests h join public.work_days d on d.id=h.work_day_id and d.owner_id=h.owner_id
 union all
 select c.owner_id,d.work_date,'individual',c.id,c.quantity::bigint
 from public.worker_day_compensations c join public.work_days d on d.id=c.work_day_id and d.owner_id=c.owner_id
 where c.mode='individual_sacks'
 union all
 select e.owner_id,d.work_date,'extra',e.id,e.sacks::bigint
 from public.daily_extra_production e join public.work_days d on d.id=e.work_day_id and d.owner_id=e.owner_id
 where e.sacks<>0
 union all
 select l.owner_id,l.entry_date,l.kind,l.id,-l.sacks::bigint
 from public.campaign_ledger l where l.kind in ('sale','sale_reversal') and l.sacks is not null
 union all
 select a.owner_id,a.movement_date,'adjustment',a.id,a.delta_sacks::bigint
 from public.stock_adjustments a;
revoke all on public.stock_movements from public,anon,authenticated;
grant select on public.stock_movements to authenticated;

create view public.stock_daily_balances with (security_invoker=true) as
 select owner_id,movement_date,net_sacks,
 sum(net_sacks) over(partition by owner_id order by movement_date rows unbounded preceding)::bigint as closing_sacks
 from (select owner_id,movement_date,sum(delta_sacks)::bigint as net_sacks
 from public.stock_movements group by owner_id,movement_date) d;
revoke all on public.stock_daily_balances from public,anon,authenticated;
grant select on public.stock_daily_balances to authenticated;

-- One shared row lock serializes stock mutations, including existing RPCs.
-- Revision update also prevents stale-snapshot writers in repeatable-read transactions.
create function olivetrack_private.stock_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.stock_control set revision=revision+1 where id;
 return null;
end $$;
revoke all on function olivetrack_private.stock_lock() from public,anon,authenticated;

create function olivetrack_private.assert_stock_valid() returns void
language plpgsql security definer set search_path='' as $$
declare v_bad date;
begin
 if exists(select 1 from public.campaign_ledger l
  where l.kind='sale' and l.sacks is null
  and not exists(select 1 from public.campaign_ledger r where r.reversal_of=l.id)) then
  raise exception 'Des livraisons sans nombre de sacs restent à régulariser.' using errcode='23514';
 end if;
 select min(movement_date) into v_bad from public.stock_daily_balances where closing_sacks<0;
 if v_bad is not null then
  raise exception 'Stock insuffisant au % : corrigez les quantités ou les dates.',v_bad using errcode='23514';
 end if;
end $$;
revoke all on function olivetrack_private.assert_stock_valid() from public,anon,authenticated;

-- Deferred validation is essential: changing individual status deletes then reinserts
-- compensation within a single RPC. Check the final transaction, not transient states.
create function olivetrack_private.stock_validate() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (select enabled from public.stock_control where id) then
  perform olivetrack_private.assert_stock_valid();
 end if;
 return null;
end $$;
revoke all on function olivetrack_private.stock_validate() from public,anon,authenticated;

do $$
declare t text;
begin
 foreach t in array array['group_harvests','worker_day_compensations','work_days','daily_extra_production','stock_adjustments','campaign_ledger'] loop
  execute format('create trigger stock_lock_before before insert or update or delete on public.%I for each statement execute function olivetrack_private.stock_lock()',t);
  execute format('create constraint trigger stock_validate_commit after insert or update or delete on public.%I deferrable initially deferred for each row execute function olivetrack_private.stock_validate()',t);
 end loop;
end $$;

-- Explicit activation after cleanup/reconciliation. Cannot silently disable after activation.
create function public.activate_stock_control() returns void
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501'; end if;
 update public.stock_control set revision=revision+1 where id;
 perform olivetrack_private.assert_stock_valid();
 update public.stock_control set enabled=true,activated_at=coalesce(activated_at,now()) where id;
end $$;
revoke all on function public.activate_stock_control() from public,anon,authenticated;
grant execute on function public.activate_stock_control() to authenticated;

-- Extra sacks are physically distinct from already counted group/individual sacks.
-- Zero explicitly means none; changing the value does not change salaries.
create function public.save_daily_extra_production(p_day_id uuid,p_sacks integer,p_note text default '') returns void
language plpgsql security definer set search_path='' as $$
declare v_owner constant uuid:='06070673-2b2b-4d95-bb32-c626404f0601'::uuid;
begin
 if (select auth.uid()) is distinct from v_owner then raise exception 'Non autorisé' using errcode='42501'; end if;
 if p_day_id is null or p_sacks is null or p_sacks not between 0 and 100000 or p_note is null or length(p_note)>400 then
  raise exception 'Production supplémentaire invalide' using errcode='22023'; end if;
 update public.stock_control set revision=revision+1 where id;
 if not exists(select 1 from public.work_days where id=p_day_id and owner_id=v_owner) then
  raise exception 'Journée introuvable' using errcode='22023'; end if;
 insert into public.daily_extra_production(owner_id,work_day_id,sacks,note) values(v_owner,p_day_id,p_sacks,p_note)
 on conflict(work_day_id) do update set sacks=excluded.sacks,note=excluded.note,updated_at=now();
end $$;
revoke all on function public.save_daily_extra_production(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.save_daily_extra_production(uuid,integer,text) to authenticated;

create function public.record_stock_adjustment(p_date date,p_delta integer,p_reason text,p_request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_owner constant uuid:='06070673-2b2b-4d95-bb32-c626404f0601'::uuid;
 v_old public.stock_adjustments%rowtype; v_id uuid;
begin
 if (select auth.uid()) is distinct from v_owner then raise exception 'Non autorisé' using errcode='42501'; end if;
 if p_date is null or p_delta is null or p_delta=0 or p_delta not between -100000 and 100000
 or p_reason is null or length(btrim(p_reason)) not between 1 and 400 or p_request_id is null then
  raise exception 'Ajustement invalide : motif obligatoire' using errcode='22023'; end if;
 update public.stock_control set revision=revision+1 where id;
 select * into v_old from public.stock_adjustments where request_id=p_request_id;
 if found then
  if v_old.owner_id<>v_owner or v_old.movement_date<>p_date or v_old.delta_sacks<>p_delta or v_old.reason<>btrim(p_reason) then
   raise exception 'Clé de requête réutilisée' using errcode='23505'; end if;
  return v_old.id;
 end if;
 insert into public.stock_adjustments(owner_id,movement_date,delta_sacks,reason,request_id)
 values(v_owner,p_date,p_delta,btrim(p_reason),p_request_id) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.record_stock_adjustment(date,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.record_stock_adjustment(date,integer,text,uuid) to authenticated;

create trigger stock_adjustments_immutable before update or delete on public.stock_adjustments
 for each row execute function public.prevent_campaign_ledger_edit();

-- Summary includes unknown legacy deliveries explicitly; UI must not show a reliable
-- stock number until activation. No need to download every row to display totals.
create view public.stock_summary with (security_invoker=true) as
 select c.owner_id,c.enabled,c.activated_at,
 coalesce(sum(m.delta_sacks) filter(where m.source in ('group','individual','extra')),0)::bigint as harvested_sacks,
 coalesce(-sum(m.delta_sacks) filter(where m.source in ('sale','sale_reversal')),0)::bigint as delivered_sacks,
 coalesce(sum(m.delta_sacks) filter(where m.source='adjustment'),0)::bigint as adjusted_sacks,
 coalesce(sum(m.delta_sacks),0)::bigint as remaining_sacks,
 (select count(*) from public.campaign_ledger l where l.owner_id=c.owner_id and l.kind='sale' and l.sacks is null
 and not exists(select 1 from public.campaign_ledger r where r.reversal_of=l.id)) as unknown_deliveries
 from public.stock_control c left join public.stock_movements m on m.owner_id=c.owner_id
 and m.movement_date <= (now() at time zone 'Africa/Casablanca')::date
 group by c.owner_id,c.enabled,c.activated_at;
revoke all on public.stock_summary from public,anon,authenticated;
grant select on public.stock_summary to authenticated;
-- Atomic reclassification: a pay-mode or group-quantity correction can be
-- accompanied by a new extra production count without intermediate negative stock.
-- Compare the existing extra count to avoid overwriting another session's edit.
create function olivetrack_private.check_extra_version(p_day_id uuid,p_expected integer) returns void
language plpgsql security invoker set search_path='' as $$
declare v_current integer;
begin
 select sacks into v_current from public.daily_extra_production where work_day_id=p_day_id;
 if v_current is distinct from p_expected then
  raise exception 'La production supplémentaire a changé. Actualisez la journée.' using errcode='40001';
 end if;
end $$;
revoke all on function olivetrack_private.check_extra_version(uuid,integer) from public,anon,authenticated;

create function public.change_worker_status_with_stock(
 p_day_id uuid,p_worker_id uuid,p_status text,p_group_id uuid,p_quantity integer,p_rate_cents integer,
 p_expected_extra integer,p_extra_sacks integer,p_extra_note text
) returns void language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501'; end if;
 -- Existing status RPC obtains the worker lock, then the stock trigger locks the singleton.
 perform public.change_worker_day_status(p_day_id,p_worker_id,p_status,p_group_id,p_quantity,p_rate_cents);
 perform olivetrack_private.check_extra_version(p_day_id,p_expected_extra);
 perform public.save_daily_extra_production(p_day_id,p_extra_sacks,p_extra_note);
end $$;
revoke all on function public.change_worker_status_with_stock(uuid,uuid,text,uuid,integer,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.change_worker_status_with_stock(uuid,uuid,text,uuid,integer,integer,integer,integer,text) to authenticated;

create function public.save_group_harvest_with_stock(
 p_group_id uuid,p_sacks integer,p_rate_cents integer,
 p_expected_extra integer,p_extra_sacks integer,p_extra_note text
) returns void language plpgsql security definer set search_path='' as $$
declare v_day uuid;
begin
 if (select auth.uid()) is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501'; end if;
 perform public.save_group_harvest(p_group_id,p_sacks,p_rate_cents);
 select work_day_id into v_day from public.harvest_groups where id=p_group_id and owner_id=(select auth.uid());
 perform olivetrack_private.check_extra_version(v_day,p_expected_extra);
 perform public.save_daily_extra_production(v_day,p_extra_sacks,p_extra_note);
end $$;
revoke all on function public.save_group_harvest_with_stock(uuid,integer,integer,integer,integer,text) from public,anon,authenticated;
grant execute on function public.save_group_harvest_with_stock(uuid,integer,integer,integer,integer,text) to authenticated;

commit;
