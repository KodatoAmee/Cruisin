-- Papel de administrador separado do perfil, para que ninguém se promova editando o próprio perfil.
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy "admins: cada um vê só o próprio registro" on public.admins for select to authenticated using (user_id = (select auth.uid()));
-- sem políticas de insert/update/delete: só o painel ou SQL do dono do projeto promove alguém

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.admins a where a.user_id = (select auth.uid()));
$$;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;
