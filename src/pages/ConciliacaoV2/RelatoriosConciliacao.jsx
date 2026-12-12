import ModalOperacional from './ModalOperacional';
import { useState, useRef } from 'react';

import {
  FileText,
  FileSpreadsheet,
  Download,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const TIPOS = {
  sintetico: 'Relatório sintético',
  analitico: 'Relatório analítico',
  pendencias: 'Relatório de pendências',
};

const INDICADORES = [
  ['total_extratos', 'Total de extratos'],
  ['total_titulos', 'Total de títulos'],
  ['identificacao_pendente', 'Identificações pendentes'],
  ['classificacao_pendente', 'Classificações pendentes'],
  ['extratos_pendentes', 'Extratos a conciliar'],
  ['titulos_pendentes', 'Títulos a conciliar'],
  ['titulos_sem_conta', 'Títulos sem conta bancária'],
  ['tratamentos_pendentes', 'Tratamentos pendentes'],
  ['grupos_pendentes', 'Grupos pendentes'],
  ['origens_invalidas', 'Origens inválidas'],
  ['saldo_extratos_pendente', 'Saldo de extratos a conciliar'],
  ['saldo_titulos_pendente', 'Saldo de títulos a conciliar'],
];

const STATUS = {
  aberta: 'Aberta',
  em_andamento: 'Em andamento',
  pausada: 'Pausada',
  em_revisao: 'Em revisão',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

const moeda = valor => Number(valor).toLocaleString(
  'pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }
);

const dataBR = valor =>
  valor ? String(valor).slice(0, 10).split('-').reverse().join('/') : '—';

const dataHora = valor =>
  valor ? new Date(valor).toLocaleString('pt-BR') : '—';

const campo = 'w-full rounded-lg border bg-white p-3 text-sm';

const LIMITE = 500;

async function rpc(nome, parametros) {
  const { data, error } = await supabase.rpc(nome, parametros);

  if (error) throw error;

  if (data?.status !== 'sucesso') {
    throw new Error('Resposta inválida: ' + nome);
  }

  return data;
}


// Consultas paginadas para evitar truncamento
// pelo limite padrão do Supabase.

async function consultarTodos(tabela, configurar, chave = 'id') {

  const resultados = [];
  let cursor = null;

  while (true) {

    let consulta = configurar(
      supabase.from(tabela).select('*')
    );

    consulta = consulta
      .order(chave, { ascending: true })
      .limit(LIMITE);

    if (cursor !== null) {
      consulta = consulta.gt(chave, cursor);
    }

    const { data, error } = await consulta;

    if (error) throw error;

    if (!Array.isArray(data)) {
      throw new Error('Consulta inválida: ' + tabela);
    }

    resultados.push(...data);

    if (data.length < LIMITE) break;

    const proximo = data[data.length - 1][chave];

    if (!proximo || proximo === cursor) {
      throw new Error('Paginação inconsistente: ' + tabela);
    }

    cursor = proximo;

  }

  return resultados;
}


async function consultarEventos(sessao) {

  const eventos = [];
  const ids = new Set();
  let offset = 0;

  while (true) {

    const data = await rpc(
      'cppro_cb_historico_tratamentos',
      {
        p_sessao_id: sessao.id,
        p_extrato_id: null,
        p_limite: LIMITE,
        p_offset: offset,
      }
    );

    if (
      data.sessao_id !== sessao.id ||
      !Array.isArray(data.resultados) ||
      data.quantidade !== data.resultados.length
    ) {
      throw new Error('Histórico de tratamentos inválido.');
    }

    for (const evento of data.resultados) {

      if (
        !evento.id ||
        ids.has(evento.id) ||
        evento.empresa_id !== sessao.empresa_id ||
        evento.sessao_id !== sessao.id
      ) {
        throw new Error('Evento de tratamento incompatível.');
      }

      ids.add(evento.id);
      eventos.push(evento);

    }

    if (data.resultados.length < LIMITE) break;

    offset += data.resultados.length;

  }

  return eventos;
}


function normalizarTimestamp(valor) {

  return String(valor ?? '')
    .replace(' ', 'T')
    .replace(/\+00:00$/, 'Z')
    .replace(/\+00$/, 'Z')
    .replace(/(?:\.(\d+))?Z$/, (_, fracao) =>
      '.' + (fracao || '').padEnd(6, '0') + 'Z'
    );

}


function snapshotAtual(extrato, categoria, subcategoria) {

  return {
    extrato_id: extrato.id,
    conta_bancaria_id: extrato.conta_bancaria_id,
    data_transacao: extrato.data_transacao,
    valor: Number(extrato.valor),
    moeda: extrato.moeda,
    natureza: extrato.natureza,
    descricao: extrato.descricao_original,
    categoria_id: extrato.categoria_id,
    subcategoria_id: extrato.subcategoria_id,
    status_identificacao: extrato.status_identificacao,
    status_classificacao: extrato.status_classificacao,
    chave_identidade: extrato.chave_identidade,
    tratamento: subcategoria?.tratamento,
    exige_documentacao: subcategoria?.exige_documentacao,
    exige_justificativa: subcategoria?.exige_justificativa,
    categoria_ativa: categoria?.ativo,
    subcategoria_ativa: subcategoria?.ativo,
    ativo: extrato.ativo,
    atualizado_em: extrato.atualizado_em,
  };

}


function snapshotsIguais(a, b) {

  if (!a || !b) return false;

  const chaves = Object.keys(b);

  if (Object.keys(a).length !== chaves.length) {
    return false;
  }

  return chaves.every(chave => {

    if (!Object.hasOwn(a, chave)) return false;

    if (chave === 'atualizado_em') {
      return normalizarTimestamp(a[chave]) ===
        normalizarTimestamp(b[chave]);
    }

    if (chave === 'valor') {
      return Number(a[chave]) === Number(b[chave]);
    }

    return a[chave] === b[chave];

  });

}


async function coletarDados(sessao) {

  const resumo = await rpc(
    'cppro_cb_resumo_sessao',
    { p_sessao_id: sessao.id }
  );

  const diagnostico = await rpc(
    'cppro_cb_prevalidar_encerramento',
    { p_sessao_id: sessao.id }
  );

  if (
    resumo.sessao?.empresa_id !== sessao.empresa_id ||
    resumo.sessao?.id !== sessao.id ||
    diagnostico.empresa_id !== sessao.empresa_id ||
    diagnostico.sessao_id !== sessao.id ||
    String(resumo.sessao.versao) !== String(sessao.versao) ||
    String(diagnostico.versao_sessao) !== String(sessao.versao)
  ) {
    throw new Error(
      'Sessão desatualizada. Recarregue o painel.'
    );
  }

  const escopo = consulta => consulta
    .eq('empresa_id', sessao.empresa_id)
    .eq('instituicao_id', sessao.instituicao_id)
    .eq('moeda', sessao.moeda)
    .eq('ativo', true);

  const [
    extratos,
    saldosExtratos,
    titulos,
    categorias,
    subcategorias,
    eventos,
    instituicao,
    conta,
    empresa,
  ] = await Promise.all([

    consultarTodos(
      'cb_extrato_transacoes',
      q => escopo(q)
        .eq('conta_bancaria_id', sessao.conta_bancaria_id)
        .gte('data_transacao', sessao.periodo_inicio)
        .lte('data_transacao', sessao.periodo_fim)
    ),

    consultarTodos(
      'cb_vw_saldos_extratos',
      q => escopo(q)
        .eq('conta_bancaria_id', sessao.conta_bancaria_id)
        .gte('data_transacao', sessao.periodo_inicio)
        .lte('data_transacao', sessao.periodo_fim),
      'extrato_transacao_id'
    ),

    consultarTodos(
      'cb_vw_saldos_titulos',
      q => escopo(q)
        .or(
          'conta_bancaria_id.eq.' +
          sessao.conta_bancaria_id +
          ',conta_bancaria_id.is.null'
        )
        .gte('data_pagamento', sessao.periodo_inicio)
        .lte('data_pagamento', sessao.periodo_fim),
      'titulo_pago_id'
    ),

    consultarTodos(
      'cb_categorias',
      q => q.eq('empresa_id', sessao.empresa_id)
    ),

    consultarTodos(
      'cb_subcategorias',
      q => q.eq('empresa_id', sessao.empresa_id)
    ),

    consultarEventos(sessao),

    supabase.from('cb_instituicoes')
      .select('*')
      .eq('empresa_id', sessao.empresa_id)
      .eq('id', sessao.instituicao_id)
      .single(),

    supabase.from('cb_contas_bancarias')
      .select('*')
      .eq('empresa_id', sessao.empresa_id)
      .eq('id', sessao.conta_bancaria_id)
      .single(),

    supabase.from('empresas')
      .select('*')
      .eq('id', sessao.empresa_id)
      .single(),

  ]);

  for (const resposta of [instituicao, conta, empresa]) {
    if (resposta.error) throw resposta.error;
  }

  if (
    extratos.length !== Number(diagnostico.indicadores.total_extratos) ||
    titulos.length !== Number(diagnostico.indicadores.total_titulos)
  ) {
    throw new Error(
      'Quantidade de registros divergente. Atualize a sessão.'
    );
  }

  const mapaCategorias = new Map(
    categorias.map(x => [x.id, x])
  );

  const mapaSubcategorias = new Map(
    subcategorias.map(x => [x.id, x])
  );

  const mapaSaldos = new Map(
    saldosExtratos.map(x => [x.extrato_transacao_id, x])
  );

  const ultimos = new Map();

  for (const evento of eventos) {
    if (!ultimos.has(evento.extrato_transacao_id)) {
      ultimos.set(evento.extrato_transacao_id, evento);
    }
  }

  const movimentacoes = extratos.map(e => {

    const categoria = mapaCategorias.get(e.categoria_id);
    const subcategoria = mapaSubcategorias.get(e.subcategoria_id);
    const saldo = mapaSaldos.get(e.id);
    const evento = ultimos.get(e.id);

    if (!saldo) {
      throw new Error('Saldo de extrato não localizado.');
    }

    const pendencias = [];

    const classificado =
      e.status_classificacao === 'classificada' &&
      categoria?.ativo === true &&
      subcategoria?.ativo === true &&
      subcategoria.categoria_id === e.categoria_id;

    let tratamento = 'Não aplicável';

    if (e.status_identificacao !== 'confirmada') {
      pendencias.push('Identificação');
    }

    if (e.natureza !== 'informativo' && !classificado) {
      pendencias.push('Classificação');
    }

    if (e.natureza !== 'informativo') {

      if (!classificado) {

        tratamento = 'Aguardando classificação';

      } else if (subcategoria.tratamento === 'titulos_pagos') {

        tratamento = saldo.status_conciliacao_titulos;

        if (
          e.natureza === 'saida' &&
          (
            Number(saldo.saldo_disponivel) !== 0 ||
            saldo.status_conciliacao_titulos !== 'conciliado'
          )
        ) {
          pendencias.push('Conciliação');
        }

      } else if (
        evento?.acao === 'validar' &&
        snapshotsIguais(
          evento.estado_registro,
          snapshotAtual(e, categoria, subcategoria)
        )
      ) {

        tratamento = 'Validado';

      } else {

        tratamento =
          evento?.acao === 'revogar'
            ? 'Revogado'
            : evento?.acao === 'validar'
              ? 'Desatualizado'
              : 'Pendente';

        pendencias.push('Tratamento financeiro');

      }

    }

    return {
      id: e.id,
      data: e.data_transacao,
      descricao: e.descricao_original,
      categoria: categoria?.nome || 'Não classificado',
      subcategoria: subcategoria?.nome || '—',
      natureza: e.natureza,
      valor: Number(e.valor),
      alocado: Number(saldo.valor_alocado),
      saldo: Number(saldo.saldo_disponivel),
      conciliacao: saldo.status_conciliacao_titulos,
      tratamento,
      justificativa: evento?.justificativa || '',
      referencia: evento?.referencia_documental || '',
      evento: evento?.id || '',
      pendencias,
    };

  });

  movimentacoes.sort(
    (a, b) => a.data.localeCompare(b.data) ||
      a.id.localeCompare(b.id)
  );

  const titulosRelatorio = titulos.map(t => {

    const pendencias = [];

    if (!t.conta_bancaria_id) {
      pendencias.push('Conta bancária');
    }

    if (t.status_identificacao !== 'confirmada') {
      pendencias.push('Identificação');
    }

    if (
      Number(t.saldo_disponivel) !== 0 ||
      t.status_conciliacao !== 'conciliado'
    ) {
      pendencias.push('Conciliação');
    }

    return {
      ...t,
      pendencias,
    };

  }).sort(
    (a, b) => a.data_pagamento.localeCompare(b.data_pagamento) ||
      a.titulo_pago_id.localeCompare(b.titulo_pago_id)
  );

  // Verificar se houve alteração dos indicadores
  // durante a geração do relatório.

  const final = await rpc(
    'cppro_cb_prevalidar_encerramento',
    { p_sessao_id: sessao.id }
  );

  if (
    String(final.versao_sessao) !==
      String(diagnostico.versao_sessao) ||
    JSON.stringify(final.indicadores) !==
      JSON.stringify(diagnostico.indicadores)
  ) {
    throw new Error(
      'Os indicadores mudaram durante a consulta. Gere novamente.'
    );
  }

  const empresaNome =
    empresa.data.nome_fantasia ||
    empresa.data.razao_social ||
    empresa.data.nome ||
    sessao.empresa_id;

  const bancoNome =
    instituicao.data.nome ||
    instituicao.data.nome_fantasia ||
    sessao.instituicao_id;

  const contaNome =
    conta.data.apelido ||
    conta.data.nome ||
    conta.data.numero_conta ||
    conta.data.conta ||
    sessao.conta_bancaria_id;

  return {
    sessao: resumo.sessao,
    empresa: empresaNome,
    banco: bancoNome,
    conta: contaNome,
    resumo,
    diagnostico,
    movimentacoes,
    titulos: titulosRelatorio,
    eventos,
    geradoEm: new Date().toISOString(),
  };

}


// Estrutura única utilizada pelo PDF e pelo Excel.

function montarTabelas(dados, tipo) {

  const { resumo, diagnostico } = dados;
  const e = resumo.extratos;
  const t = resumo.titulos;
  const g = resumo.grupos;

  const tabelas = [

    {
      nome: 'Resumo financeiro',
      colunas: ['Indicador', 'Valor'],
      linhas: [
        ['Total de créditos', Number(e.total_creditos)],
        ['Total de débitos', Number(e.total_debitos)],
        ['Movimentação líquida',
          Number(e.total_creditos) - Number(e.total_debitos)],
        ['Total de títulos pagos com conta', Number(t.total_pago)],
        ['Valor conciliado', Number(g.total_conciliado)],
        ['Saldo de títulos a conciliar com conta',
          Number(t.saldo_disponivel)],
        ['Percentual conciliado de títulos com conta (%)',
          Number(t.percentual_financeiro)],
        ['Grupos confirmados', Number(g.confirmados)],
      ],
      monetarias: [1],
      linhasNaoMonetarias: [6, 7],
    },

    {
      nome: 'Indicadores de pendências',
      colunas: ['Indicador', 'Resultado'],
      linhas: INDICADORES.map(([chave, nome]) => [
        nome,
        Number(diagnostico.indicadores[chave]),
      ]),
      monetarias: [1],
      linhasNaoMonetarias: INDICADORES
        .map(([chave], i) =>
          chave.startsWith('saldo_') ? -1 : i
        )
        .filter(i => i >= 0),
    },

    {
      nome: 'Motivos de bloqueio',
      colunas: ['Motivo'],
      linhas: diagnostico.motivos_bloqueio.length
        ? diagnostico.motivos_bloqueio.map(x => [x])
        : [['Nenhum motivo de bloqueio informado']],
    },

  ];

  if (tipo === 'sintetico') {

    const grupos = new Map();

    for (const item of dados.movimentacoes) {

      const chave = item.categoria;

      const atual = grupos.get(chave) || {
        quantidade: 0,
        creditos: 0,
        debitos: 0,
      };

      atual.quantidade++;
      atual.creditos += Math.max(0, item.valor);
      atual.debitos += Math.max(0, -item.valor);

      grupos.set(chave, atual);

    }

    tabelas.push({
      nome: 'Totais por categoria',
      colunas: [
        'Categoria', 'Quantidade', 'Créditos',
        'Débitos', 'Líquido'
      ],
      linhas: Array.from(grupos.entries()).map(([nome, x]) => [
        nome,
        x.quantidade,
        x.creditos,
        x.debitos,
        x.creditos - x.debitos,
      ]),
      monetarias: [2, 3, 4],
    });

    return tabelas;

  }


  const extratos = tipo === 'pendencias'
    ? dados.movimentacoes.filter(x => x.pendencias.length)
    : dados.movimentacoes;

  const titulos = tipo === 'pendencias'
    ? dados.titulos.filter(x => x.pendencias.length)
    : dados.titulos;

  tabelas.push({

    nome: tipo === 'pendencias'
      ? 'Extratos com pendências'
      : 'Movimentações bancárias',

    colunas: [
      'Data', 'Descrição', 'Categoria', 'Subcategoria',
      'Valor original', 'Alocado', 'Saldo não alocado',
      'Situação', 'Pendências'
    ],

    linhas: extratos.map(x => [
      dataBR(x.data),
      x.descricao,
      x.categoria,
      x.subcategoria,
      x.valor,
      x.alocado,
      x.saldo,
      x.tratamento,
      x.pendencias.join('; ') || '—',
    ]),

    monetarias: [4, 5, 6],

  });

  tabelas.push({

    nome: tipo === 'pendencias'
      ? 'Títulos com pendências'
      : 'Títulos pagos',

    colunas: [
      'Pagamento', 'Fornecedor', 'NF', 'Parcela',
      'Valor pago', 'Alocado', 'Saldo',
      'Situação', 'Pendências'
    ],

    linhas: titulos.map(x => [
      dataBR(x.data_pagamento),
      x.fornecedor_nome || '—',
      String(x.nota_fiscal || '—'),
      String(x.parcela || '—'),
      Number(x.valor_pago),
      Number(x.valor_alocado),
      Number(x.saldo_disponivel),
      x.status_conciliacao,
      x.pendencias.join('; ') || '—',
    ]),

    monetarias: [4, 5, 6],

  });

  if (tipo === 'analitico') {

    tabelas.push({

      nome: 'Histórico de tratamentos',

      colunas: [
        'Data e hora', 'Movimentação', 'Ação',
        'Valor', 'Justificativa', 'Referência',
        'Responsável', 'Evento'
      ],

      linhas: dados.eventos.map(x => [
        dataHora(x.criado_em),
        x.estado_registro?.descricao || '—',
        x.acao,
        Number(x.valor_original),
        x.justificativa || '—',
        x.referencia_documental || '—',
        x.usuario_id,
        x.id,
      ]),

      monetarias: [3],

    });

  }

  return tabelas;
}


function nomeArquivo(dados, tipo) {

  const banco = String(dados.banco)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_');

  return [
    'CP_PRO',
    'Conciliacao',
    tipo,
    banco,
    dados.sessao.periodo_inicio,
    dados.sessao.periodo_fim,
  ].join('_');

}


function metadados(dados, tipo) {

  return [
    ['Relatório', TIPOS[tipo]],
    ['Empresa', dados.empresa],
    ['Instituição', dados.banco],
    ['Conta bancária', String(dados.conta)],
    ['Início', dataBR(dados.sessao.periodo_inicio)],
    ['Fim', dataBR(dados.sessao.periodo_fim)],
    ['Situação', STATUS[dados.sessao.status_sessao]],
    ['Gerado em', dataHora(dados.geradoEm)],
    ['Sessão', dados.sessao.id],
    ['Moeda', dados.sessao.moeda],
    ['Observação',
      'Saldos não alocados não equivalem ao saldo bancário.'],
    ['Observação',
      'Indicadores de pendências podem se sobrepor.'],
    ['Observação',
      'Origens inválidas e grupos pendentes são informados no resumo.'],
  ];

}


async function exportarExcel(dados, tipo, tabelas) {

  const XLSX = await import('xlsx');

  const workbook = XLSX.utils.book_new();

  const identificacao = XLSX.utils.aoa_to_sheet(
    metadados(dados, tipo)
  );

  identificacao['!cols'] = [
    { wch: 24 },
    { wch: 75 },
  ];

  XLSX.utils.book_append_sheet(
    workbook, identificacao, 'Identificação'
  );

  for (const tabela of tabelas) {

    const sheet = XLSX.utils.aoa_to_sheet([
      tabela.colunas,
      ...tabela.linhas,
    ]);

    sheet['!cols'] = tabela.colunas.map((nome, c) => {

      const tamanho = tabela.linhas.reduce(
        (maximo, linha) =>
          Math.max(maximo, String(linha[c] ?? '').length),
        nome.length
      );

      return { wch: Math.min(65, Math.max(14, tamanho + 2)) };

    });

    tabela.linhas.forEach((linha, r) => {

      for (const c of tabela.monetarias || []) {

        if (tabela.linhasNaoMonetarias?.includes(r)) {
          continue;
        }

        const endereco = XLSX.utils.encode_cell({
          r: r + 1, c,
        });

        if (sheet[endereco]?.t === 'n') {
          sheet[endereco].z = '"R$" #,##0.00';
        }

      }

    });

    if (tabela.linhas.length) {

      sheet['!autofilter'] = {
        ref: XLSX.utils.encode_range({
          s: { r: 0, c: 0 },
          e: {
            r: tabela.linhas.length,
            c: tabela.colunas.length - 1,
          },
        }),
      };

    }

    XLSX.utils.book_append_sheet(
      workbook,
      sheet,
      tabela.nome.slice(0, 31)
    );

  }

  XLSX.writeFile(
    workbook,
    nomeArquivo(dados, tipo) + '.xlsx'
  );

}


async function exportarPDF(dados, tipo, tabelas) {

  const { jsPDF } = await import('jspdf');
  const moduloTabela = await import('jspdf-autotable');

  const doc = new jsPDF({
    orientation: tipo === 'sintetico'
      ? 'portrait'
      : 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const autoTable = moduloTabela.autoTable ||
    moduloTabela.default;

  function tabelaPDF(opcoes) {

    if (typeof autoTable === 'function') {
      autoTable(doc, opcoes);
    } else if (typeof doc.autoTable === 'function') {
      doc.autoTable(opcoes);
    } else {
      throw new Error('AutoTable indisponível.');
    }

  }

  const largura = doc.internal.pageSize.getWidth();

  doc.setFillColor(0, 54, 94);
  doc.rect(0, 0, largura, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('CP PRO', 12, 11);

  doc.setFontSize(11);
  doc.text(
    'Conciliação Bancária - ' + TIPOS[tipo],
    12, 20
  );

  tabelaPDF({
    startY: 31,
    head: [['Identificação', 'Informação']],
    body: metadados(dados, tipo),
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [0, 54, 94],
    },
    margin: {
      left: 12,
      right: 12,
      bottom: 15,
    },
  });

  for (const tabela of tabelas) {

    let y = doc.lastAutoTable.finalY + 9;

    if (y > doc.internal.pageSize.getHeight() - 35) {
      doc.addPage();
      y = 15;
    }

    doc.setTextColor(0, 54, 94);
    doc.setFontSize(11);
    doc.text(tabela.nome, 12, y);

    const linhas = tabela.linhas.map((linha, r) =>
      linha.map((valor, c) =>
        tabela.monetarias?.includes(c) &&
        !tabela.linhasNaoMonetarias?.includes(r)
          ? moeda(valor)
          : String(valor ?? '—')
      )
    );

    tabelaPDF({

      startY: y + 3,

      head: [tabela.colunas],

      body: linhas.length
        ? linhas
        : [[{
            content: 'Nenhum registro encontrado.',
            colSpan: tabela.colunas.length,
          }]],

      theme: 'striped',

      styles: {
        fontSize: tipo === 'sintetico' ? 9 : 7,
        cellPadding: 2,
        overflow: 'linebreak',
      },

      headStyles: {
        fillColor: [0, 54, 94],
        textColor: 255,
      },

      margin: {
        top: 14,
        left: 12,
        right: 12,
        bottom: 15,
      },

      showHead: 'everyPage',
      rowPageBreak: 'avoid',

    });

  }

  const paginas = doc.internal.getNumberOfPages();

  for (let i = 1; i <= paginas; i++) {

    doc.setPage(i);

    const altura = doc.internal.pageSize.getHeight();

    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);

    doc.text(
      'CP PRO | Uso interno - Gestão Financeira',
      12, altura - 7
    );

    doc.text(
      `Página ${i} de ${paginas}`,
      largura - 12,
      altura - 7,
      { align: 'right' }
    );

  }

  doc.save(nomeArquivo(dados, tipo) + '.pdf');

}


export default function RelatoriosConciliacao({

  sessao,
  permissoes,
  bloqueado,
  onOcupado,

}) {

  const [aberto, setAberto] = useState(false);
  const [tipo, setTipo] = useState('sintetico');
  const [formato, setFormato] = useState('pdf');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  const trava = useRef(false);

  async function gerar() {

    if (
      trava.current ||
      bloqueado ||
      permissoes?.visualizar !== true
    ) return;

    trava.current = true;
    setOcupado(true);
    setErro('');
    setSucesso('');

    onOcupado?.(true);

    try {

      const dados = await coletarDados(sessao);
      const tabelas = montarTabelas(dados, tipo);

      if (formato === 'xlsx') {

        await exportarExcel(dados, tipo, tabelas);

      } else {

        await exportarPDF(dados, tipo, tabelas);

      }

      setSucesso(
        TIPOS[tipo] +
        ' gerado em ' +
        formato.toUpperCase() +
        '. Confira os downloads do navegador.'
      );

    } catch (e) {

      setErro(
        e.message || 'Não foi possível gerar o relatório.'
      );

    } finally {

      trava.current = false;
      setOcupado(false);
      onOcupado?.(false);

    }

  }


  if (permissoes?.visualizar !== true) return null;


  return (

    <section className="space-y-4 rounded-xl
      border border-blue-200 bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">

            <FileText size={20}/>
            Relatórios e exportações

          </h3>

          <p className="text-xs text-slate-500">

            Documentos financeiros da sessão selecionada

          </p>

        </div>

        <button type="button"

          className="rounded-lg border px-4 py-2 text-sm"

          disabled={bloqueado || ocupado}

          onClick={() => setAberto(v => !v)}

        >

          Gerar relatórios

        </button>

      </div>


      {aberto && (

        <ModalOperacional

          titulo="Gerar relatório de conciliação"

          tamanho="medio"

          ocupado={ocupado}

          fecharComEscape={false}

          rodape={
            <div className="flex flex-wrap
              items-center justify-between gap-2">

              <p className="text-xs text-slate-500">

                PDF e Excel. Nenhuma alteração financeira.

              </p>

              <button type="button"

                className="rounded-lg border
                  px-4 py-2.5 text-sm font-medium
                  disabled:opacity-40"

                disabled={ocupado}

                onClick={() => {

                  if (trava.current) return;

                  setAberto(false);

                }}

              >

                Fechar relatórios

              </button>

            </div>
}

        >

          <div className="space-y-4">

            <h3 className="text-lg font-bold
              text-blue-950">

              Gerar relatório de conciliação

            </h3>

            <div className="grid grid-cols-2 gap-3
            rounded-lg bg-slate-50 p-3 text-sm">

            <p>
              Início: <b>{dataBR(sessao.periodo_inicio)}</b>
            </p>

            <p>
              Fim: <b>{dataBR(sessao.periodo_fim)}</b>
            </p>

            <p className="col-span-2">

              Situação: <b>
                {STATUS[sessao.status_sessao]}
              </b>

            </p>

          </div>

          <fieldset

            disabled={bloqueado || ocupado}

            className="space-y-3"

          >

            <label className="block space-y-1">

              <span className="text-sm font-medium">
                Tipo de relatório
              </span>

              <select

                className={campo}

                value={tipo}

                onChange={e => {
                  setTipo(e.target.value);
                  setSucesso('');
                }}

              >

                {Object.entries(TIPOS).map(([id, nome]) => (

                  <option key={id} value={id}>
                    {nome}
                  </option>

                ))}

              </select>

            </label>

            <label className="block space-y-1">

              <span className="text-sm font-medium">
                Formato
              </span>

              <select

                className={campo}

                value={formato}

                onChange={e => {
                  setFormato(e.target.value);
                  setSucesso('');
                }}

              >

                <option value="pdf">PDF</option>
                <option value="xlsx">Excel (.xlsx)</option>

              </select>

            </label>

            <button type="button"

              className="flex w-full items-center
                justify-center gap-2 rounded-lg
                bg-[#00365e] px-4 py-3 text-sm
                font-medium text-white disabled:opacity-40"

              onClick={gerar}

            >

              {ocupado
                ? <Loader2 size={18} className="animate-spin"/>
                : formato === 'xlsx'
                  ? <FileSpreadsheet size={18}/>
                  : <Download size={18}/>}

              {ocupado ? 'Gerando relatório...' : 'Gerar relatório'}

            </button>

          </fieldset>


          {ocupado && (

            <div role="status"
              className="flex items-center gap-3
                rounded-xl border border-blue-200
                bg-blue-50 p-4">

              <Loader2 size={24}
                className="shrink-0 animate-spin
                  text-blue-800"/>

              <div>

                <p className="text-sm font-medium
                  text-blue-950">

                  Preparando relatório

                </p>

                <p className="mt-1 text-xs
                  text-blue-800">

                  Consultando e conferindo os dados
                  financeiros da sessão.

                </p>

              </div>

            </div>

          )}

          {erro && (

            <p role="alert"
              className="flex items-start gap-2
                rounded-lg bg-red-50 p-3 text-sm text-red-800">

              <AlertCircle size={18}/>
              {erro}

            </p>

          )}

          {sucesso && (

            <p role="status"
              className="flex items-start gap-2
                rounded-lg bg-green-50 p-3
                text-sm text-green-800">

              <CheckCircle2 size={18}/>
              {sucesso}

            </p>

          )}

          <p className="text-xs text-slate-500">

            Os relatórios respeitam a empresa, a conta
            bancária e o período da sessão. A geração
            não altera registros financeiros.

          </p>



          </div>

        </ModalOperacional>

      )}

    </section>


  );

}
