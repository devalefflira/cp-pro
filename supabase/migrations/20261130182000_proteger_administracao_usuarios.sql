begin;

create function cppro_privado.eh_admin_principal()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from cppro_privado.administradores_empresas a
    where a.usuario_id = auth.uid()
  );
$$;

revoke all on function cppro_privado.eh_admin_principal()
from public, anon, authenticated;
grant execute on function cppro_privado.eh_admin_principal() to authenticated;

alter table public.profiles enable row level security;
alter table public.permissoes_usuario enable row level security;

revoke all privileges on table public.profiles, public.permissoes_usuario
from public, anon, authenticated;
grant select, delete on table public.profiles to authenticated;
grant update (nome) on table public.profiles to authenticated;
grant select, insert, delete on table public.permissoes_usuario to authenticated;

create policy profiles_leitura_propria_ou_admin
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select cppro_privado.eh_admin_principal()));

create policy profiles_admin_alterar_nome
  on public.profiles for update to authenticated
  using ((select cppro_privado.eh_admin_principal()))
  with check ((select cppro_privado.eh_admin_principal()));

create policy profiles_admin_excluir_outros
  on public.profiles for delete to authenticated
  using ((select cppro_privado.eh_admin_principal()) and id <> (select auth.uid()));

create policy permissoes_leitura_propria_ou_admin
  on public.permissoes_usuario for select to authenticated
  using (user_id = (select auth.uid()) or (select cppro_privado.eh_admin_principal()));

create policy permissoes_admin_inserir
  on public.permissoes_usuario for insert to authenticated
  with check ((select cppro_privado.eh_admin_principal()));

create policy permissoes_admin_excluir
  on public.permissoes_usuario for delete to authenticated
  using ((select cppro_privado.eh_admin_principal()));

alter function public.admin_criar_usuario(text, text, text) set schema cppro_privado;
alter function public.invalidar_sessoes_usuarios() set schema cppro_privado;

revoke all on function cppro_privado.admin_criar_usuario(text, text, text),
  cppro_privado.invalidar_sessoes_usuarios()
from public, anon, authenticated, service_role;

do $$
declare
  v_schema text;
begin
  select n.nspname into strict v_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  execute format(
    'alter function cppro_privado.admin_criar_usuario(text, text, text) set search_path = pg_catalog, %I, pg_temp',
    v_schema
  );
end;
$$;

alter function cppro_privado.invalidar_sessoes_usuarios() set search_path = '';

create function public.admin_criar_usuario(p_email text, p_senha text, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform cppro_privado.exigir_admin_empresas();
  return cppro_privado.admin_criar_usuario(p_email, p_senha, p_role);
end;
$$;

create function public.invalidar_sessoes_usuarios()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform cppro_privado.exigir_admin_empresas();
  perform cppro_privado.invalidar_sessoes_usuarios();
end;
$$;

revoke all on function public.admin_criar_usuario(text, text, text),
  public.invalidar_sessoes_usuarios()
from public, anon, authenticated;

grant execute on function public.admin_criar_usuario(text, text, text),
  public.invalidar_sessoes_usuarios()
to authenticated;

commit;
