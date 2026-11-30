begin;

create schema if not exists cppro_privado;
revoke all on schema cppro_privado from public, anon, authenticated;

create table cppro_privado.administradores_empresas (
  usuario_id uuid primary key references auth.users (id) on delete cascade
);

do $$
declare
  v_total integer;
begin
  insert into cppro_privado.administradores_empresas (usuario_id)
  select u.id from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = 'admin@cppro.com';

  get diagnostics v_total = row_count;
  if v_total <> 1 then
    raise exception 'Esperado um único usuário admin@cppro.com no Auth com perfil correspondente.';
  end if;
end;
$$;

create function cppro_privado.exigir_admin_empresas()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists (
    select 1 from cppro_privado.administradores_empresas a
    join public.profiles p on p.id = a.usuario_id
    where a.usuario_id = auth.uid()
  ) then
    raise exception 'Acesso restrito à administração de empresas.' using errcode = '42501';
  end if;
end;
$$;

create function public.cppro_admin_empresas(p_usuario_id uuid default null)
returns table (
  id uuid, razao_social text, nome_fantasia text, cnpj text, ativa boolean,
  matriz_id uuid, consolidar_com_matriz boolean, vinculada boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform cppro_privado.exigir_admin_empresas();
  return query
    select e.id, e.razao_social, e.nome_fantasia, e.cnpj, e.ativa,
           e.matriz_id, e.consolidar_com_matriz, ue.usuario_id is not null
    from public.empresas e
    left join public.usuarios_empresas ue
      on ue.empresa_id = e.id and ue.usuario_id = p_usuario_id
    order by e.nome_fantasia, e.id;
end;
$$;

create function public.cppro_admin_salvar_empresa(
  p_id uuid, p_razao_social text, p_nome_fantasia text, p_cnpj text,
  p_ativa boolean, p_matriz_id uuid, p_consolidar_com_matriz boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_cnpj text := upper(regexp_replace(btrim(p_cnpj), '[./[:space:]-]', '', 'g'));
  v_soma1 integer := 0;
  v_soma2 integer := 0;
  v_numero integer;
  v_dv1 integer;
  v_dv2 integer;
  v_id uuid;
begin
  perform cppro_privado.exigir_admin_empresas();
  if v_cnpj is null or v_cnpj !~ '^[0-9A-Z]{12}[0-9]{2}$'
     or v_cnpj = repeat(left(v_cnpj, 1), 14) then
    raise exception 'Informe um CNPJ válido.' using errcode = '22023';
  end if;

  for i in 1..12 loop
    v_numero := ascii(substr(v_cnpj, i, 1)) - 48;
    v_soma1 := v_soma1 + v_numero * (2 + (12 - i) % 8);
    v_soma2 := v_soma2 + v_numero * (2 + (13 - i) % 8);
  end loop;
  v_dv1 := (11 - v_soma1 % 11) % 11;
  if v_dv1 = 10 then v_dv1 := 0; end if;
  v_dv2 := (11 - (v_soma2 + 2 * v_dv1) % 11) % 11;
  if v_dv2 = 10 then v_dv2 := 0; end if;
  if right(v_cnpj, 2) <> (v_dv1::text || v_dv2::text) then
    raise exception 'Os dígitos verificadores do CNPJ não conferem.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.empresas (
      razao_social, nome_fantasia, cnpj, ativa, matriz_id, consolidar_com_matriz
    ) values (
      btrim(p_razao_social), btrim(p_nome_fantasia), v_cnpj,
      p_ativa, p_matriz_id, p_consolidar_com_matriz
    ) returning id into v_id;
  else
    update public.empresas set
      razao_social = btrim(p_razao_social), nome_fantasia = btrim(p_nome_fantasia),
      cnpj = v_cnpj, ativa = p_ativa, matriz_id = p_matriz_id,
      consolidar_com_matriz = p_consolidar_com_matriz
    where id = p_id returning id into v_id;

    if not found then raise exception 'Empresa não encontrada.'; end if;
  end if;

  return v_id;
end;
$$;

create function public.cppro_admin_salvar_empresas_usuario(
  p_usuario_id uuid, p_empresas uuid[]
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform cppro_privado.exigir_admin_empresas();

  perform 1 from public.profiles where id = p_usuario_id for update;
  if not found then raise exception 'Usuário não encontrado.'; end if;
  if p_empresas is null or array_position(p_empresas, null) is not null then
    raise exception 'Informe a lista de empresas.' using errcode = '22023';
  end if;

  perform 1 from public.empresas
  where id = any(p_empresas) order by id for share;

  if exists (
    select 1 from unnest(p_empresas) as selecionadas(id)
    where not exists (select 1 from public.empresas e where e.id = selecionadas.id and e.ativa)
      and not exists (
        select 1 from public.usuarios_empresas ue
        where ue.usuario_id = p_usuario_id and ue.empresa_id = selecionadas.id
      )
  ) then
    raise exception 'Selecione apenas empresas ativas para novos vínculos.' using errcode = '22023';
  end if;

  delete from public.usuarios_empresas
  where usuario_id = p_usuario_id and empresa_id <> all(p_empresas);

  insert into public.usuarios_empresas (usuario_id, empresa_id)
  select p_usuario_id, id from unnest(p_empresas) as selecionadas(id)
  on conflict (usuario_id, empresa_id) do nothing;
end;
$$;

revoke all on function public.cppro_admin_empresas(uuid),
  public.cppro_admin_salvar_empresa(uuid, text, text, text, boolean, uuid, boolean),
  public.cppro_admin_salvar_empresas_usuario(uuid, uuid[])
  from public, anon, authenticated;

grant execute on function public.cppro_admin_empresas(uuid),
  public.cppro_admin_salvar_empresa(uuid, text, text, text, boolean, uuid, boolean),
  public.cppro_admin_salvar_empresas_usuario(uuid, uuid[])
  to authenticated;

commit;
