import { supabase } from './supabase';

const VERSAO_CONTRATO = '2.0.0';

export async function inicializarModulo(
  empresaId,
  signal
) {
  if (!empresaId) {
    throw new Error('Selecione uma empresa operacional.');
  }

  let request = supabase.rpc(
    'cppro_cb_inicializar_modulo'
  );

  if (signal) {
    request = request.abortSignal(signal);
  }

  const { data, error } = await request;

  if (error) {
    throw error;
  }

  if (
    !data ||
    data.status !== 'sucesso'
  ) {
    throw new Error(
      'Resposta inválida do módulo de conciliação.'
    );
  }

  if (data.versao_contrato !== VERSAO_CONTRATO) {
    throw new Error(
      'Versão incompatível do contrato de integração.'
    );
  }

  if (data.empresa?.id !== empresaId) {
    throw new Error(
      'Divergência na empresa operacional. Recarregue a página.'
    );
  }

  if (data.permissoes?.visualizar !== true) {
    throw new Error(
      'Usuário sem permissão para visualizar o módulo.'
    );
  }

  const colecoes = [
    'instituicoes',
    'contas_bancarias',
    'categorias',
    'subcategorias',
    'layouts',
    'sessoes_recentes',
  ];

  for (const chave of colecoes) {
    if (!Array.isArray(data[chave])) {
      throw new Error(
        `Contrato de dados inválido: ${chave}.`
      );
    }

    if (
      data[chave].some(
        item => item.empresa_id !== empresaId
      )
    ) {
      throw new Error(
        'Dados incompatíveis com a empresa operacional.'
      );
    }
  }

  if (
    data.config_motor &&
    data.config_motor.empresa_id !== empresaId
  ) {
    throw new Error(
      'Configuração incompatível com a empresa operacional.'
    );
  }

  return data;
}

export function mensagemErroConciliacao(error) {
  if (error?.code === '42501') {
    return 'Você não possui permissão para acessar este módulo.';
  }

  if (
    error?.code === 'PGRST202' ||
    error?.code === '42883'
  ) {
    return 'A integração do backend V2 está indisponível.';
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Não foi possível carregar a conciliação bancária.';
}


// ====================================================
// CADASTROS BANCARIOS
// ====================================================

async function executarRpcCadastro(nome, parametros) {
  const { data, error } = await supabase.rpc(
    nome,
    parametros
  );

  if (error) {
    const mensagens = {
      '42501': 'Você não possui permissão para esta operação.',
      '23505': 'Já existe um cadastro com esses dados.',
      '40001': 'Cadastro alterado por outro usuário. Atualize a página.',
      '23514': 'Os dados não atendem às regras de cadastro.',
    };

    throw new Error(
      mensagens[error.code] ||
      error.message ||
      'Não foi possível salvar o cadastro.'
    );
  }

  if (data?.status !== 'sucesso') {
    throw new Error(
      'Resposta inesperada do servidor.'
    );
  }

  return data;
}

export async function editarInstituicao(
  instituicao,
  dados
) {
  return executarRpcCadastro(
    'cppro_cb_editar_instituicao',
    {
      p_instituicao_id: instituicao.id,
      p_codigo_compe: dados.codigo_compe.trim(),
      p_nome: dados.nome.trim(),
      p_ativo: dados.ativo,
      p_atualizado_em: instituicao.atualizado_em,
    }
  );
}

export async function salvarContaBancaria(
  instituicaoId,
  dados,
  conta = null
) {
  return executarRpcCadastro(
    'cppro_cb_salvar_conta_bancaria',
    {
      p_instituicao_id: instituicaoId,
      p_dados: dados,
      p_conta_id: conta?.id ?? null,
      p_atualizado_em: conta?.atualizado_em ?? null,
    }
  );
}


// ====================================================
// CONSULTAS COMPLEMENTARES POR INSTITUICAO
// ====================================================

export async function consultarDadosInstituicao({
  empresaId,
  instituicaoId,
  tipo,
  pagina = 0,
  limite = 25,
  signal,
}) {
  if (!empresaId || !instituicaoId) {
    throw new Error('Contexto bancário inválido.');
  }

  if (
    !Number.isInteger(pagina) ||
    pagina < 0 ||
    !Number.isInteger(limite) ||
    limite < 1 ||
    limite > 100
  ) {
    throw new Error('Paginação inválida.');
  }

  let request;

  if (tipo === 'descricoes') {
    request = supabase
      .from('cb_descricoes_padrao')
      .select('*', { count: 'exact' })
      .eq('empresa_id', empresaId)
      .eq('instituicao_id', instituicaoId)
      .order('id');
  } else if (tipo === 'historico') {
    request = supabase
      .from('cb_importacoes_contas')
      .select(`
        *,
        importacao:cb_importacoes!inner(
          id,
          empresa_id,
          nome_arquivo,
          tipo_arquivo,
          status_importacao,
          periodo_inicio,
          periodo_fim,
          criado_em
        )
      `, { count: 'exact' })
      .eq('empresa_id', empresaId)
      .eq('instituicao_id', instituicaoId)
      .eq('importacao.empresa_id', empresaId)
      .order('criado_em', { ascending: false })
      .order('id');
  } else {
    throw new Error('Tipo de consulta inválido.');
  }

  const inicio = pagina * limite;

  request = request.range(
    inicio,
    inicio + limite - 1
  );

  if (signal) {
    request = request.abortSignal(signal);
  }

  const { data, count, error } = await request;

  if (error) throw error;

  if (
    (data ?? []).some(item =>
      item.empresa_id !== empresaId ||
      item.instituicao_id !== instituicaoId ||
      (
        tipo === 'historico' &&
        item.importacao?.empresa_id !== empresaId
      )
    )
  ) {
    throw new Error(
      'Divergência na empresa ou instituição operacional.'
    );
  }

  return {
    registros: data ?? [],
    total: count ?? 0,
    pagina,
    limite,
  };
}


// ====================================================
// CATEGORIAS E SUBCATEGORIAS
// ====================================================

async function salvarCadastroClassificacao({
  tabela,
  empresaId,
  dados,
  registro,
}) {
  const tabelasPermitidas = [
    'cb_categorias',
    'cb_subcategorias',
  ];

  if (
    !empresaId ||
    !tabelasPermitidas.includes(tabela)
  ) {
    throw new Error('Contexto de cadastro inválido.');
  }

  let request;

  if (registro) {
    if (
      registro.empresa_id !== empresaId ||
      !registro.atualizado_em
    ) {
      throw new Error(
        'Cadastro incompatível com a empresa operacional.'
      );
    }

    request = supabase
      .from(tabela)
      .update(dados)
      .eq('empresa_id', empresaId)
      .eq('id', registro.id)
      .eq('atualizado_em', registro.atualizado_em);

  } else {
    request = supabase
      .from(tabela)
      .insert({
        ...dados,
        empresa_id: empresaId,
      });
  }

  const { data, error } = await request
    .select()
    .maybeSingle();

  if (error) {
    const mensagens = {
      '42501': 'Operação não autorizada pelo banco de dados.',
      '23505': 'Já existe um cadastro com esse código.',
      '23514': 'Os dados não atendem às regras de cadastro.',
      '23503': 'Existe um vínculo que impede esta operação.',
    };

    throw new Error(
      mensagens[error.code] ||
      error.message ||
      'Não foi possível salvar o cadastro.'
    );
  }

  if (!data || data.empresa_id !== empresaId) {
    throw new Error(
      'Cadastro não atualizado. Verifique as permissões ou atualize a página.'
    );
  }

  return data;
}

function validarDadosCategoria(dados) {
  const codigo = String(dados.codigo ?? '').trim();
  const nome = String(dados.nome ?? '').trim();
  const ordem = Number(dados.ordem);

  if (!codigo || !nome) {
    throw new Error('Informe o código e o nome.');
  }

  if (
    !Number.isSafeInteger(ordem) ||
    ordem < 0
  ) {
    throw new Error('Informe uma ordem válida.');
  }

  return {
    codigo,
    nome,
    descricao: dados.descricao?.trim() || null,
    ordem,
    ativo: dados.ativo === true,
  };
}

export async function salvarCategoria(
  empresaId,
  dados,
  registro = null
) {
  const payload = validarDadosCategoria(dados);

  return salvarCadastroClassificacao({
    tabela: 'cb_categorias',
    empresaId,
    dados: payload,
    registro,
  });
}

export async function salvarSubcategoria(
  empresaId,
  categoria,
  dados,
  registro = null
) {
  if (
    categoria?.empresa_id !== empresaId ||
    (
      registro &&
      registro.categoria_id !== categoria.id
    )
  ) {
    throw new Error('Categoria inválida.');
  }

  const payload = validarDadosCategoria(dados);

  if (!payload.codigo.startsWith(
    `${categoria.codigo}.`
  )) {
    throw new Error(
      `O código deve começar com ${categoria.codigo}.`
    );
  }

  if (!registro) {
    // A nova subcategoria herda uma configuração
    // financeira existente, explicitamente selecionada.

    const modelo = dados.modelo;

    if (
      !modelo ||
      modelo.empresa_id !== empresaId ||
      !modelo.ativo
    ) {
      throw new Error(
        'Selecione uma configuração de tratamento válida.'
      );
    }

    Object.assign(payload, {
      categoria_id: categoria.id,
      natureza: modelo.natureza,
      tratamento: modelo.tratamento,
      permite_conciliacao_automatica: false,
      exige_justificativa: modelo.exige_justificativa,
      exige_documentacao: modelo.exige_documentacao,
    });
  }

  return salvarCadastroClassificacao({
    tabela: 'cb_subcategorias',
    empresaId,
    dados: payload,
    registro,
  });
}


// ====================================================
// DICIONARIO E REGRAS DE CLASSIFICACAO
// ====================================================

export async function consultarClassificacao({
  empresaId,
  instituicaoId,
  tipo,
  pagina = 0,
  signal,
}) {
  const tabelas = {
    descricoes: 'cb_descricoes_padrao',
    regras: 'cb_regras_classificacao',
  };

  const tabela = tabelas[tipo];

  if (
    !tabela ||
    !empresaId ||
    !instituicaoId ||
    !Number.isInteger(pagina) ||
    pagina < 0
  ) {
    throw new Error('Contexto de classificação inválido.');
  }

  const limite = 25;

  let request = supabase
    .from(tabela)
    .select('*', { count: 'exact' })
    .eq('empresa_id', empresaId)
    .eq('instituicao_id', instituicaoId)
    .order('criado_em', { ascending: false })
    .order('id')
    .range(
      pagina * limite,
      (pagina + 1) * limite - 1
    );

  if (signal) {
    request = request.abortSignal(signal);
  }

  const { data, count, error } = await request;

  if (error) throw error;

  if (
    (data ?? []).some(item =>
      item.empresa_id !== empresaId ||
      item.instituicao_id !== instituicaoId
    )
  ) {
    throw new Error('Divergência na empresa operacional.');
  }

  return {
    registros: data ?? [],
    total: count ?? 0,
    limite,
  };
}

export async function salvarDescricaoPadrao(
  empresaId,
  instituicaoId,
  dados,
  registro = null
) {
  const descricaoOriginal =
    String(dados.descricao_original ?? '').trim();

  const descricaoNormalizada =
    String(dados.descricao_normalizada ?? '').trim();

  if (
    !empresaId ||
    !instituicaoId ||
    !descricaoOriginal ||
    !descricaoNormalizada
  ) {
    throw new Error(
      'Informe o banco e as duas descrições.'
    );
  }

  if (
    !['entrada', 'saida', 'informativo']
      .includes(dados.natureza)
  ) {
    throw new Error('Natureza inválida.');
  }

  let request;

  if (registro) {
    if (
      registro.empresa_id !== empresaId ||
      registro.instituicao_id !== instituicaoId
    ) {
      throw new Error('Registro incompatível.');
    }

    request = supabase
      .from('cb_descricoes_padrao')
      .update({
        observacoes: dados.observacoes?.trim() || null,
      })
      .eq('empresa_id', empresaId)
      .eq('instituicao_id', instituicaoId)
      .eq('id', registro.id)
      .eq('atualizado_em', registro.atualizado_em);
  } else {
    request = supabase
      .from('cb_descricoes_padrao')
      .insert({
        empresa_id: empresaId,
        instituicao_id: instituicaoId,
        descricao_original: descricaoOriginal,
        descricao_normalizada: descricaoNormalizada,
        natureza: dados.natureza,
        observacoes: dados.observacoes?.trim() || null,
      });
  }

  const { data, error } = await request
    .select()
    .maybeSingle();

  if (error) {
    throw new Error(
      error.message || 'Não foi possível salvar a descrição.'
    );
  }

  if (
    !data ||
    data.empresa_id !== empresaId ||
    data.instituicao_id !== instituicaoId
  ) {
    throw new Error(
      'Registro não salvo. Atualize a consulta.'
    );
  }

  return data;
}

export async function criarRegraClassificacao(
  empresaId,
  instituicaoId,
  dados,
  subcategoria
) {
  const nome = String(dados.nome ?? '').trim();
  const padrao = String(dados.padrao ?? '').trim();
  const prioridade = Number(dados.prioridade);

  if (!nome || !padrao) {
    throw new Error('Informe o nome e o padrão da regra.');
  }

  if (
    !subcategoria ||
    !subcategoria.ativo ||
    subcategoria.empresa_id !== empresaId
  ) {
    throw new Error('Subcategoria inválida.');
  }

  if (
    !Number.isSafeInteger(prioridade) ||
    prioridade < 1 ||
    prioridade > 1000
  ) {
    throw new Error(
      'Informe uma prioridade entre 1 e 1000.'
    );
  }

  const payload = {
    empresa_id: empresaId,
    instituicao_id: instituicaoId,
    categoria_id: subcategoria.categoria_id,
    subcategoria_id: subcategoria.id,
    nome,
    padrao,
    tipo_correspondencia: dados.tipo_correspondencia,
    natureza: dados.natureza,
    prioridade,
    aplicacao_automatica: false,
  };

  const { data, error } = await supabase
    .from('cb_regras_classificacao')
    .insert(payload)
    .select()
    .single();

  if (error) {
    throw new Error(
      error.message || 'Não foi possível cadastrar a regra.'
    );
  }

  if (
    data.empresa_id !== empresaId ||
    data.instituicao_id !== instituicaoId
  ) {
    throw new Error('Resposta incompatível com a empresa.');
  }

  return data;
}

export async function preverRegraClassificacao(
  regraId,
  inicio,
  fim
) {
  if (!regraId || !inicio || !fim || inicio > fim) {
    throw new Error('Informe um período válido.');
  }

  const { data, error } = await supabase.rpc(
    'cppro_cb_prever_regra',
    {
      p_regra_id: regraId,
      p_inicio: inicio,
      p_fim: fim,
    }
  );

  if (error) {
    throw new Error(
      error.message || 'Não foi possível simular a regra.'
    );
  }

  return data;
}
