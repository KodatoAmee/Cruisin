-- Login social (Google, Facebook) e por WhatsApp: o nome do perfil vem dos metadados do provedor.
-- Google e Facebook mandam full_name/name; quem entra por WhatsApp não tem e-mail nem nome, fica "Piloto".
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, display_name) values (new.id, coalesce(
    nullif(new.raw_user_meta_data->>'display_name', ''),
    nullif(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'name', ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Piloto'));
  insert into public.preferences(user_id) values (new.id);
  return new;
end; $$;
revoke execute on function public.handle_new_user() from anon, authenticated, public;
