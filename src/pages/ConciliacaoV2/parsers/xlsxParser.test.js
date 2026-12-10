import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as XLSX from 'xlsx';

import {
  normalizarCabecalho,
  sugerirMapeamento,
  converterDataExcel,
  converterValorXlsx,
  identificarBanco,
  lerArquivoXlsx,
  analisarAba,
  processarTitulos,
  resumirTitulos,
} from './xlsxParser.js';

const bancos = [
  {
    id: 'bradesco',
    codigo_compe: '237',
    nome: 'Banco Bradesco',
    ativo: true,
  },
  {
    id: 'santander',
    codigo_compe: '033',
    nome: 'Banco Santander',
    ativo: true,
  },
  {
    id: 'sicoob',
    codigo_compe: '756',
    nome: 'Sicoob',
    ativo: true,
  },
];

test('Normalização de cabeçalhos', () => {
  assert.equal(
    normalizarCabecalho('Data_Pagamento'),
    'DATAPAGAMENTO'
  );

  assert.equal(
    normalizarCabecalho('Razão Social'),
    'RAZAOSOCIAL'
  );
});

test('Mapeamento simplificado', () => {
  const mapa = sugerirMapeamento([
    'Fornecedor',
    'CNPJ',
    'Data_Pagamento',
    'Valor_Pago',
    'Banco',
  ]);

  assert.equal(mapa.fornecedor_nome, 0);
  assert.equal(mapa.documento_fornecedor, 1);
  assert.equal(mapa.data_pagamento, 2);
  assert.equal(mapa.valor_pago, 3);
  assert.equal(mapa.nome_banco_origem, 4);
});

test('Colunas ambíguas não são atribuídas', () => {
  const mapa = sugerirMapeamento([
    'Valor Pago',
    'Valor_Pago',
  ]);

  assert.equal(
    mapa.valor_pago,
    undefined
  );
});

test('Datas brasileiras e ISO', () => {
  assert.equal(
    converterDataExcel('31/07/2026'),
    '2026-07-31'
  );

  assert.equal(
    converterDataExcel('2026-07-31'),
    '2026-07-31'
  );

  assert.throws(
    () => converterDataExcel('31/02/2026')
  );
});

test('Datas seriais do Excel', () => {
  assert.equal(
    converterDataExcel(25569),
    '1970-01-01'
  );

  assert.equal(
    converterDataExcel(0, true),
    '1904-01-01'
  );

  assert.throws(
    () => converterDataExcel(60)
  );
});

test('Valores monetários', () => {
  assert.equal(
    converterValorXlsx('R$ 1.234,56'),
    123456
  );

  assert.equal(
    converterValorXlsx(1234.56),
    123456
  );

  assert.equal(
    converterValorXlsx('0,10'),
    10
  );

  assert.equal(
    converterValorXlsx(''),
    null
  );

  assert.throws(
    () => converterValorXlsx(12.345)
  );
});

test('Identificação das instituições', () => {
  assert.equal(
    identificarBanco(
      'BRADESCO', null, bancos
    )?.id,
    'bradesco'
  );

  assert.equal(
    identificarBanco(
      null, '33', bancos
    )?.id,
    'santander'
  );

  assert.equal(
    identificarBanco(
      'BANCOOB', null, bancos
    )?.id,
    'sicoob'
  );

  assert.equal(
    identificarBanco(
      'Desconhecido', null, bancos
    ),
    null
  );
});

test('Divergência entre nome e código', () => {
  assert.equal(
    identificarBanco(
      'BRADESCO', '033', bancos
    ),
    null
  );
});

async function criarArquivo(
  nomeAba = 'import'
) {
  const planilha = XLSX.utils.aoa_to_sheet([
    [
      'Fornecedor',
      'CNPJ',
      'Nota_Fiscal',
      'Parcela',
      'Data_Pagamento',
      'Valor_Pago',
      'Banco',
    ],
    [
      'Fornecedor A',
      '00123456000199',
      '000123',
      '1/2',
      '10/07/2026',
      100.10,
      'BRADESCO',
    ],
    [
      'Fornecedor B',
      '00987654000199',
      '000456',
      '2/2',
      '11/07/2026',
      200.20,
      'SICOOB',
    ],
    [
      'Fornecedor C',
      null,
      null,
      null,
      '12/07/2026',
      300.30,
      'BANCO DESCONHECIDO',
    ],
    [
      'Fornecedor D',
      null,
      null,
      null,
      '01/08/2026',
      400.40,
      'BRADESCO',
    ],
    [
      'Fornecedor E',
      null,
      null,
      null,
      '13/07/2026',
      -1,
      'BRADESCO',
    ],
  ]);

  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    planilha,
    nomeAba
  );

  const bytes = XLSX.write(
    workbook,
    {
      type: 'array',
      bookType: 'xlsx',
    }
  );

  return lerArquivoXlsx(
    new File([bytes], 'teste.xlsx')
  );
}

test('Leitura XLSX e preservação de identificadores', async () => {
  const arquivo = await criarArquivo();

  assert.equal(
    arquivo.hash_sha256.length,
    64
  );

  const aba = analisarAba(
    arquivo,
    'import',
    1
  );

  assert.equal(
    aba.layout,
    'titulos_simplificado_xlsx'
  );

  const resultado = processarTitulos({
    arquivo,
    aba,
    mapa: aba.mapa,
    instituicoes: bancos,
  });

  assert.equal(resultado.registros.length, 4);
  assert.equal(resultado.rejeitados.length, 1);

  assert.equal(
    resultado.registros[0].documento_fornecedor,
    '00123456000199'
  );

  assert.equal(
    resultado.registros[0].nota_fiscal,
    '000123'
  );

  assert.equal(
    resultado.registros[0].parcela,
    '1/2'
  );
});

test('Resumo financeiro e período', async () => {
  const arquivo = await criarArquivo();

  const aba = analisarAba(
    arquivo,
    'import'
  );

  const resultado = processarTitulos({
    arquivo,
    aba,
    mapa: aba.mapa,
    instituicoes: bancos,
  });

  const resumo = resumirTitulos(
    resultado,
    '2026-07-01',
    '2026-07-31'
  );

  assert.equal(resumo.quantidade_total, 5);
  assert.equal(resumo.quantidade_no_periodo, 3);
  assert.equal(resumo.quantidade_fora_periodo, 1);
  assert.equal(resumo.quantidade_rejeitados, 1);
  assert.equal(resumo.quantidade_banco_pendente, 1);
  assert.equal(resumo.total_pago_centavos, 60060);
});

test('Reconhecimento da aba ERP R18', async () => {
  const arquivo = await criarArquivo(
    'ExportExcelR18'
  );

  const aba = analisarAba(
    arquivo,
    'ExportExcelR18'
  );

  assert.equal(
    aba.layout,
    'titulos_erp_r18_xlsx'
  );
});

test('Mapeamento obrigatório ausente', async () => {
  const arquivo = await criarArquivo();

  const aba = analisarAba(
    arquivo,
    'import'
  );

  assert.throws(
    () => processarTitulos({
      arquivo,
      aba,
      mapa: {},
      instituicoes: bancos,
    })
  );
});

test('Registros semelhantes são preservados', async () => {
  const arquivo = await criarArquivo();

  const planilha =
    arquivo.workbook.Sheets.import;

  XLSX.utils.sheet_add_aoa(
    planilha,
    [[
      'Fornecedor A',
      '00123456000199',
      '000123',
      '1/2',
      '10/07/2026',
      100.10,
      'BRADESCO',
    ]],
    { origin: -1 }
  );

  const aba = analisarAba(
    arquivo,
    'import'
  );

  const resultado = processarTitulos({
    arquivo,
    aba,
    mapa: aba.mapa,
    instituicoes: bancos,
  });

  assert.equal(
    resultado.registros.filter(
      item =>
        item.fornecedor_nome === 'Fornecedor A'
    ).length,
    2
  );
});
