import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  converterCentavos,
  converterDataOfx,
  normalizarDescricao,
  normalizarCodigoBanco,
  lerArquivoOfx,
  resumirExtrato,
} from './ofxParser.js';

test('Valores decimais e sinais', () => {
  assert.equal(converterCentavos('-1234,56'), -123456);
  assert.equal(converterCentavos('1234.56'), 123456);
  assert.equal(converterCentavos('0.10'), 10);
  assert.equal(converterCentavos('0.20'), 20);
  assert.equal(converterCentavos('0'), 0);
});

test('Valores inválidos', () => {
  for (const valor of [
    '',
    'NaN',
    '1.234,56',
    '1.234',
    '1e5',
    '999999999999999999999',
  ]) {
    assert.throws(() => converterCentavos(valor));
  }
});

test('Datas OFX', () => {
  assert.equal(
    converterDataOfx('20260710120000[-3:BRT]'),
    '2026-07-10'
  );

  assert.throws(
    () => converterDataOfx('20260230')
  );
});

test('Normalização textual', () => {
  assert.equal(
    normalizarDescricao('  Pagamento  eletrônico '),
    'PAGAMENTO ELETRONICO'
  );
});

const conteudo = `
OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>634
<ACCTID>000123
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260701
<DTEND>20260731
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260710
<TRNAMT>-100,10
<FITID>REPETIDO
<MEMO>PAGAMENTO
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260711
<TRNAMT>-200.20
<FITID>REPETIDO
<MEMO>OUTRO PAGAMENTO
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260712
<TRNAMT>500.50
<FITID>CREDITO
<MEMO>RECEBIMENTO
</STMTTRN>
<STMTTRN>
<TRNTYPE>OTHER
<DTPOSTED>20260712
<TRNAMT>0
<FITID>ZERO
<MEMO>INFORMATIVO
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260801
<TRNAMT>1000.00
<FITID>FORA
<MEMO>FORA PERIODO
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>1200.20
<DTASOF>20260801
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

test('OFX SGML, valores e FITIDs repetidos', async () => {
  const arquivo = new File(
    [conteudo],
    'tribanco_teste.ofx'
  );

  const resultado = await lerArquivoOfx(arquivo);
  const extrato = resultado.extratos[0];

  assert.equal(resultado.hash_sha256.length, 64);
  assert.equal(extrato.codigo_banco, '634');
  assert.equal(extrato.conta_original, '000123');
  assert.equal(extrato.registros.length, 5);
  assert.equal(extrato.fitids_repetidos, 1);
  assert.equal(extrato.rejeitados.length, 0);

  const resumo = resumirExtrato(
    extrato,
    '2026-07-01',
    '2026-07-31'
  );

  assert.equal(resumo.quantidade_no_periodo, 4);
  assert.equal(resumo.quantidade_fora_periodo, 1);
  assert.equal(resumo.quantidade_informativos, 1);

  assert.equal(resumo.total_creditos_centavos, 50050);
  assert.equal(resumo.total_debitos_centavos, 30030);
  assert.equal(resumo.movimento_liquido_centavos, 20020);
});

test('OFX com tags fechadas', async () => {
  const xml = conteudo.replace(
    /<([A-Z]+)>([^<\r\n]+)(?=\r?\n)/g,
    '<$1>$2</$1>'
  );

  const arquivo = new File(
    [xml],
    'teste_xml.ofx'
  );

  const resultado = await lerArquivoOfx(arquivo);

  assert.equal(
    resultado.extratos[0].registros.length,
    5
  );
});

test('Arquivo estruturalmente inválido', async () => {
  await assert.rejects(
    lerArquivoOfx(
      new File(['INVALIDO'], 'teste.ofx')
    )
  );
});

test('Transação incompleta', async () => {
  const incompleto = conteudo.replace(
    '</STMTTRN>',
    ''
  );

  await assert.rejects(
    lerArquivoOfx(
      new File([incompleto], 'teste.ofx')
    )
  );
});

test('Data inválida gera rejeição individual', async () => {
  const invalido = conteudo.replace(
    '<DTPOSTED>20260710',
    '<DTPOSTED>20260230'
  );

  const resultado = await lerArquivoOfx(
    new File([invalido], 'teste.ofx')
  );

  assert.equal(
    resultado.extratos[0].rejeitados.length,
    1
  );
});


test('Normalização de códigos COMPE com zeros adicionais', () => {
  assert.equal(normalizarCodigoBanco('0237'), '237');
  assert.equal(normalizarCodigoBanco('237'), '237');
  assert.equal(normalizarCodigoBanco('0033'), '033');
  assert.equal(normalizarCodigoBanco('33'), '033');
  assert.equal(normalizarCodigoBanco('0756'), '756');
  assert.equal(normalizarCodigoBanco('0634'), '634');
});

test('Códigos bancários inválidos não são truncados', () => {
  assert.equal(normalizarCodigoBanco('1234'), null);
  assert.equal(normalizarCodigoBanco('0000'), null);
  assert.equal(normalizarCodigoBanco('ABC'), null);
  assert.equal(normalizarCodigoBanco(''), null);
});
