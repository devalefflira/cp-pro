import * as XLSX from 'xlsx';

import {
  converterCentavos,
  normalizarDescricao,
} from './ofxParser.js';

const LIMITE_ARQUIVO = 20 * 1024 * 1024;
const LIMITE_LINHAS = 100000;
const LIMITE_COLUNAS = 200;

export const CAMPOS_TITULOS = [
  {
    id: 'fornecedor_nome',
    nome: 'Fornecedor',
    obrigatorio: true,
    aliases: [
      'Fornecedor',
      'Nome Fornecedor',
      'Razao Social',
      'Nome Fantasia',
      'Nome do Fornecedor',
    ],
  },
  {
    id: 'documento_fornecedor',
    nome: 'CPF/CNPJ',
    aliases: [
      'CNPJ',
      'CPF',
      'CPF CNPJ',
      'CNPJ CPF',
      'Documento Fornecedor',
    ],
  },
  {
    id: 'nota_fiscal',
    nome: 'Nota fiscal',
    aliases: [
      'Nota Fiscal',
      'NF',
      'Numero Nota Fiscal',
      'Numero NF',
    ],
  },
  {
    id: 'parcela',
    nome: 'Parcela',
    aliases: [
      'Parcela',
      'Numero Parcela',
      'Nr Parcela',
    ],
  },
  {
    id: 'data_pagamento',
    nome: 'Data de pagamento',
    obrigatorio: true,
    aliases: [
      'Data Pagamento',
      'Data de Pagamento',
      'Data Baixa',
      'Dt Pagamento',
      'Dt Baixa',
    ],
  },
  {
    id: 'data_vencimento',
    nome: 'Data de vencimento',
    aliases: [
      'Data Vencimento',
      'Data de Vencimento',
      'Vencimento',
      'Dt Vencimento',
    ],
  },
  {
    id: 'data_emissao',
    nome: 'Data de emissão',
    aliases: [
      'Data Emissao',
      'Data de Emissao',
      'Emissao',
    ],
  },
  {
    id: 'valor_pago',
    nome: 'Valor pago',
    obrigatorio: true,
    aliases: [
      'Valor Pago',
      'Valor Pagamento',
      'Valor Baixado',
      'Vl Pago',
    ],
  },
  {
    id: 'valor_original',
    nome: 'Valor original',
    aliases: [
      'Valor Original',
      'Valor Titulo',
      'Valor Documento',
      'Valor Nominal',
    ],
  },
  {
    id: 'valor_desconto',
    nome: 'Desconto',
    aliases: [
      'Valor Desconto',
      'Desconto',
    ],
  },
  {
    id: 'valor_juros',
    nome: 'Juros',
    aliases: [
      'Valor Juros',
      'Juros',
    ],
  },
  {
    id: 'valor_multa',
    nome: 'Multa',
    aliases: [
      'Valor Multa',
      'Multa',
    ],
  },
  {
    id: 'valor_abatimento',
    nome: 'Abatimento',
    aliases: [
      'Valor Abatimento',
      'Abatimento',
    ],
  },
  {
    id: 'nome_banco_origem',
    nome: 'Banco',
    obrigatorio: true,
    aliases: [
      'Banco',
      'Nome Banco',
      'Banco Pagamento',
      'Instituicao Bancaria',
    ],
  },
  {
    id: 'codigo_banco_origem',
    nome: 'Código bancário',
    aliases: [
      'Codigo Banco',
      'Cod Banco',
      'Codigo COMPE',
    ],
  },
  {
    id: 'numero_titulo',
    nome: 'Número do título',
    aliases: [
      'Numero Titulo',
      'Titulo',
    ],
  },
  {
    id: 'numero_lancamento_origem',
    nome: 'Número do lançamento',
    aliases: [
      'Numero Lancamento',
      'Lancamento',
      'Codigo Lancamento',
    ],
  },
  {
    id: 'forma_pagamento',
    nome: 'Forma de pagamento',
    aliases: [
      'Forma Pagamento',
      'Forma de Pagamento',
    ],
  },
  {
    id: 'historico_original',
    nome: 'Histórico',
    aliases: [
      'Historico',
      'Observacao',
      'Complemento',
    ],
  },
];

export function normalizarCabecalho(valor) {
  return normalizarDescricao(valor)
    .replace(/[^A-Z0-9]/g, '');
}

export function sugerirMapeamento(cabecalhos) {
  const normalizados = cabecalhos.map(
    normalizarCabecalho
  );

  const mapa = {};

  for (const campo of CAMPOS_TITULOS) {
    const aliases = campo.aliases.map(
      normalizarCabecalho
    );

    const encontrados = normalizados
      .map((valor, indice) =>
        aliases.includes(valor) ? indice : -1
      )
      .filter(indice => indice >= 0);

    // Colunas ambiguas exigem selecao manual.

    if (encontrados.length === 1) {
      mapa[campo.id] = encontrados[0];
    }
  }

  return mapa;
}

function dataIsoValida(ano, mes, dia) {
  const iso = [
    String(ano).padStart(4, '0'),
    String(mes).padStart(2, '0'),
    String(dia).padStart(2, '0'),
  ].join('-');

  const data = new Date(
    `${iso}T00:00:00Z`
  );

  if (
    Number.isNaN(data.getTime()) ||
    data.toISOString().slice(0, 10) !== iso
  ) {
    throw new Error('Data inexistente.');
  }

  return iso;
}

export function converterDataExcel(
  valor,
  sistema1904 = false
) {
  if (valor == null || valor === '') {
    return null;
  }

  if (typeof valor === 'number') {
    if (
      !Number.isFinite(valor) ||
      valor < 0 ||
      (!sistema1904 && valor === 60)
    ) {
      throw new Error('Data serial inválida.');
    }

    const data = XLSX.SSF.parse_date_code(
      valor,
      { date1904: sistema1904 }
    );

    if (!data) {
      throw new Error('Data serial inválida.');
    }

    return dataIsoValida(
      data.y,
      data.m,
      data.d
    );
  }

  const texto = String(valor).trim();

  let match = texto.match(
    /^(\d{2})[/-](\d{2})[/-](\d{4})$/
  );

  if (match) {
    return dataIsoValida(
      match[3],
      match[2],
      match[1]
    );
  }

  match = texto.match(
    /^(\d{4})-(\d{2})-(\d{2})$/
  );

  if (match) {
    return dataIsoValida(
      match[1],
      match[2],
      match[3]
    );
  }

  throw new Error(
    `Formato de data não reconhecido: ${texto}`
  );
}

export function converterValorXlsx(valor) {
  if (valor == null || valor === '') {
    return null;
  }

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) {
      throw new Error('Valor monetário inválido.');
    }

    const centavos = Math.round(valor * 100);

    if (
      !Number.isSafeInteger(centavos) ||
      Math.abs(valor * 100 - centavos) > 0.000001
    ) {
      throw new Error(
        'Valor possui precisão monetária incompatível.'
      );
    }

    return centavos;
  }

  let texto = String(valor)
    .replace(/R\$/gi, '')
    .replace(/\s/g, '')
    .trim();

  if (
    /^[+-]?\d{1,3}(?:\.\d{3})+,\d{1,2}$/
      .test(texto)
  ) {
    texto = texto.replace(/\./g, '');
  }

  return converterCentavos(texto);
}

function valorCelula(planilha, linha, coluna) {
  if (!Number.isInteger(coluna) || coluna < 0) {
    return null;
  }

  const endereco = XLSX.utils.encode_cell({
    r: linha,
    c: coluna,
  });

  const celula = planilha[endereco];

  if (!celula || celula.t === 'z') {
    return null;
  }

  if (celula.t === 'e') {
    throw new Error(
      `Célula ${endereco} contém erro do Excel.`
    );
  }

  if (
    celula.f &&
    (celula.v == null || celula.v === '')
  ) {
    throw new Error(
      `Fórmula sem valor calculado em ${endereco}.`
    );
  }

  return celula;
}

function textoCelula(celula) {
  if (!celula) return null;

  // Preserva zeros à esquerda quando representados
  // no formato original da célula.

  const valor =
    celula.t === 'n'
      ? celula.w ?? celula.v
      : celula.v;

  return String(valor ?? '').trim() || null;
}

function textoBanco(valor) {
  return normalizarCabecalho(valor);
}

function aliasesBanco(banco) {
  const aliases = [
    banco.nome,
    banco.nome_abreviado,
    banco.codigo_compe,
    Number(banco.codigo_compe),
  ];

  const conhecidos = {
    '237': ['BRADESCO', 'BANCO BRADESCO'],
    '033': ['SANTANDER', 'BANCO SANTANDER'],
    '756': ['SICOOB', 'BANCO SICOOB', 'BANCOOB'],
    '634': ['TRIBANCO', 'BANCO TRIBANCO'],
  };

  aliases.push(
    ...(conhecidos[banco.codigo_compe] ?? [])
  );

  return aliases
    .filter(valor => valor != null && valor !== '')
    .map(textoBanco);
}

export function identificarBanco(
  nome,
  codigo,
  instituicoes
) {
  const alvoNome = textoBanco(nome);
  const alvoCodigo = textoBanco(codigo);

  const ativos = instituicoes.filter(
    item => item.ativo
  );

  const porNome = alvoNome
    ? ativos.filter(
        banco => aliasesBanco(banco).includes(alvoNome)
      )
    : [];

  const porCodigo = alvoCodigo
    ? ativos.filter(
        banco => [
          banco.codigo_compe,
          Number(banco.codigo_compe),
        ]
          .map(textoBanco)
          .includes(alvoCodigo)
      )
    : [];

  if (alvoCodigo && porCodigo.length !== 1) {
    return null;
  }

  if (
    porCodigo.length === 1 &&
    porNome.length > 0 &&
    !porNome.some(b => b.id === porCodigo[0].id)
  ) {
    return null;
  }

  if (porCodigo.length === 1) {
    return porCodigo[0];
  }

  return porNome.length === 1
    ? porNome[0]
    : null;
}

export async function lerArquivoXlsx(arquivo) {
  if (
    !arquivo ||
    !/\.xlsx$/i.test(arquivo.name)
  ) {
    throw new Error('Selecione uma planilha XLSX.');
  }

  if (
    arquivo.size === 0 ||
    arquivo.size > LIMITE_ARQUIVO
  ) {
    throw new Error(
      'Arquivo vazio ou superior a 20 MB.'
    );
  }

  if (!globalThis.crypto?.subtle) {
    throw new Error(
      'Utilize localhost ou HTTPS.'
    );
  }

  const buffer = await arquivo.arrayBuffer();

  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: false,
    cellFormula: true,
    cellText: true,
    cellNF: true,
    sheetRows: LIMITE_LINHAS + 2,
  });

  const hash = await crypto.subtle.digest(
    'SHA-256',
    buffer
  );

  const hashSha256 = Array.from(
    new Uint8Array(hash),
    byte => byte.toString(16).padStart(2, '0')
  ).join('');

  if (!workbook.SheetNames.length) {
    throw new Error('Planilha sem abas.');
  }

  return {
    nome_arquivo: arquivo.name,
    tamanho_bytes: arquivo.size,
    hash_sha256: hashSha256,

    sistema1904: Boolean(
      workbook.Workbook?.WBProps?.date1904
    ),

    abas: workbook.SheetNames,

    workbook,
  };
}

export function analisarAba(
  arquivo,
  nomeAba,
  linhaCabecalho = 1
) {
  const planilha =
    arquivo.workbook.Sheets[nomeAba];

  if (!planilha?.['!ref']) {
    throw new Error('Aba vazia.');
  }

  const faixa = XLSX.utils.decode_range(
    planilha['!fullref'] || planilha['!ref']
  );

  if (
    faixa.e.r >= LIMITE_LINHAS + 1 ||
    faixa.e.c >= LIMITE_COLUNAS
  ) {
    throw new Error(
      'Aba excede o limite de linhas ou colunas.'
    );
  }

  const linha = Number(linhaCabecalho) - 1;

  if (
    !Number.isInteger(linha) ||
    linha < 0 ||
    linha > faixa.e.r
  ) {
    throw new Error('Linha de cabeçalho inválida.');
  }

  const cabecalhos = [];

  for (let c = 0; c <= faixa.e.c; c += 1) {
    const celula = valorCelula(
      planilha,
      linha,
      c
    );

    cabecalhos.push(
      textoCelula(celula) || ''
    );
  }

  const layout =
    nomeAba.toLowerCase() === 'import'
      ? 'titulos_simplificado_xlsx'
      : nomeAba.toLowerCase() === 'exportexcelr18'
        ? 'titulos_erp_r18_xlsx'
        : 'desconhecido';

  return {
    nomeAba,
    planilha,
    faixa,
    linhaCabecalho: linha,
    cabecalhos,
    layout,
    mapa: sugerirMapeamento(cabecalhos),
  };
}

export function processarTitulos({
  arquivo,
  aba,
  mapa,
  instituicoes,
}) {
  const obrigatorios = CAMPOS_TITULOS.filter(
    campo => campo.obrigatorio
  );

  const faltantes = obrigatorios.filter(
    campo => !Number.isInteger(mapa[campo.id])
  );

  if (faltantes.length) {
    throw new Error(
      'Mapeie os campos: ' +
      faltantes.map(c => c.nome).join(', ')
    );
  }

  const colunas = Object.values(mapa);

  if (
    colunas.some(
      c =>
        !Number.isInteger(c) ||
        c < 0 ||
        c >= aba.cabecalhos.length
    )
  ) {
    throw new Error('Mapeamento de coluna inválido.');
  }

  if (
    new Set(colunas).size !== colunas.length
  ) {
    throw new Error(
      'Uma coluna não pode alimentar dois campos distintos.'
    );
  }

  const registros = [];
  const rejeitados = [];
  const datas = [];

  for (
    let linha = aba.linhaCabecalho + 1;
    linha <= aba.faixa.e.r;
    linha += 1
  ) {
    const bruto = {};

    try {
      const celulas = {};

      for (const campo of CAMPOS_TITULOS) {
        const celula = valorCelula(
          aba.planilha,
          linha,
          mapa[campo.id]
        );

        celulas[campo.id] = celula;
        bruto[campo.id] = celula?.v ?? null;
      }

      if (
        Object.values(bruto).every(
          valor =>
            valor == null ||
            String(valor).trim() === ''
        )
      ) {
        continue;
      }

      const fornecedor = textoCelula(
        celulas.fornecedor_nome
      );

      const pagamento = converterDataExcel(
        bruto.data_pagamento,
        arquivo.sistema1904
      );

      const valorPago = converterValorXlsx(
        bruto.valor_pago
      );

      if (!fornecedor) {
        throw new Error('Fornecedor não informado.');
      }

      if (!pagamento) {
        throw new Error(
          'Data de pagamento não informada.'
        );
      }

      if (valorPago == null || valorPago <= 0) {
        throw new Error(
          'Valor pago deve ser superior a zero.'
        );
      }

      const nomeBanco = textoCelula(
        celulas.nome_banco_origem
      );

      const codigoBanco = textoCelula(
        celulas.codigo_banco_origem
      );

      const banco = identificarBanco(
        nomeBanco,
        codigoBanco,
        instituicoes
      );

      const registro = {
        numero_linha: linha + 1,
        nome_aba: aba.nomeAba,

        fornecedor_nome: fornecedor,

        data_pagamento: pagamento,

        valor_pago_centavos: valorPago,

        nome_banco_origem: nomeBanco,
        codigo_banco_origem: codigoBanco,

        instituicao_id: banco?.id ?? null,

        // A conta deve ser confirmada posteriormente.
        conta_bancaria_id: null,

        dados_originais: bruto,
      };

      for (const campo of CAMPOS_TITULOS) {
        const id = campo.id;

        if (Object.hasOwn(registro, id)) continue;
        if (id === 'valor_pago') continue;

        if (id.startsWith('data_')) {
          registro[id] = converterDataExcel(
            bruto[id],
            arquivo.sistema1904
          );
        } else if (id.startsWith('valor_')) {
          const valor = converterValorXlsx(
            bruto[id]
          );

          if (valor != null && valor < 0) {
            throw new Error(
              `${campo.nome} não pode ser negativo.`
            );
          }

          registro[`${id}_centavos`] = valor;
        } else {
          registro[id] = textoCelula(celulas[id]);
        }
      }

      registros.push(registro);
      datas.push(pagamento);

    } catch (error) {
      rejeitados.push({
        numero_linha: linha + 1,
        motivo: error.message,
        dados_originais: bruto,
      });
    }
  }

  datas.sort();

  return {
    registros,
    rejeitados,

    periodo_detectado: {
      inicio: datas[0] ?? null,
      fim: datas.at(-1) ?? null,
    },

    quantidade_total:
      registros.length + rejeitados.length,
  };
}

export function resumirTitulos(
  processamento,
  inicio,
  fim
) {
  if (!inicio || !fim || inicio > fim) {
    throw new Error('Período inválido.');
  }

  const registros = processamento.registros.filter(
    item =>
      item.data_pagamento >= inicio &&
      item.data_pagamento <= fim
  );

  const bancos = new Map();

  let total = 0;

  for (const item of registros) {
    total += item.valor_pago_centavos;

    if (!Number.isSafeInteger(total)) {
      throw new Error('Total monetário fora do limite.');
    }

    const chave =
      item.instituicao_id || 'pendente';

    const grupo = bancos.get(chave) ?? {
      instituicao_id: item.instituicao_id,
      quantidade: 0,
      total_centavos: 0,
    };

    grupo.quantidade += 1;
    grupo.total_centavos += item.valor_pago_centavos;

    bancos.set(chave, grupo);
  }

  return {
    registros,

    quantidade_total:
      processamento.quantidade_total,

    quantidade_no_periodo:
      registros.length,

    quantidade_fora_periodo:
      processamento.registros.length -
      registros.length,

    quantidade_rejeitados:
      processamento.rejeitados.length,

    quantidade_banco_pendente:
      registros.filter(
        item => !item.instituicao_id
      ).length,

    total_pago_centavos: total,

    por_banco: Array.from(bancos.values()),
  };
}
