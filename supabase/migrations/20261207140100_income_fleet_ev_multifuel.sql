-- Features 12 a 15: receitas, frota com vários motoristas, recarga elétrica e vários combustíveis.

-- ---------- 12. Receitas ----------
create table if not exists public.income_entries (
  entry_id uuid primary key references public.entries(id) on delete cascade,
  source   text not null default 'other' check (source in ('ride_app','delivery','freight','rental','other')),
  client   text check (char_length(client) <= 80)
);
alter table public.income_entries enable row level security;
alter table public.bikes add column if not exists use_mode text not null default 'personal' check (use_mode in ('personal','work'));

-- ---------- 14. Recarga elétrica ----------
alter table public.bikes
  add column if not exists powertrain  text not null default 'combustion' check (powertrain in ('combustion','electric','hybrid')),
  add column if not exists battery_kwh numeric check (battery_kwh > 0);
alter table public.fuel_entries
  add column if not exists energy_kwh    numeric check (energy_kwh > 0),
  add column if not exists price_per_kwh numeric check (price_per_kwh > 0),
  add column if not exists charge_type   text check (charge_type in ('home','ac','dc'));

-- ---------- 15. Vários combustíveis no mesmo abastecimento ----------
create table if not exists public.fuel_entry_parts (
  id              uuid primary key default gen_random_uuid(),
  entry_id        uuid not null references public.fuel_entries(entry_id) on delete cascade,
  fuel            public.fuel_kind not null,
  price_per_liter numeric check (price_per_liter > 0),
  liters          numeric check (liters > 0),
  amount          numeric not null default 0 check (amount >= 0)
);
create index if not exists fuel_entry_parts_entry_id_idx on public.fuel_entry_parts (entry_id);
alter table public.fuel_entry_parts enable row level security;

-- ---------- 13. Frota: motoristas por moto ----------
alter table public.bikes add column if not exists invite_code text unique check (invite_code ~ '^[A-Z0-9]{8}$');
create table if not exists public.bike_members (
  bike_id   uuid not null references public.bikes(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  role      text not null default 'driver' check (role in ('driver')),
  joined_at timestamptz not null default now(),
  primary key (bike_id, user_id)
);
create index if not exists bike_members_user_id_idx on public.bike_members (user_id);
alter table public.bike_members enable row level security;

create or replace function private.is_bike_owner(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.bikes b where b.id = bid and b.user_id = (select auth.uid()));
$$;
create or replace function private.can_access_bike(bid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.bikes b where b.id = bid and b.user_id = (select auth.uid()))
      or exists(select 1 from public.bike_members m where m.bike_id = bid and m.user_id = (select auth.uid()));
$$;
create or replace function private.shares_bike(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.bike_members m join public.bikes b on b.id = m.bike_id
                where (b.user_id = (select auth.uid()) and m.user_id = uid) or (m.user_id = (select auth.uid()) and b.user_id = uid));
$$;
revoke execute on function private.is_bike_owner(uuid), private.can_access_bike(uuid), private.shares_bike(uuid) from public, anon;
grant execute on function private.is_bike_owner(uuid), private.can_access_bike(uuid), private.shares_bike(uuid) to authenticated;

create or replace function public.join_bike(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare bid uuid;
begin
  if (select auth.uid()) is null then raise exception 'Faça login para entrar na moto'; end if;
  select id into bid from public.bikes where invite_code = upper(trim(code)) and archived_at is null;
  if bid is null then raise exception 'Código inválido ou moto fora da garagem'; end if;
  if exists(select 1 from public.bikes where id = bid and user_id = (select auth.uid())) then return bid; end if;
  insert into public.bike_members(bike_id, user_id) values (bid, (select auth.uid())) on conflict do nothing;
  return bid;
end; $$;
revoke execute on function public.join_bike(text) from anon, public;
grant execute on function public.join_bike(text) to authenticated;

-- Políticas: dono faz tudo; motorista lê a moto e o histórico dela e grava/edita só o que ele mesmo registrou.
drop policy if exists owner_all on public.bikes;
create policy "motos: dono" on public.bikes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "motos: motoristas leem" on public.bikes for select to authenticated using (private.can_access_bike(id));

create policy "motoristas: dono e o próprio leem" on public.bike_members for select to authenticated using (user_id = (select auth.uid()) or private.is_bike_owner(bike_id));
create policy "motoristas: sair ou dono remove" on public.bike_members for delete to authenticated using (user_id = (select auth.uid()) or private.is_bike_owner(bike_id));

drop policy if exists owner_all on public.entries;
create policy "registros: quem tem a moto lê" on public.entries for select to authenticated using (private.can_access_bike(bike_id));
create policy "registros: grava como si" on public.entries for insert to authenticated with check (user_id = (select auth.uid()) and private.can_access_bike(bike_id));
create policy "registros: autor ou dono edita" on public.entries for update to authenticated using (user_id = (select auth.uid()) or private.is_bike_owner(bike_id)) with check (private.can_access_bike(bike_id));
create policy "registros: autor ou dono apaga" on public.entries for delete to authenticated using (user_id = (select auth.uid()) or private.is_bike_owner(bike_id));

do $$
declare t text;
begin
  foreach t in array array['fuel_entries','service_entries','expense_entries','income_entries'] loop
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy "detalhe: quem tem a moto lê" on public.%I for select to authenticated using (exists (select 1 from public.entries e where e.id = entry_id and private.can_access_bike(e.bike_id)))', t);
    execute format('create policy "detalhe: autor ou dono grava" on public.%I for all to authenticated using (exists (select 1 from public.entries e where e.id = entry_id and (e.user_id = (select auth.uid()) or private.is_bike_owner(e.bike_id)))) with check (exists (select 1 from public.entries e where e.id = entry_id and (e.user_id = (select auth.uid()) or private.is_bike_owner(e.bike_id))))', t);
  end loop;
end $$;
drop policy if exists owner_all on public.service_items;
create policy "itens: quem tem a moto lê" on public.service_items for select to authenticated using (exists (select 1 from public.entries e where e.id = entry_id and private.can_access_bike(e.bike_id)));
create policy "itens: autor ou dono grava" on public.service_items for all to authenticated using (exists (select 1 from public.entries e where e.id = entry_id and (e.user_id = (select auth.uid()) or private.is_bike_owner(e.bike_id)))) with check (exists (select 1 from public.entries e where e.id = entry_id and (e.user_id = (select auth.uid()) or private.is_bike_owner(e.bike_id))));
create policy "partes: quem tem a moto lê" on public.fuel_entry_parts for select to authenticated using (exists (select 1 from public.entries e where e.id = entry_id and private.can_access_bike(e.bike_id)));
create policy "partes: autor ou dono grava" on public.fuel_entry_parts for all to authenticated using (exists (select 1 from public.entries e where e.id = entry_id and (e.user_id = (select auth.uid()) or private.is_bike_owner(e.bike_id)))) with check (exists (select 1 from public.entries e where e.id = entry_id and (e.user_id = (select auth.uid()) or private.is_bike_owner(e.bike_id))));

-- lembretes: motoristas leem e marcam como feito; só o dono cria e apaga
drop policy if exists owner_all on public.reminders;
create policy "lembretes: quem tem a moto lê" on public.reminders for select to authenticated using (private.can_access_bike(bike_id));
create policy "lembretes: quem tem a moto atualiza" on public.reminders for update to authenticated using (private.can_access_bike(bike_id)) with check (private.can_access_bike(bike_id));
create policy "lembretes: dono cria" on public.reminders for insert to authenticated with check (user_id = (select auth.uid()) and private.is_bike_owner(bike_id));
create policy "lembretes: dono apaga" on public.reminders for delete to authenticated using (private.is_bike_owner(bike_id));

-- rolês e checklists: cada motorista grava os seus; o dono da moto vê todos
do $$
declare t text;
begin
  foreach t in array array['trips','checklist_runs'] loop
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy "próprios: autor" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.can_access_bike(bike_id))', t);
    execute format('create policy "próprios: dono da moto lê" on public.%I for select to authenticated using (private.is_bike_owner(bike_id))', t);
  end loop;
end $$;
drop policy if exists owner_all on public.trip_points;
create policy "pontos: autor do rolê" on public.trip_points for all to authenticated using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = (select auth.uid()))) with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = (select auth.uid())));
create policy "pontos: dono da moto lê" on public.trip_points for select to authenticated using (exists (select 1 from public.trips t where t.id = trip_id and private.is_bike_owner(t.bike_id)));

-- nomes dos motoristas para o dono (e do dono para o motorista)
create policy "perfil: colegas de moto" on public.profiles for select to authenticated using (private.shares_bike(id));

-- ---------- views: receita fora do custo, recarga fora do km/L ----------
create or replace view public.fuel_segments with (security_invoker = true) as
with f as (
  select e.bike_id, e.id as entry_id, e.occurred_at, e.odometer, e.total_amount, fe.liters, fe.full_tank, fe.missed_previous
  from public.entries e join public.fuel_entries fe on fe.entry_id = e.id
  where e.kind = 'fuel' and fe.fuel <> 'electric'
),
fulls as (
  select f.*, lag(odometer) over w as start_odo, lag(occurred_at) over w as start_at
  from f where full_tank window w as (partition by bike_id order by occurred_at)
)
select c.bike_id, c.entry_id as closing_entry_id, c.start_odo, c.odometer as end_odo, c.odometer - c.start_odo as distance,
       agg.liters, agg.cost, round((c.odometer - c.start_odo) / nullif(agg.liters, 0), 2) as km_per_liter, agg.has_gap as excluded
from fulls c
cross join lateral (
  select sum(x.liters) as liters, sum(x.total_amount) as cost, bool_or(x.missed_previous) as has_gap
  from f x where x.bike_id = c.bike_id and x.occurred_at > c.start_at and x.occurred_at <= c.occurred_at
) agg
where c.start_odo is not null;

create or replace view public.bike_stats with (security_invoker = true) as
select b.id as bike_id,
       max(e.odometer) - min(e.odometer) as distance,
       sum(e.total_amount - e.discount_amount) filter (where e.kind <> 'income' and not e.validation_flags @> '[{"severity":"error"}]') as total_cost,
       count(*) filter (where e.validation_flags @> '[{"severity":"error"}]') as entries_with_errors,
       (max(e.occurred_at)::date - min(e.occurred_at)::date + 1) as days,
       (select percentile_cont(0.5) within group (order by fs.km_per_liter) from public.fuel_segments fs where fs.bike_id = b.id and not fs.excluded) as median_km_per_liter,
       sum(e.total_amount - e.discount_amount) filter (where e.kind = 'income' and not e.validation_flags @> '[{"severity":"error"}]') as total_income
from public.bikes b join public.entries e on e.bike_id = b.id
group by b.id;
