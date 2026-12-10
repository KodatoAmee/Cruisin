-- Cruisin: schema PostgreSQL (compatível com Supabase)
-- Design próprio, inspirado em funcionalidades de apps de gestão de veículos.
-- Aplicado no projeto Supabase "cruisin" em 07/12/2026 como migração garage_fuel_service_expense
-- (convive com as tabelas já existentes: profiles, routes, convoys etc.).

create extension if not exists pgcrypto;

-- ---------- Enums ----------
create type distance_unit as enum ('km', 'mi');
create type entry_kind    as enum ('fuel', 'service', 'expense', 'reading', 'trip');
create type fuel_kind     as enum ('gasoline', 'gasoline_premium', 'ethanol', 'diesel', 'electric', 'other');
create type service_item_kind as enum (
  'oil', 'oil_filter', 'air_filter', 'chain_lube', 'chain_adjust', 'chain_kit',
  'front_tire', 'rear_tire', 'front_pads', 'rear_pads', 'brake_fluid',
  'spark_plugs', 'valve_check', 'coolant', 'battery', 'general_revision', 'other'
);
create type expense_kind  as enum ('insurance', 'tax', 'licensing', 'fine', 'toll', 'parking', 'gear', 'accessory', 'other');
create type payment_kind  as enum ('cash', 'debit', 'credit', 'pix', 'other');

-- ---------- Garagem ----------
create table bikes (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,                 -- auth.users.id no Supabase
  nickname         text not null,
  make             text,
  model            text,
  year             smallint check (year between 1900 and 2100),
  engine_cc        smallint,
  tank_liters      numeric(5,2) check (tank_liters > 0),
  distance_unit    distance_unit not null default 'km',
  initial_odometer integer not null default 0 check (initial_odometer >= 0),
  front_tire_size  text,
  rear_tire_size   text,
  oil_spec         text,
  purchase_price   numeric(12,2),
  purchase_date    date,
  sold_price       numeric(12,2),
  sold_date        date,
  photo_url        text,
  notes            text,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on bikes (user_id);

create table stations (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  name       text not null,
  lat        double precision,
  lng        double precision,
  unique (user_id, name)
);

-- ---------- Linha do tempo (cabeçalho comum) ----------
create table entries (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null,
  bike_id          uuid not null references bikes(id) on delete cascade,
  kind             entry_kind not null,
  occurred_at      timestamptz not null,
  odometer         integer check (odometer >= 0),
  total_amount     numeric(12,2) not null default 0 check (total_amount >= 0),
  discount_amount  numeric(12,2) not null default 0 check (discount_amount >= 0),
  payment          payment_kind,
  notes            text,
  validation_flags jsonb not null default '[]'::jsonb,  -- ex.: [{"code":"volume_over_tank","severity":"warn"}]
  source           text not null default 'app',          -- app | import_drivvo | api
  external_ref     text,                                  -- id/linha da origem na importação
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on entries (bike_id, occurred_at desc);
create index on entries (bike_id, kind, occurred_at desc);
create index on entries (user_id);
create unique index on entries (bike_id, source, external_ref) where external_ref is not null;

-- ---------- Abastecimento ----------
create table fuel_entries (
  entry_id          uuid primary key references entries(id) on delete cascade,
  fuel              fuel_kind not null default 'gasoline',
  price_per_liter   numeric(7,3) check (price_per_liter > 0),
  liters            numeric(7,3) check (liters > 0),
  full_tank         boolean not null default true,
  missed_previous   boolean not null default false,   -- usuário confirmou que esqueceu um registro antes
  station_id        uuid references stations(id) on delete set null,
  -- EV (opcional)
  battery_start_pct smallint check (battery_start_pct between 0 and 100),
  battery_end_pct   smallint check (battery_end_pct between 0 and 100),
  charge_minutes    integer check (charge_minutes >= 0)
);
create index on fuel_entries (station_id);

-- ---------- Manutenção ----------
create table service_entries (
  entry_id   uuid primary key references entries(id) on delete cascade,
  shop_name  text,
  labor_amount numeric(12,2) default 0
);

create table service_items (
  id         uuid primary key default gen_random_uuid(),
  entry_id   uuid not null references service_entries(entry_id) on delete cascade,
  item       service_item_kind not null,
  description text,
  amount     numeric(12,2) not null default 0,
  quantity   numeric(8,2) not null default 1
);
create index on service_items (item);
create index on service_items (entry_id);

-- ---------- Despesas ----------
create table expense_entries (
  entry_id          uuid primary key references entries(id) on delete cascade,
  expense           expense_kind not null,
  installment_no    smallint,
  installment_total smallint,
  installment_group uuid,       -- agrupa as parcelas de uma mesma compra
  check (installment_no is null or installment_no between 1 and installment_total)
);

-- ---------- Anexos ----------
create table attachments (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  entry_id   uuid not null references entries(id) on delete cascade,
  storage_path text not null,
  mime_type  text,
  created_at timestamptz not null default now()
);
create index on attachments (entry_id);

-- ---------- Lembretes ----------
create table reminders (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null,
  bike_id         uuid not null references bikes(id) on delete cascade,
  title           text not null,
  service_item    service_item_kind,         -- liga lembrete ao tipo de manutenção
  expense         expense_kind,
  every_km        integer check (every_km > 0),
  every_days      integer check (every_days > 0),
  due_odometer    integer,
  due_date        date,
  notify_before_km   integer not null default 300,
  notify_before_days integer not null default 7,
  last_done_entry_id uuid references entries(id) on delete set null,
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  check (every_km is not null or every_days is not null or due_odometer is not null or due_date is not null)
);
create index on reminders (bike_id) where active;
create index on reminders (last_done_entry_id);

-- ---------- Rolês / viagens (V2) ----------
create table trips (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  bike_id     uuid not null references bikes(id) on delete cascade,
  title       text not null,
  started_at  timestamptz not null,
  ended_at    timestamptz,
  start_odometer integer,
  end_odometer   integer,
  distance_km numeric(9,2),
  notes       text
);
create index on trips (bike_id);
create table trip_points (
  trip_id     uuid not null references trips(id) on delete cascade,
  recorded_at timestamptz not null,
  lat double precision not null,
  lng double precision not null,
  speed_kmh real,
  is_stop     boolean not null default false,
  primary key (trip_id, recorded_at)
);
alter table entries add column trip_id uuid references trips(id) on delete set null;
create index on entries (trip_id);

-- ---------- Checklist (V2) ----------
create table checklist_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null,
  items jsonb not null              -- ["Pressão dos pneus", "Corrente", ...]
);
create table checklist_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  bike_id uuid not null references bikes(id) on delete cascade,
  template_id uuid references checklist_templates(id) on delete set null,
  done_at timestamptz not null default now(),
  results jsonb not null            -- [{"item":"Corrente","ok":true,"photo":"..."}]
);
create index on checklist_runs (bike_id);
create index on checklist_runs (template_id);

-- ---------- Consumo: trechos cheio-a-cheio (calculado, nunca salvo) ----------
create or replace view fuel_segments with (security_invoker = true) as
-- Cada abastecimento de tanque cheio fecha um trecho iniciado no cheio anterior.
-- Litros do trecho = tudo que entrou depois do cheio anterior até este (parciais inclusos).
with f as (
  select e.bike_id, e.id as entry_id, e.occurred_at, e.odometer, e.total_amount,
         fe.liters, fe.full_tank, fe.missed_previous
  from entries e join fuel_entries fe on fe.entry_id = e.id
  where e.kind = 'fuel'
),
fulls as (
  select f.*,
         lag(odometer)    over w as start_odo,
         lag(occurred_at) over w as start_at
  from f where full_tank
  window w as (partition by bike_id order by occurred_at)
)
select c.bike_id,
       c.entry_id                      as closing_entry_id,
       c.start_odo, c.odometer         as end_odo,
       c.odometer - c.start_odo        as distance,
       agg.liters, agg.cost,
       round((c.odometer - c.start_odo) / nullif(agg.liters, 0), 2) as km_per_liter,
       agg.has_gap                     as excluded
from fulls c
cross join lateral (
  select sum(x.liters) as liters, sum(x.total_amount) as cost, bool_or(x.missed_previous) as has_gap
  from f x
  where x.bike_id = c.bike_id and x.occurred_at > c.start_at and x.occurred_at <= c.occurred_at
) agg
where c.start_odo is not null;

-- Visão de custo por mês e categoria (alimenta o gráfico)
-- Registros com alerta de severidade "error" ficam fora dos totais até serem corrigidos.
create or replace view monthly_costs with (security_invoker = true) as
select bike_id, date_trunc('month', occurred_at) as month, kind,
       sum(total_amount - discount_amount) as amount
from entries
where not validation_flags @> '[{"severity":"error"}]'
group by 1, 2, 3;

-- Painel geral por moto (equivalente aos cards Custo / Distância / por km / por dia)
create or replace view bike_stats with (security_invoker = true) as
select b.id as bike_id,
       max(e.odometer) - min(e.odometer)                          as distance,
       sum(e.total_amount - e.discount_amount)
         filter (where not e.validation_flags @> '[{"severity":"error"}]') as total_cost,
       count(*) filter (where e.validation_flags @> '[{"severity":"error"}]') as entries_with_errors,
       (max(e.occurred_at)::date - min(e.occurred_at)::date + 1) as days,
       (select percentile_cont(0.5) within group (order by fs.km_per_liter)
          from fuel_segments fs where fs.bike_id = b.id and not fs.excluded)  as median_km_per_liter
from bikes b join entries e on e.bike_id = b.id
group by b.id;

-- ---------- RLS (Supabase) ----------
do $$
declare t text;
begin
  foreach t in array array['bikes','stations','entries','attachments','reminders','trips','checklist_templates','checklist_runs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_all on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
-- Tabelas de detalhe herdam a posse via entries
alter table fuel_entries    enable row level security;
alter table service_entries enable row level security;
alter table service_items   enable row level security;
alter table expense_entries enable row level security;
create policy owner_all on fuel_entries    for all to authenticated using (exists (select 1 from entries e where e.id = entry_id and e.user_id = (select auth.uid())));
create policy owner_all on service_entries for all to authenticated using (exists (select 1 from entries e where e.id = entry_id and e.user_id = (select auth.uid())));
create policy owner_all on expense_entries for all to authenticated using (exists (select 1 from entries e where e.id = entry_id and e.user_id = (select auth.uid())));
create policy owner_all on service_items   for all to authenticated using (exists (select 1 from service_entries s join entries e on e.id = s.entry_id where s.entry_id = service_items.entry_id and e.user_id = (select auth.uid())));
create policy owner_all on trip_points     for all to authenticated using (exists (select 1 from trips t where t.id = trip_id and t.user_id = (select auth.uid())));
alter table trip_points enable row level security;
