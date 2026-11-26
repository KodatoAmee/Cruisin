create schema if not exists private;
revoke all on schema private from anon, authenticated, public;
grant usage on schema private to authenticated;
create or replace function private.is_convoy_member(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.convoy_members m where m.convoy_id = cid and m.user_id = (select auth.uid()));
$$;
revoke execute on function private.is_convoy_member(uuid) from public, anon;
grant execute on function private.is_convoy_member(uuid) to authenticated;

drop policy "comboio: membros leem" on public.convoys;
create policy "comboio: membros leem" on public.convoys for select to authenticated using (private.is_convoy_member(id) or owner_id = (select auth.uid()));
drop policy "membros: colegas leem" on public.convoy_members;
create policy "membros: colegas leem" on public.convoy_members for select to authenticated using (private.is_convoy_member(convoy_id));
drop policy "mensagens: membros leem" on public.messages;
create policy "mensagens: membros leem" on public.messages for select to authenticated using (private.is_convoy_member(convoy_id));
drop policy "mensagens: membros enviam como si" on public.messages;
create policy "mensagens: membros enviam como si" on public.messages for insert to authenticated with check (sender_id = (select auth.uid()) and private.is_convoy_member(convoy_id));
drop function public.is_convoy_member(uuid);
comment on function public.join_convoy(text) is 'RPC intencional: usuário logado entra num comboio pelo código de convite.';
