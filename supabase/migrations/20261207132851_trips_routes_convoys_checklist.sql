-- Rolês com GPS ligados a roteiros e comboios, e checklist ligado ao rolê.
-- Só acrescenta colunas e índices; nada existente muda de comportamento.
alter table public.trips
  add column if not exists route_id      uuid references public.routes(id)  on delete set null,
  add column if not exists convoy_id     uuid references public.convoys(id) on delete set null,
  add column if not exists duration_s    integer check (duration_s >= 0),
  add column if not exists moving_s      integer check (moving_s >= 0),
  add column if not exists max_speed_kmh real,
  add column if not exists stops         smallint check (stops >= 0);
create index if not exists trips_route_id_idx  on public.trips (route_id);
create index if not exists trips_convoy_id_idx on public.trips (convoy_id);

alter table public.checklist_runs
  add column if not exists trip_id uuid references public.trips(id) on delete set null;
create index if not exists checklist_runs_trip_id_idx on public.checklist_runs (trip_id);
create index if not exists checklist_templates_user_id_idx on public.checklist_templates (user_id);
