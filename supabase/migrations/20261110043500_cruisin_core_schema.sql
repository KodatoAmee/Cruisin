-- Cruisin' — esquema principal. Senhas e sessões ficam no Supabase Auth (auth.users); nada de senha em tabela pública.

create extension if not exists pgcrypto;

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  motorcycle text check (char_length(motorcycle) <= 80),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  units text not null default 'metric' check (units in ('metric','imperial')),
  language text not null default 'pt-BR',
  home_label text default 'Casa', home_address text,
  work_label text default 'Trabalho', work_address text,
  default_departure_time time,
  voice_alerts boolean not null default true,
  notify_best_departure boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.sos_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  phone text not null check (char_length(phone) between 6 and 30),
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.sos_contacts(user_id);

create table public.routes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  origin text not null,
  destination text not null,
  stops jsonb not null default '[]'::jsonb,
  departure_at timestamptz,
  distance_km numeric(7,1),
  duration_min integer,
  classic_slug text,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.routes(user_id, created_at desc);

create table public.route_forecasts (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.routes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  departure_at timestamptz not null,
  risk_max numeric(3,1) check (risk_max between 0 and 10),
  confidence text check (confidence in ('alta','media','exploratoria')),
  summary text,
  best_departure_at timestamptz,
  points jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index on public.route_forecasts(route_id, created_at desc);
create index on public.route_forecasts(user_id);

create table public.classic_routes (
  slug text primary key,
  name text not null,
  origin text not null,
  destination text not null,
  distance_km numeric(7,1),
  duration_min integer,
  points jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0
);

create table public.convoys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  route_id uuid references public.routes(id) on delete set null,
  invite_code text not null unique default upper(substr(encode(gen_random_bytes(6),'hex'),1,8)),
  expires_at timestamptz not null default now() + interval '48 hours',
  created_at timestamptz not null default now()
);
create index on public.convoys(owner_id);
create index on public.convoys(route_id);

create table public.convoy_members (
  convoy_id uuid not null references public.convoys(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  last_lat double precision,
  last_lng double precision,
  last_seen_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (convoy_id, user_id)
);
create index on public.convoy_members(user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  convoy_id uuid not null references public.convoys(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.messages(convoy_id, created_at);
create index on public.messages(sender_id);

create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();
create trigger preferences_updated before update on public.preferences for each row execute function public.set_updated_at();
create trigger routes_updated before update on public.routes for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name) values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)));
  insert into public.preferences(user_id) values (new.id);
  return new;
end; $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.add_convoy_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin insert into public.convoy_members(convoy_id,user_id,role) values (new.id,new.owner_id,'owner'); return new; end; $$;
create trigger on_convoy_created after insert on public.convoys for each row execute function public.add_convoy_owner();

create or replace function public.is_convoy_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.convoy_members m where m.convoy_id = cid and m.user_id = (select auth.uid()));
$$;

create or replace function public.join_convoy(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid;
begin
  if (select auth.uid()) is null then raise exception 'Faça login para entrar no comboio'; end if;
  select id into cid from public.convoys where invite_code = upper(code) and expires_at > now();
  if cid is null then raise exception 'Código inválido ou comboio expirado'; end if;
  insert into public.convoy_members(convoy_id,user_id) values (cid,(select auth.uid())) on conflict do nothing;
  return cid;
end; $$;
revoke execute on function public.join_convoy(text) from anon, public;
grant execute on function public.join_convoy(text) to authenticated;
revoke execute on function public.is_convoy_member(uuid) from anon, public;
grant execute on function public.is_convoy_member(uuid) to authenticated;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
revoke execute on function public.add_convoy_owner() from anon, authenticated, public;

alter table public.profiles enable row level security;
alter table public.preferences enable row level security;
alter table public.sos_contacts enable row level security;
alter table public.routes enable row level security;
alter table public.route_forecasts enable row level security;
alter table public.classic_routes enable row level security;
alter table public.convoys enable row level security;
alter table public.convoy_members enable row level security;
alter table public.messages enable row level security;

create policy "perfil: ler o próprio ou de colegas de comboio" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or exists (select 1 from public.convoy_members a join public.convoy_members b on a.convoy_id=b.convoy_id where a.user_id=(select auth.uid()) and b.user_id=profiles.id));
create policy "perfil: editar o próprio" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "preferências: dono" on public.preferences for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "sos: dono" on public.sos_contacts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "roteiros: dono" on public.routes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "análises: dono" on public.route_forecasts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and exists (select 1 from public.routes r where r.id = route_id and r.user_id = (select auth.uid())));

create policy "clássicas: leitura pública" on public.classic_routes for select to anon, authenticated using (true);

create policy "comboio: membros leem" on public.convoys for select to authenticated using (public.is_convoy_member(id) or owner_id = (select auth.uid()));
create policy "comboio: criar como dono" on public.convoys for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "comboio: dono edita" on public.convoys for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "comboio: dono apaga" on public.convoys for delete to authenticated using (owner_id = (select auth.uid()));

create policy "membros: colegas leem" on public.convoy_members for select to authenticated using (public.is_convoy_member(convoy_id));
create policy "membros: atualizar a própria posição" on public.convoy_members for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "membros: sair do comboio" on public.convoy_members for delete to authenticated using (user_id = (select auth.uid()) or exists (select 1 from public.convoys c where c.id = convoy_id and c.owner_id = (select auth.uid())));

create policy "mensagens: membros leem" on public.messages for select to authenticated using (public.is_convoy_member(convoy_id));
create policy "mensagens: membros enviam como si" on public.messages for insert to authenticated with check (sender_id = (select auth.uid()) and public.is_convoy_member(convoy_id));
create policy "mensagens: apagar as próprias" on public.messages for delete to authenticated using (sender_id = (select auth.uid()));

alter publication supabase_realtime add table public.messages, public.convoy_members;
