begin;

create function cppro_privado.empresa_operacional()
returns uuid language sql stable security definer set search_path = '' as $$
  select e.id
  from public.empresas e
  join public.usuarios_empresas ue on ue.empresa_id = e.id
  where ue.usuario_id = (select auth.uid())
    and e.ativa
    and e.id::text = substring(
      nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-client-info'
      from '(?:^|; )cppro-empresa=([0-9a-f-]+)$'
    );
$$;

revoke all on function cppro_privado.empresa_operacional() from public, anon, authenticated;
grant execute on function cppro_privado.empresa_operacional() to authenticated;

do $$
declare
  v_bv uuid;
  v_tabela text;
  v_tabelas constant text[] := array[
    'bancos', 'centros_custo', 'contas_despesa', 'depositos_bancarios', 'despesas',
    'extrato_transacoes', 'fornecedores', 'grupos_despesa', 'importacoes_historico',
    'lancamentos', 'movimento_caixa', 'parcelas', 'razoes', 'regras_correspondencia',
    'tarefas', 'tipos_documento', 'titulos_pagos_importados'
  ];
begin
  select id into strict v_bv from public.empresas
  where cnpj = '24905673000159' and ativa;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = any(v_tabelas)
      and policyname <> 'Acesso total publico para dev'
  ) then
    raise exception 'As políticas operacionais mudaram desde o diagnóstico. Revise-as antes do corte.';
  end if;

  insert into public.usuarios_empresas (usuario_id, empresa_id)
  select a.usuario_id, v_bv from cppro_privado.administradores_empresas a
  join public.profiles p on p.id = a.usuario_id
  on conflict (usuario_id, empresa_id) do nothing;

  foreach v_tabela in array v_tabelas loop
    execute format(
      'alter table public.%I add column empresa_id uuid references public.empresas(id)',
      v_tabela
    );
    -- O responsável pelo CP PRO confirmou que o histórico existente pertence à BV.
    execute format('update public.%I set empresa_id = $1', v_tabela) using v_bv;
    execute format(
      'alter table public.%I alter column empresa_id set not null,
       alter column empresa_id set default cppro_privado.empresa_operacional(),
       add unique (empresa_id, id), enable row level security',
      v_tabela
    );
    execute format('drop policy if exists "Acesso total publico para dev" on public.%I', v_tabela);
    execute format('revoke all on public.%I from public, anon, authenticated', v_tabela);
    execute format('grant select, insert, update, delete on public.%I to authenticated', v_tabela);
    execute format(
      'create policy operacao_por_empresa on public.%I for all to authenticated
       using (empresa_id = (select cppro_privado.empresa_operacional()))
       with check (empresa_id = (select cppro_privado.empresa_operacional()))',
      v_tabela
    );
  end loop;
end;
$$;

-- Mantém os nomes das FKs atuais para preservar os relacionamentos no PostgREST.
do $$
declare
  v_fk record;
begin
  for v_fk in
    select * from (values
      ('lancamentos','lancamentos_fornecedor_id_fkey','fornecedor_id','fornecedores'),
      ('lancamentos','lancamentos_tipo_documento_id_fkey','tipo_documento_id','tipos_documento'),
      ('lancamentos','lancamentos_parcela_id_fkey','parcela_id','parcelas'),
      ('lancamentos','lancamentos_razao_id_fkey','razao_id','razoes'),
      ('lancamentos','lancamentos_banco_id_fkey','banco_id','bancos'),
      ('grupos_despesa','grupos_centro_fkey','centro_custo_id','centros_custo'),
      ('contas_despesa','contas_grupo_fkey','grupo_id','grupos_despesa'),
      ('despesas','despesas_centro_custo_id_fkey','centro_custo_id','centros_custo'),
      ('despesas','despesas_grupo_id_fkey','grupo_id','grupos_despesa'),
      ('despesas','despesas_conta_id_fkey','conta_id','contas_despesa'),
      ('despesas','despesas_fornecedor_id_fkey','fornecedor_id','fornecedores'),
      ('extrato_transacoes','extrato_transacoes_importacao_id_fkey','importacao_id','importacoes_historico'),
      ('titulos_pagos_importados','titulos_pagos_importados_importacao_id_fkey','importacao_id','importacoes_historico')
    ) as fk(tabela, nome, coluna, destino)
  loop
    execute format(
      'alter table public.%I drop constraint %I,
       add constraint %I foreign key (empresa_id, %I) references public.%I (empresa_id, id)',
      v_fk.tabela, v_fk.nome, v_fk.nome, v_fk.coluna, v_fk.destino
    );
  end loop;
end;
$$;

create function cppro_privado.validar_empresa_titulo_conciliado()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.conciliado_com_id is not null and not exists (
    select 1 from public.titulos_pagos_importados t
    where t.id = new.conciliado_com_id and t.empresa_id = new.empresa_id
  ) then
    raise exception 'O título conciliado precisa pertencer à empresa do extrato.' using errcode = '23503';
  end if;
  return new;
end;
$$;

revoke all on function cppro_privado.validar_empresa_titulo_conciliado()
from public, anon, authenticated;

create trigger extrato_validar_empresa_titulo
before insert or update of conciliado_com_id on public.extrato_transacoes
for each row execute function cppro_privado.validar_empresa_titulo_conciliado();

alter table public.depositos_bancarios
  alter column banco drop default,
  alter column conta drop default,
  alter column cliente drop default;

create function public.cppro_multiempresa_ativa()
returns boolean language sql stable set search_path = '' as $$ select true $$;
revoke all on function public.cppro_multiempresa_ativa() from public, anon, authenticated;
grant execute on function public.cppro_multiempresa_ativa() to authenticated;

notify pgrst, 'reload schema';
commit;
