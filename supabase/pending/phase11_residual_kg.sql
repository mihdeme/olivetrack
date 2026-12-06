-- Pending additive migration; apply only at GO 3 after a fresh private backup.
begin;
create sequence olivetrack_private.residual_revision_seq as integer;
create table public.residual_contributions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 work_day_id uuid not null,
 group_id uuid,
 worker_id uuid,
 weight_grams integer not null check(weight_grams between 1 and 100000000),
 reference_grams integer not null check(reference_grams between 1000 and 1000000),
 rate_cents integer not null check(rate_cents between 1 and 1000000),
 amount_cents bigint generated always as (round(weight_grams::numeric*rate_cents/reference_grams)::bigint) stored,
 revision integer not null default nextval('olivetrack_private.residual_revision_seq'::regclass),
 updated_at timestamptz not null default now(),
 check(num_nonnulls(group_id,worker_id)=1),
 unique(id,owner_id),
 foreign key(work_day_id,owner_id) references public.work_days(id,owner_id) on delete restrict,
 foreign key(group_id,work_day_id,owner_id) references public.harvest_groups(id,work_day_id,owner_id) on delete restrict,
 foreign key(worker_id,owner_id) references public.workers(id,owner_id) on delete restrict
);
create unique index residual_group_unique on public.residual_contributions(group_id) where group_id is not null;
create unique index residual_individual_unique on public.residual_contributions(work_day_id,worker_id) where worker_id is not null;
create table public.residual_earnings (
 contribution_id uuid not null,
 owner_id uuid not null,
 worker_id uuid not null,
 amount_cents bigint not null check(amount_cents>=0),
 primary key(contribution_id,worker_id),
 foreign key(contribution_id,owner_id) references public.residual_contributions(id,owner_id) on delete cascade,
 foreign key(worker_id,owner_id) references public.workers(id,owner_id) on delete restrict
);
create index residual_earnings_worker on public.residual_earnings(worker_id,owner_id);
create index residual_day on public.residual_contributions(work_day_id,owner_id);
create table public.residual_requests (
 request_id uuid primary key,
 owner_id uuid not null,
 payload jsonb not null,
 result_revision integer not null,
 created_at timestamptz not null default now()
);
alter table public.residual_contributions enable row level security;
create policy residual_owner_read on public.residual_contributions for select to authenticated using(owner_id=(select auth.uid()) and owner_id='06070673-2b2b-4d95-bb32-c626404f0601'::uuid);
revoke all on public.residual_contributions from public,anon,authenticated;
grant select on public.residual_contributions to authenticated;
alter table public.residual_earnings enable row level security;
create policy residual_owner_read on public.residual_earnings for select to authenticated using(owner_id=(select auth.uid()) and owner_id='06070673-2b2b-4d95-bb32-c626404f0601'::uuid);
revoke all on public.residual_earnings from public,anon,authenticated;
grant select on public.residual_earnings to authenticated;
alter table public.residual_requests enable row level security;
create policy residual_owner_read on public.residual_requests for select to authenticated using(owner_id=(select auth.uid()) and owner_id='06070673-2b2b-4d95-bb32-c626404f0601'::uuid);
revoke all on public.residual_requests from public,anon,authenticated;
grant select on public.residual_requests to authenticated;
-- Snapshot historical beneficiaries, protect against stale edits, and keep retries idempotent.
create function public.save_residual_contribution(p_day uuid,p_group uuid,p_worker uuid,p_grams integer,p_reference integer,p_rate integer,p_expected_revision integer,p_request uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare o uuid:=(select auth.uid()); old_row public.residual_contributions%rowtype; req public.residual_requests%rowtype;
 payload jsonb; members uuid[]; n integer; total bigint; cid uuid; rev integer; att public.attendances%rowtype;
begin
 if o is distinct from '06070673-2b2b-4d95-bb32-c626404f0601'::uuid then raise exception 'Non autorisé' using errcode='42501';end if;
 if p_day is null or num_nonnulls(p_group,p_worker)<>1 or p_request is null or p_expected_revision is null or p_expected_revision<0
 or p_grams is null or p_grams not between 0 and 100000000 or p_reference is null or p_reference not between 1000 and 1000000 or p_rate is null or p_rate not between 1 and 1000000 then raise exception 'Contribution invalide' using errcode='22023';end if;
 payload:=jsonb_build_array(p_day,p_group,p_worker,p_grams,p_reference,p_rate,p_expected_revision);
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 select * into req from public.residual_requests where request_id=p_request;
 if found then
  if req.owner_id<>o or req.payload<>payload then raise exception 'Clé réutilisée' using errcode='23505';end if;
  return req.result_revision;
 end if;
 if p_group is not null then
  perform 1 from public.harvest_groups where id=p_group and work_day_id=p_day and owner_id=o for update;
  if not found then raise exception 'Groupe introuvable';end if;
 else
  perform 1 from public.workers where id=p_worker and owner_id=o for update;
  if not found then raise exception 'Ouvrier introuvable';end if;
  select * into att from public.attendances where work_day_id=p_day and worker_id=p_worker and owner_id=o for update;
  if not found or att.group_id is not null then raise exception 'Ouvrier non présent individuellement';end if;
 end if;
 select * into old_row from public.residual_contributions where work_day_id=p_day and owner_id=o and group_id is not distinct from p_group and worker_id is not distinct from p_worker for update;
 if coalesce(old_row.revision,0)<>p_expected_revision then raise exception 'Contribution modifiée : actualiser' using errcode='40001';end if;
 if old_row.id is not null then
  select array_agg(worker_id order by worker_id) into members from public.residual_earnings where contribution_id=old_row.id;
 elsif p_group is not null then
  select array_agg(e.worker_id order by e.worker_id) into members from public.worker_earnings e join public.group_harvests h on h.id=e.harvest_id where h.group_id=p_group and h.owner_id=o;
  if members is null then select array_agg(worker_id order by worker_id) into members from public.attendances where group_id=p_group and work_day_id=p_day and owner_id=o;end if;
 else members:=array[p_worker];end if;
 if p_grams>0 and p_worker is not null and exists(select 1 from public.worker_day_compensations where work_day_id=p_day and worker_id=p_worker and mode='daily') then raise exception 'Ouvrier payé à la journée';end if;
 n:=coalesce(cardinality(members),0);
 if p_grams>0 and n=0 then raise exception 'Aucun bénéficiaire';end if;
 -- Serialize with payment ceilings; deterministic worker lock order.
 perform 1 from public.workers where id=any(members) and owner_id=o order by id for update;
 if p_grams=0 then
  delete from public.residual_contributions where id=old_row.id;
  rev:=0;
 else
  if old_row.id is null then
   insert into public.residual_contributions(owner_id,work_day_id,group_id,worker_id,weight_grams,reference_grams,rate_cents)
   values(o,p_day,p_group,p_worker,p_grams,p_reference,p_rate) returning id,revision,amount_cents into cid,rev,total;
  else
   update public.residual_contributions set weight_grams=p_grams,reference_grams=p_reference,rate_cents=p_rate,revision=nextval('olivetrack_private.residual_revision_seq'::regclass),updated_at=now() where id=old_row.id returning id,revision,amount_cents into cid,rev,total;
  end if;
  delete from public.residual_earnings where contribution_id=cid;
  insert into public.residual_earnings(contribution_id,owner_id,worker_id,amount_cents)
  select cid,o,w,total/n+case when ord<=total%n then 1 else 0 end from unnest(members) with ordinality as x(w,ord);
 end if;
 insert into public.residual_requests(request_id,owner_id,payload,result_revision) values(p_request,o,payload,rev);
 return rev;
end $$;
revoke all on function public.save_residual_contribution(uuid,uuid,uuid,integer,integer,integer,integer,uuid) from public,anon,authenticated;
grant execute on function public.save_residual_contribution(uuid,uuid,uuid,integer,integer,integer,integer,uuid) to authenticated;
-- Preserve attribution until explicitly removed. This also covers groups with zero whole sacks.
create function olivetrack_private.guard_residual_attendance() returns trigger language plpgsql security definer set search_path='' as $$
declare old_group uuid; new_group uuid; gid uuid;
begin
 if tg_op<>'INSERT' then old_group:=old.group_id;end if;
 if tg_op<>'DELETE' then new_group:=new.group_id;end if;
 for gid in select distinct x.g from (values(old_group),(new_group)) x(g) where x.g is not null order by x.g loop
  perform 1 from public.harvest_groups where id=gid for update;
 end loop;
 if tg_op='UPDATE' and old.group_id is not distinct from new.group_id and old.worker_id=new.worker_id and old.work_day_id=new.work_day_id then return new;end if;
 if tg_op<>'INSERT' then
  if exists(select 1 from public.residual_contributions c where c.work_day_id=old.work_day_id and (c.group_id=old.group_id or c.worker_id=old.worker_id)) then raise exception 'Retirer les kilos résiduels avant de modifier cette présence' using errcode='23514';end if;
 end if;
 if tg_op<>'DELETE' then
  if exists(select 1 from public.residual_contributions c where c.work_day_id=new.work_day_id and (c.group_id=new.group_id or c.worker_id=new.worker_id)) then raise exception 'Retirer les kilos résiduels avant de modifier cette présence' using errcode='23514';end if;
  return new;
 end if;
 return old;
end $$;
revoke all on function olivetrack_private.guard_residual_attendance() from public,anon,authenticated;
create trigger protect_residual_attendance before insert or update or delete on public.attendances for each row execute function olivetrack_private.guard_residual_attendance();
create function olivetrack_private.guard_residual_daily() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.mode='daily' and exists(select 1 from public.residual_contributions where work_day_id=new.work_day_id and worker_id=new.worker_id) then raise exception 'Retirer les kilos résiduels avant de passer à la journée' using errcode='23514';end if;
 return new;
end $$;
revoke all on function olivetrack_private.guard_residual_daily() from public,anon,authenticated;
create trigger protect_residual_daily before insert or update on public.worker_day_compensations for each row execute function olivetrack_private.guard_residual_daily();
-- Phase 4.5: payroll ceiling must include both group and individual accrued compensation.
create or replace function public.record_worker_payment(
  p_worker_id uuid,
  p_amount_cents bigint,
  p_kind text,
  p_payment_date date,
  p_note text,
  p_request_id uuid
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_owner constant uuid := '06070673-2b2b-4d95-bb32-c626404f0601'::uuid;
  v_id uuid;
  v_earned bigint;
  v_paid bigint;
begin
  if (select auth.uid()) is distinct from v_owner then
    raise exception 'Non autorisé' using errcode='42501';
  end if;
  if p_request_id is null or p_worker_id is null or p_payment_date is null
     or p_kind not in ('advance','weekly','partial','final')
     or p_kind is null or p_amount_cents is null
     or p_amount_cents < 1 or p_amount_cents > 1000000000
     or p_note is null or char_length(p_note) > 400 then
    raise exception 'Paiement invalide' using errcode='22023';
  end if;

  -- Serialize operations for the same worker and keep idempotency stable.
  perform 1 from public.workers where id=p_worker_id and owner_id=v_owner for update;
  if not found then raise exception 'Ouvrier introuvable' using errcode='22023'; end if;

  select id into v_id from public.worker_payments where request_id=p_request_id;
  if found then
    if not exists (
      select 1 from public.worker_payments where id=v_id and owner_id=v_owner
        and worker_id=p_worker_id and amount_cents=p_amount_cents and kind=p_kind
        and payment_date=p_payment_date and note=p_note and reversal_of is null
    ) then
      raise exception 'Clé de requête réutilisée avec un autre paiement' using errcode='23505';
    end if;
    return v_id;
  end if;

  if p_kind <> 'advance' then
    select
      (select coalesce(sum(amount_cents),0) from public.worker_earnings where worker_id=p_worker_id and owner_id=v_owner)
    + (select coalesce(sum(amount_cents),0) from public.worker_day_compensations where worker_id=p_worker_id and owner_id=v_owner)
    + (select coalesce(sum(amount_cents),0) from public.residual_earnings where worker_id=p_worker_id and owner_id=v_owner)
    into v_earned;
    select coalesce(sum(amount_cents),0) into v_paid from public.worker_payments where worker_id=p_worker_id and owner_id=v_owner;
    if p_amount_cents > v_earned - v_paid then
      raise exception 'Paiement supérieur au solde disponible. Utilisez Avance pour un versement anticipé.'
        using errcode='22023';
    end if;
  end if;
  insert into public.worker_payments(owner_id,worker_id,payment_date,kind,amount_cents,note,request_id)
  values(v_owner,p_worker_id,p_payment_date,p_kind,p_amount_cents,p_note,p_request_id)
  returning id into v_id;
  return v_id;
end $$;

commit;
