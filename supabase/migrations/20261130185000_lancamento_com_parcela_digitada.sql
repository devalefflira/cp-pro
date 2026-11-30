begin;

create function public.cppro_empresa_para_inclusao()
returns uuid language sql stable security invoker set search_path = ''
return cppro_privado.empresa_operacional();

revoke all on function public.cppro_empresa_para_inclusao() from public, anon, authenticated;
grant execute on function public.cppro_empresa_para_inclusao() to authenticated;

create function public.cppro_incluir_lancamento_com_parcela(p_lancamento jsonb, p_parcela text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lancamento public.lancamentos;
  v_parcela text := regexp_replace(
    regexp_replace(p_parcela, '^[[:space:]]+|[[:space:]]+$', '', 'g'),
    '[[:space:]]*/[[:space:]]*', '/', 'g'
  );
  v_parcela_id bigint;
begin
  if nullif(v_parcela, '') is null then
    raise exception 'Informe a parcela.' using errcode = '22023';
  end if;

  v_lancamento := jsonb_populate_record(null::public.lancamentos, p_lancamento - 'empresa_id');
  v_lancamento.empresa_id := public.cppro_empresa_para_inclusao();

  if v_lancamento.empresa_id is null then
    raise exception 'Selecione uma empresa autorizada.' using errcode = '42501';
  end if;

  -- Usa a mesma trava das importações para serializar cadastros em lote e na inclusão.
  perform pg_advisory_xact_lock(hashtextextended('cppro:importacao:' || v_lancamento.empresa_id::text, 0));

  select p.id into v_parcela_id
  from public.parcelas p
  where p.empresa_id = v_lancamento.empresa_id
    and lower(regexp_replace(
      regexp_replace(p.descricao, '^[[:space:]]+|[[:space:]]+$', '', 'g'),
      '[[:space:]]*/[[:space:]]*', '/', 'g'
    )) = lower(v_parcela)
  order by (p.descricao = v_parcela) desc, p.id
  limit 1;

  if v_parcela_id is null then
    insert into public.parcelas (empresa_id, descricao)
    values (v_lancamento.empresa_id, v_parcela)
    returning id into v_parcela_id;
  end if;

  insert into public.lancamentos (
    empresa_id, data_vencimento, fornecedor_id, tipo_documento_id, numero_documento,
    nota_fiscal, parcela_id, razao_id, banco_id, status, valor, observacao
  ) values (
    v_lancamento.empresa_id, v_lancamento.data_vencimento, v_lancamento.fornecedor_id,
    v_lancamento.tipo_documento_id, v_lancamento.numero_documento, v_lancamento.nota_fiscal,
    v_parcela_id, v_lancamento.razao_id, v_lancamento.banco_id, v_lancamento.status,
    v_lancamento.valor, v_lancamento.observacao
  );
end;
$$;

revoke all on function public.cppro_incluir_lancamento_com_parcela(jsonb, text)
from public, anon, authenticated;
grant execute on function public.cppro_incluir_lancamento_com_parcela(jsonb, text) to authenticated;

notify pgrst, 'reload schema';
commit;
