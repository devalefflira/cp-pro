begin;

create function cppro_privado.chave_importacao(p_texto text)
returns text language sql immutable strict set search_path = '' as $$
  select pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(p_texto, '[[:space:]]+', ' ', 'g')));
$$;

create function cppro_privado.documento_importacao(p_texto text)
returns text language sql immutable strict set search_path = '' as $$
  select nullif(pg_catalog.upper(pg_catalog.regexp_replace(p_texto, '[[:space:]./-]', '', 'g')), '');
$$;

create function cppro_privado.ids_importacao(
  p_empresa uuid, p_tabela regclass, p_coluna text, p_nome text, p_documento text default null
)
returns bigint[] language plpgsql stable set search_path = '' as $$
declare
  v_ids bigint[];
begin
  execute format(
    'select coalesce(array_agg(id), array[]::bigint[]) from (
       select id from %s where empresa_id = $1 and %s order by id limit 2
     ) encontrados',
    p_tabela,
    case when p_documento is null then format('cppro_privado.chave_importacao(%I) = cppro_privado.chave_importacao($2)', p_coluna)
         else 'cppro_privado.documento_importacao(cpf_cnpj) = $3' end
  ) into v_ids using p_empresa, p_nome, p_documento;
  return v_ids;
end;
$$;

create function public.cppro_importar_contas_pagar(p_tipo text, p_linhas jsonb, p_confirmar boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid := cppro_privado.empresa_operacional();
  v_tabela regclass;
  v_coluna text;
  v_modulo text;
  v_linha jsonb;
  v_numero int;
  v_texto text;
  v_documento text;
  v_ids bigint[];
  v_refs bigint[];
  v_referencia record;
  v_vencimento date;
  v_pagamento date;
  v_valor numeric;
  v_pago numeric;
  v_status text;
  v_num_doc text;
  v_nf text;
  v_chave text;
  v_chaves jsonb := '{}';
  v_resultado jsonb := '[]';
  v_pendentes jsonb := '[]';
  v_registro jsonb;
  v_gravadas int := 0;
  v_erros int := 0;
  v_duplicadas int := 0;
  v_existe boolean;
begin
  select t.tabela::regclass, t.coluna, t.modulo into v_tabela, v_coluna, v_modulo
  from (values
    ('fornecedores','public.fornecedores','nome','grupos'),
    ('tipos_documento','public.tipos_documento','descricao','grupos'),
    ('razoes','public.razoes','nome','grupos'),
    ('bancos','public.bancos','nome','grupos'),
    ('parcelas','public.parcelas','descricao','grupos'),
    ('lancamentos','public.lancamentos',null,'cp_incluir')
  ) as t(tipo,tabela,coluna,modulo) where t.tipo = p_tipo;

  if v_tabela is null then
    raise exception 'Tipo de importação inválido.' using errcode = '22023';
  end if;

  if v_empresa is null or not exists (
    select 1 from public.profiles p where p.id = auth.uid() and (
      p.role = 'admin' or cppro_privado.eh_admin_principal() or exists (
        select 1 from public.permissoes_usuario u where u.user_id = p.id and u.modulo = v_modulo
          and u.pode_visualizar and u.pode_inserir_editar
      )
    )
  ) then
    raise exception 'Sem acesso para importar este tipo na empresa ativa.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_linhas) is distinct from 'array' then
    raise exception 'Envie uma lista de registros.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) not between 1 and 1000 then
    raise exception 'Envie de 1 a 1.000 linhas por lote.' using errcode = '22023';
  end if;

  if p_confirmar then
    perform pg_advisory_xact_lock(hashtextextended('cppro:importacao:' || v_empresa::text, 0));
  end if;

  for v_linha, v_numero in
    select d.linha, d.ordem::int
    from jsonb_array_elements(p_linhas) with ordinality as d(linha, ordem)
  loop
    if v_linha->>'linha' ~ '^[0-9]{1,7}$' then v_numero := (v_linha->>'linha')::int; end if;
    begin
      if p_tipo = 'lancamentos' then
        v_vencimento := nullif(v_linha->>'data_vencimento', '')::date;
        v_pagamento := nullif(v_linha->>'data_pagamento', '')::date;
        v_valor := nullif(v_linha->>'valor', '')::numeric;
        v_pago := nullif(v_linha->>'valor_pago', '')::numeric;
        v_status := case cppro_privado.chave_importacao(v_linha->>'status')
          when 'pendente' then 'Pendente' when 'pago' then 'Pago' end;
        v_num_doc := nullif(btrim(v_linha->>'numero_documento'), '');
        v_nf := nullif(btrim(v_linha->>'nota_fiscal'), '');

        if v_vencimento is null or not isfinite(v_vencimento) or v_num_doc is null or v_nf is null
            or v_valor is null or v_valor <= 0 or v_valor >= 100000000000000 or round(v_valor, 2) <> v_valor
            or v_status is null then
          raise exception 'Preencha vencimento, número do documento, nota fiscal, valor positivo com até dois decimais e status Pendente ou Pago.' using errcode = '22023';
        end if;
        if v_status = 'Pago' and (
            v_pagamento is null or not isfinite(v_pagamento) or v_pago is null or v_pago < 0
            or v_pago >= 100000000000000 or round(v_pago, 2) <> v_pago
        ) then
          raise exception 'Para Pago, informe data de pagamento e valor pago válido.' using errcode = '22023';
        end if;
        if v_status = 'Pendente' and (v_pagamento is not null or v_pago is not null) then
          raise exception 'Deixe os dados de pagamento vazios para Pendente.' using errcode = '22023';
        end if;

        v_refs := array[]::bigint[];
        for v_referencia in
          select * from (values
            ('fornecedor','public.fornecedores','nome'), ('tipo_documento','public.tipos_documento','descricao'),
            ('razao','public.razoes','nome'), ('banco','public.bancos','nome'), ('parcela','public.parcelas','descricao')
          ) as ref(campo,tabela,coluna)
        loop
          v_texto := nullif(cppro_privado.chave_importacao(v_linha->>v_referencia.campo), '');
          v_documento := case when v_referencia.campo = 'fornecedor'
            then cppro_privado.documento_importacao(v_linha->>'cpf_cnpj') end;
          if v_texto is null and v_documento is null then
            raise exception 'Preencha %.', v_referencia.campo using errcode = '22023';
          end if;
          v_ids := cppro_privado.ids_importacao(v_empresa, v_referencia.tabela::regclass, v_referencia.coluna, v_texto, v_documento);
          if cardinality(v_ids) <> 1 then
            raise exception '% % na empresa ativa.', v_referencia.campo,
              case when cardinality(v_ids) = 0 then 'não localizado' else 'com mais de um cadastro correspondente' end using errcode = '22023';
          end if;
          v_refs := array_append(v_refs, v_ids[1]);
        end loop;

        v_chave := jsonb_build_array(to_jsonb(v_refs[1:2]), v_refs[5],
          cppro_privado.chave_importacao(v_num_doc), cppro_privado.chave_importacao(v_nf), v_vencimento, trim_scale(v_valor))::text;
        select exists (
          select 1 from public.lancamentos l where l.empresa_id = v_empresa
            and l.fornecedor_id = v_refs[1] and l.tipo_documento_id = v_refs[2] and l.parcela_id = v_refs[5]
            and cppro_privado.chave_importacao(l.numero_documento) = cppro_privado.chave_importacao(v_num_doc)
            and cppro_privado.chave_importacao(l.nota_fiscal) = cppro_privado.chave_importacao(v_nf)
            and l.data_vencimento = v_vencimento and l.valor = v_valor
        ) into v_existe;
        v_registro := jsonb_build_object(
          'data_vencimento', v_vencimento, 'numero_documento', v_num_doc, 'nota_fiscal', v_nf,
          'valor', v_valor, 'status', v_status, 'observacao', nullif(btrim(v_linha->>'observacao'), ''),
          'fornecedor_id', v_refs[1], 'tipo_documento_id', v_refs[2], 'razao_id', v_refs[3],
          'banco_id', v_refs[4], 'parcela_id', v_refs[5], 'data_pagamento', v_pagamento, 'valor_pago', v_pago
        );
      else
        v_texto := nullif(btrim(v_linha->>v_coluna), '');
        v_documento := case when p_tipo = 'fornecedores' then cppro_privado.documento_importacao(v_linha->>'cpf_cnpj') end;
        if v_texto is null or cppro_privado.chave_importacao(v_texto) = '' then
          raise exception 'Preencha %.', v_coluna using errcode = '22023';
        end if;
        if v_documento is not null and v_documento !~ '^([0-9]{11}|[A-Z0-9]{12}[0-9]{2})$' then
          raise exception 'Informe CPF com 11 dígitos ou CNPJ com 14 posições.' using errcode = '22023';
        end if;
        v_chave := case when v_documento is not null then 'doc:' || v_documento
                       else 'nome:' || cppro_privado.chave_importacao(v_texto) end;
        v_existe := cardinality(cppro_privado.ids_importacao(v_empresa, v_tabela, v_coluna, v_texto, v_documento)) > 0;
        v_registro := jsonb_build_object('texto', v_texto, 'cpf_cnpj', v_documento);
      end if;

      if v_existe or v_chaves ? v_chave then
        v_duplicadas := v_duplicadas + 1;
        v_resultado := v_resultado || jsonb_build_object('linha', v_numero, 'status', 'duplicada',
          'mensagem', case when v_existe then 'Já existe na empresa.' else 'Repetida no arquivo.' end);
      else
        v_chaves := v_chaves || jsonb_build_object(v_chave, true);
        v_pendentes := v_pendentes || v_registro;
        v_resultado := v_resultado || jsonb_build_object('linha', v_numero, 'status', 'pronta');
      end if;
    exception
      when invalid_parameter_value or invalid_text_representation or invalid_datetime_format
        or datetime_field_overflow or numeric_value_out_of_range then
        v_erros := v_erros + 1;
        v_resultado := v_resultado || jsonb_build_object('linha', v_numero, 'status', 'erro', 'mensagem', sqlerrm);
    end;
  end loop;

  if p_confirmar and v_erros = 0 then
    if p_tipo = 'lancamentos' then
      insert into public.lancamentos (
        empresa_id, data_vencimento, numero_documento, nota_fiscal, valor, status, observacao,
        fornecedor_id, tipo_documento_id, razao_id, banco_id, parcela_id, data_pagamento, valor_pago,
        juros, desconto, dias_atraso
      )
      select v_empresa, r.data_vencimento, r.numero_documento, r.nota_fiscal, r.valor, r.status, r.observacao,
        r.fornecedor_id, r.tipo_documento_id, r.razao_id, r.banco_id, r.parcela_id, r.data_pagamento, r.valor_pago,
        greatest(r.valor_pago - r.valor, 0), greatest(r.valor - r.valor_pago, 0),
        coalesce(r.data_pagamento - r.data_vencimento, 0)
      from jsonb_populate_recordset(null::public.lancamentos, v_pendentes) r;
    elsif p_tipo = 'fornecedores' then
      insert into public.fornecedores (empresa_id, nome, cpf_cnpj)
      select v_empresa, r->>'texto', r->>'cpf_cnpj' from jsonb_array_elements(v_pendentes) r;
    else
      execute format('insert into %s (empresa_id, %I)
        select $1, r->>''texto'' from jsonb_array_elements($2) r', v_tabela, v_coluna)
      using v_empresa, v_pendentes;
    end if;
    get diagnostics v_gravadas = row_count;
  end if;

  return jsonb_build_object('linhas', v_resultado, 'erros', v_erros, 'duplicadas', v_duplicadas,
    'prontas', jsonb_array_length(v_pendentes), 'gravadas', v_gravadas);
end;
$$;

revoke all on function cppro_privado.chave_importacao(text), cppro_privado.documento_importacao(text),
  cppro_privado.ids_importacao(uuid, regclass, text, text, text) from public, anon, authenticated;
revoke all on function public.cppro_importar_contas_pagar(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.cppro_importar_contas_pagar(text, jsonb, boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
