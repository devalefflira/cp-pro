import { supabase } from './supabase';

import {
  normalizarCodigoBanco,
} from '../pages/ConciliacaoV2/parsers/ofxParser.js';

const LAYOUTS_OFX = {
  '237': 'ofx_bradesco',
  '033': 'ofx_santander',
  '756': 'ofx_sicoob',
  '634': 'ofx_tribanco',
};

function obterLayout(dados, codigo, instituicaoId) {
  const layouts = dados.layouts
    .filter(item =>
      item.empresa_id === dados.empresa.id &&
      item.codigo === codigo &&
      (
        instituicaoId
          ? item.instituicao_id === instituicaoId
          : item.instituicao_id == null
      )
    )
    .sort((a, b) => b.versao - a.versao);

  if (!layouts.length) {
    throw new Error(
      `Layout de importação não encontrado: ${codigo}.`
    );
  }

  return layouts[0];
}

function validarPermissao(dados) {
  if (
    !dados.empresa?.id ||
    dados.permissoes?.editar !== true
  ) {
    throw new Error(
      'Operação não autorizada.'
    );
  }
}

function validarPeriodo(inicio, fim) {
  if (!inicio || !fim || inicio > fim) {
    throw new Error('Período inválido.');
  }
}

async function persistir(
  empresaId,
  metadados,
  registros
) {
  if (!Array.isArray(registros) || !registros.length) {
    throw new Error('Nenhum registro para importar.');
  }

  if (registros.length > 30000) {
    throw new Error(
      'A importação excede o limite de 30 mil registros.'
    );
  }

  const { data, error } = await supabase.rpc(
    'cppro_cb_importar_arquivo',
    {
      p_metadados: {
        ...metadados,
        empresa_id: empresaId,
      },
      p_registros: registros,
    }
  );

  if (error) {
    if (error.code === '23505') {
      throw new Error(
        'Arquivo já importado ou conflito de unicidade. Consulte o histórico antes de tentar novamente.'
      );
    }

    if (error.code === '42501') {
      throw new Error(
        'Operação não autorizada para esta empresa.'
      );
    }

    throw new Error(
      error.message ||
      'Falha na importação. Consulte o histórico antes de tentar novamente.'
    );
  }

  if (
    data?.status !== 'sucesso' ||
    data.empresa_id !== empresaId ||
    !data.importacao_id
  ) {
    throw new Error(
      'Resposta inesperada. Consulte o histórico de importações.'
    );
  }

  return data;
}

export async function importarOfx({
  dados,
  arquivo,
  extrato,
  banco,
  conta,
  inicio,
  fim,
  bloqueios,
  autorizacao,
  divergenciasAutorizaveis = [],
}) {
  validarPermissao(dados);
  validarPeriodo(inicio, fim);

  if (
    !arquivo ||
    !extrato ||
    !banco?.ativo ||
    !conta?.ativo
  ) {
    throw new Error(
      'Arquivo ou cadastro bancário inválido.'
    );
  }

  if (
    banco.empresa_id !== dados.empresa.id ||
    conta.empresa_id !== dados.empresa.id ||
    conta.instituicao_id !== banco.id
  ) {
    throw new Error('Contexto bancário divergente.');
  }

  if (
    arquivo.extratos.length !== 1 ||
    bloqueios.length ||
    extrato.rejeitados.length ||
    extrato.moeda !== 'BRL' ||
    conta.moeda !== 'BRL'
  ) {
    throw new Error(
      'Resolva as inconsistências antes de importar.'
    );
  }

  if (
    divergenciasAutorizaveis.length > 0 &&
    autorizacao?.divergencia_autorizada !== true
  ) {
    throw new Error(
      'Autorize expressamente a divergência bancária.'
    );
  }

  const codigoCadastro =
    normalizarCodigoBanco(banco.codigo_compe);

  const codigoArquivo =
    normalizarCodigoBanco(
      extrato.codigo_banco_original
    );

  if (codigoArquivo !== codigoCadastro) {
    const outraInstituicao = dados.instituicoes.find(
      item =>
        item.id !== banco.id &&
        codigoArquivo &&
        normalizarCodigoBanco(item.codigo_compe) ===
          codigoArquivo
    );

    if (outraInstituicao) {
      throw new Error(
        `O OFX pertence a outra instituição: ${outraInstituicao.nome}.`
      );
    }

    if (autorizacao?.divergencia_autorizada !== true) {
      throw new Error(
        'Autorize a divergência do código bancário.'
      );
    }
  }

  const layout = obterLayout(
    dados,
    LAYOUTS_OFX[codigoCadastro],
    banco.id
  );

  // Enviar exclusivamente os registros do periodo.
  // Preservar SHA-256 e posicoes originais do arquivo.

  const registros = extrato.registros
    .filter(item =>
      item.data_transacao >= inicio &&
      item.data_transacao <= fim
    )
    .map(item => ({
      ...item,
      instituicao_id: banco.id,
      conta_bancaria_id: conta.id,
      numero_linha: item.indice_registro,
      nome_aba: '',
    }));

  if (!registros.length) {
    throw new Error(
      'Nenhuma movimentação no período selecionado.'
    );
  }

  return persistir(
    dados.empresa.id,
    {
      tipo_arquivo: 'ofx',
      formato: 'ofx',

      layout_id: layout.id,

      nome_arquivo: arquivo.nome_arquivo,
      tamanho_bytes: arquivo.tamanho_bytes,
      hash_sha256: arquivo.hash_sha256,

      periodo_inicio: inicio,
      periodo_fim: fim,

      periodo_declarado: extrato.periodo_declarado,
      periodo_detectado: extrato.periodo_detectado,

      importacao_fracionada: true,

      quantidade_registros_arquivo:
        extrato.quantidade_total,

      quantidade_registros_enviados:
        registros.length,

      quantidade_fora_periodo_arquivo:
        extrato.registros.length - registros.length,

      codigo_banco_original:
        extrato.codigo_banco_original,

      agencia_original:
        extrato.agencia_original,

      conta_original:
        extrato.conta_original,

      saldo_final_informado:
        extrato.saldo_final_informado,

      autorizacao_divergencia_bancaria: {
        autorizada:
          autorizacao?.divergencia_autorizada === true,

        divergencias:
          divergenciasAutorizaveis,

        codigo_banco_original:
          extrato.codigo_banco_original,

        codigo_banco_normalizado:
          codigoArquivo,

        codigo_banco_cadastrado:
          codigoCadastro,

        conta_destino_id:
          conta.id,

        identificador_original:
          extrato.conta_original,

        identificador_cadastrado:
          conta.numero_conta,
      },

      encoding: arquivo.encoding,
      moeda: extrato.moeda,
    },
    registros
  );
}

export async function importarXlsx({
  dados,
  arquivo,
  aba,
  mapa,
  processamento,
  inicio,
  fim,
}) {
  validarPermissao(dados);
  validarPeriodo(inicio, fim);

  if (
    !arquivo ||
    !aba ||
    !processamento ||
    processamento.rejeitados.length
  ) {
    throw new Error(
      'Resolva os registros rejeitados antes de importar.'
    );
  }

  if (
    ![
      'titulos_simplificado_xlsx',
      'titulos_erp_r18_xlsx',
    ].includes(aba.layout)
  ) {
    throw new Error(
      'Layout não homologado para gravação.'
    );
  }

  const layout = obterLayout(
    dados,
    aba.layout,
    null
  );

  const registrosPeriodo =
    processamento.registros.filter(item =>
      item.data_pagamento >= inicio &&
      item.data_pagamento <= fim
    );

  if (!registrosPeriodo.length) {
    throw new Error(
      'Nenhum título pago no período selecionado.'
    );
  }

  for (const item of registrosPeriodo) {
    const banco = dados.instituicoes.find(
      b =>
        b.id === item.instituicao_id &&
        b.empresa_id === dados.empresa.id &&
        b.ativo
    );

    if (!banco) {
      throw new Error(
        `Identifique o banco da linha ${item.numero_linha}.`
      );
    }

    if (item.conta_bancaria_id) {
      const conta = dados.contas_bancarias.find(
        c =>
          c.id === item.conta_bancaria_id &&
          c.instituicao_id === banco.id &&
          c.empresa_id === dados.empresa.id &&
          c.ativo &&
          c.moeda === 'BRL'
      );

      if (!conta) {
        throw new Error(
          `Conta inválida na linha ${item.numero_linha}.`
        );
      }
    }
  }

  return persistir(
    dados.empresa.id,
    {
      tipo_arquivo: 'titulos_pagos',
      formato: 'xlsx',

      layout_id: layout.id,

      nome_arquivo: arquivo.nome_arquivo,
      tamanho_bytes: arquivo.tamanho_bytes,
      hash_sha256: arquivo.hash_sha256,

      periodo_inicio: inicio,
      periodo_fim: fim,

      periodo_detectado:
        processamento.periodo_detectado,

      nome_aba: aba.nomeAba,

      linha_cabecalho:
        aba.linhaCabecalho + 1,

      mapeamento: mapa,

      importacao_fracionada: true,

      quantidade_registros_arquivo:
        processamento.quantidade_total,

      quantidade_registros_enviados:
        registrosPeriodo.length,

      quantidade_fora_periodo_arquivo:
        processamento.registros.length -
        registrosPeriodo.length,
    },
    registrosPeriodo
  );
}

export async function consultarHistoricoImportacoes({
  empresaId,
  pagina = 0,
  signal,
}) {
  const limite = 25;

  let request = supabase
    .from('cb_importacoes')
    .select(`
      id,
      empresa_id,
      nome_arquivo,
      tipo_arquivo,
      status_importacao,
      periodo_inicio,
      periodo_fim,
      quantidade_importados,
      quantidade_fora_periodo,
      quantidade_alertas,
      total_creditos,
      total_debitos,
      total_titulos_pagos,
      hash_sha256,
      criado_em,
      importado_em
    `, { count: 'exact' })
    .eq('empresa_id', empresaId)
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

  if ((data ?? []).some(
    item => item.empresa_id !== empresaId
  )) {
    throw new Error('Empresa operacional divergente.');
  }

  return {
    registros: data ?? [],
    total: count ?? 0,
    limite,
  };
}
