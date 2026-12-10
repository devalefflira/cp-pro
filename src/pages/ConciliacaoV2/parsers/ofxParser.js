const LIMITE_ARQUIVO = 25 * 1024 * 1024;

function extrairTag(texto, tag) {
  const regex = new RegExp(
    `<${tag}(?:\\s[^>]*)?>\\s*([^<\\r\\n]*)`,
    'i'
  );

  const valor = texto.match(regex)?.[1]?.trim() ?? '';

  return valor
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function extrairBlocos(texto, tag) {
  const regex = new RegExp(
    `<${tag}>\\s*([\\s\\S]*?)<\\/${tag}>`,
    'gi'
  );

  return Array.from(
    texto.matchAll(regex),
    item => item[1]
  );
}

function decodificar(buffer) {
  const bytes = new Uint8Array(buffer);

  if (
    bytes[0] === 0xff &&
    bytes[1] === 0xfe
  ) {
    return {
      texto: new TextDecoder('utf-16le').decode(bytes),
      encoding: 'UTF-16LE',
    };
  }

  if (
    bytes[0] === 0xfe &&
    bytes[1] === 0xff
  ) {
    return {
      texto: new TextDecoder('utf-16be').decode(bytes),
      encoding: 'UTF-16BE',
    };
  }

  const cabecalho = new TextDecoder(
    'windows-1252'
  ).decode(bytes.slice(0, 1024));

  const declaraUtf8 =
    /(?:ENCODING\s*[:=]\s*["']?UTF-8|CHARSET\s*:\s*UTF-8)/i
      .test(cabecalho);

  const declara1252 =
    /CHARSET\s*:\s*1252/i.test(cabecalho);

  if (declara1252 && !declaraUtf8) {
    return {
      texto: new TextDecoder(
        'windows-1252'
      ).decode(bytes),
      encoding: 'Windows-1252',
    };
  }

  try {
    return {
      texto: new TextDecoder(
        'utf-8',
        { fatal: true }
      ).decode(bytes),
      encoding: 'UTF-8',
    };
  } catch {
    if (declaraUtf8) {
      throw new Error(
        'Arquivo declara UTF-8, mas possui codificação inválida.'
      );
    }

    return {
      texto: new TextDecoder(
        'windows-1252'
      ).decode(bytes),
      encoding: 'Windows-1252',
    };
  }
}

export function converterDataOfx(valor) {
  const texto = String(valor ?? '').trim();

  const match = texto.match(
    /^(\d{4})(\d{2})(\d{2})/
  );

  if (!match) {
    throw new Error('Data OFX inválida.');
  }

  const [, ano, mes, dia] = match;

  const iso = `${ano}-${mes}-${dia}`;
  const data = new Date(`${iso}T00:00:00Z`);

  if (
    Number.isNaN(data.getTime()) ||
    data.toISOString().slice(0, 10) !== iso
  ) {
    throw new Error('Data bancária inexistente.');
  }

  return iso;
}

function dataOpcional(valor) {
  if (!valor) return null;

  try {
    return converterDataOfx(valor);
  } catch {
    return null;
  }
}

export function converterCentavos(valor) {
  let texto = String(valor ?? '')
    .trim()
    .replace(/\s/g, '');

  if (!texto) {
    throw new Error('Valor monetário ausente.');
  }

  // OFX com ponto ou vírgula decimal.
  // Não aceitar agrupadores de milhar ambíguos.

  if (!/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(texto)) {
    throw new Error(
      `Formato monetário inválido: ${texto}`
    );
  }

  texto = texto.replace(',', '.');

  const negativo = texto.startsWith('-');

  const [inteiro, decimal = ''] = texto
    .replace(/^[+-]/, '')
    .split('.');

  const centavos =
    BigInt(inteiro) * 100n +
    BigInt(decimal.padEnd(2, '0'));

  const resultado = negativo
    ? -centavos
    : centavos;

  if (
    resultado > BigInt(Number.MAX_SAFE_INTEGER) ||
    resultado < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    throw new Error('Valor monetário excede o limite seguro.');
  }

  return Number(resultado);
}

function somarCentavos(a, b) {
  const resultado = a + b;

  if (!Number.isSafeInteger(resultado)) {
    throw new Error('Total monetário excede o limite seguro.');
  }

  return resultado;
}

export function normalizarDescricao(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizarCodigoBanco(valor) {
  const texto = String(valor ?? '').trim();

  if (!/^\d{1,12}$/.test(texto)) {
    return null;
  }

  const codigo = texto.replace(/^0+(?=\d)/, '');

  if (codigo.length > 3 || Number(codigo) === 0) {
    return null;
  }

  return codigo.padStart(3, '0');
}

async function calcularSha256(buffer) {
  if (!globalThis.crypto?.subtle) {
    throw new Error(
      'SHA-256 indisponível. Utilize localhost ou HTTPS.'
    );
  }

  const hash = await crypto.subtle.digest(
    'SHA-256',
    buffer
  );

  return Array.from(
    new Uint8Array(hash),
    byte => byte.toString(16).padStart(2, '0')
  ).join('');
}

function extrairSaldo(bloco) {
  const saldo = extrairBlocos(
    bloco,
    'LEDGERBAL'
  )[0];

  if (!saldo) return null;

  const valor = extrairTag(saldo, 'BALAMT');

  if (!valor) return null;

  try {
    return {
      valor_centavos: converterCentavos(valor),
      data: dataOpcional(
        extrairTag(saldo, 'DTASOF')
      ),
      origem: 'ledgerbal_ofx',
    };
  } catch {
    return null;
  }
}

function processarExtrato(bloco, indice) {
  const conta = extrairBlocos(
    bloco,
    'BANKACCTFROM'
  )[0] ?? '';

  const lista = extrairBlocos(
    bloco,
    'BANKTRANLIST'
  )[0];

  if (lista == null) {
    throw new Error(
      'Lista de movimentações bancárias não encontrada.'
    );
  }

  const codigoOriginal = extrairTag(
    conta,
    'BANKID'
  );

  const moeda = extrairTag(
    bloco,
    'CURDEF'
  ).toUpperCase();

  const registros = [];
  const rejeitados = [];
  const alertas = [];
  const fitids = new Map();

  const transacoes = extrairBlocos(
    lista,
    'STMTTRN'
  );

  const quantidadeDeclarada =
    (lista.match(/<STMTTRN>/gi) ?? []).length;

  if (
    quantidadeDeclarada !== transacoes.length
  ) {
    throw new Error(
      'Arquivo OFX possui blocos de transação incompletos.'
    );
  }

  for (const [posicao, transacao] of transacoes.entries()) {
    try {
      const dataOriginal = extrairTag(
        transacao,
        'DTPOSTED'
      );

      const valorCentavos = converterCentavos(
        extrairTag(transacao, 'TRNAMT')
      );

      const nome = extrairTag(
        transacao,
        'NAME'
      );

      const memo = extrairTag(
        transacao,
        'MEMO'
      );

      const descricao = [nome, memo]
        .filter(Boolean)
        .filter((item, i, itens) =>
          itens.indexOf(item) === i
        )
        .join(' | ');

      const fitid = extrairTag(
        transacao,
        'FITID'
      );

      if (fitid) {
        fitids.set(
          fitid,
          (fitids.get(fitid) ?? 0) + 1
        );
      }

      registros.push({
        indice_registro: posicao + 1,
        bloco_extrato: indice + 1,

        data_transacao: converterDataOfx(
          dataOriginal
        ),

        data_hora_original: dataOriginal,

        valor_centavos: valorCentavos,

        natureza:
          valorCentavos > 0
            ? 'entrada'
            : valorCentavos < 0
              ? 'saida'
              : 'informativo',

        tipo_transacao_ofx: extrairTag(
          transacao,
          'TRNTYPE'
        ) || null,

        fitid: fitid || null,

        checknum: extrairTag(
          transacao,
          'CHECKNUM'
        ) || null,

        refnum: extrairTag(
          transacao,
          'REFNUM'
        ) || null,

        payeeid: extrairTag(
          transacao,
          'PAYEEID'
        ) || null,

        nome_original: nome || null,
        memo_original: memo || null,

        descricao_original: descricao,

        descricao_normalizada:
          normalizarDescricao(descricao),

        dados_originais: transacao,
      });

    } catch (error) {
      rejeitados.push({
        indice_registro: posicao + 1,
        motivo: error.message,
        dados_originais: transacao,
      });
    }
  }

  const fitidsRepetidos = Array.from(
    fitids.entries()
  ).filter(([, quantidade]) => quantidade > 1);

  const datas = registros
    .map(item => item.data_transacao)
    .sort();

  const periodoDeclarado = {
    inicio: dataOpcional(
      extrairTag(lista, 'DTSTART')
    ),
    fim: dataOpcional(
      extrairTag(lista, 'DTEND')
    ),
  };

  const periodoDetectado = {
    inicio: datas[0] ?? null,
    fim: datas.at(-1) ?? null,
  };

  if (fitidsRepetidos.length) {
    alertas.push(
      `${fitidsRepetidos.length} identificador(es) FITID repetido(s). Nenhuma movimentação foi excluída.`
    );
  }

  if (!moeda) {
    alertas.push(
      'O arquivo não informa a moeda do extrato.'
    );
  }

  if (
    periodoDeclarado.inicio &&
    periodoDetectado.inicio &&
    periodoDetectado.inicio < periodoDeclarado.inicio
  ) {
    alertas.push(
      'Existem movimentações anteriores ao período declarado no arquivo.'
    );
  }

  if (
    periodoDeclarado.fim &&
    periodoDetectado.fim &&
    periodoDetectado.fim > periodoDeclarado.fim
  ) {
    alertas.push(
      'Existem movimentações posteriores ao período declarado no arquivo.'
    );
  }

  return {
    indice: indice + 1,

    codigo_banco_original:
      codigoOriginal || null,

    codigo_banco: normalizarCodigoBanco(
      codigoOriginal
    ),

    agencia_original:
      extrairTag(conta, 'BRANCHID') || null,

    conta_original:
      extrairTag(conta, 'ACCTID') || null,

    tipo_conta_original:
      extrairTag(conta, 'ACCTTYPE') || null,

    moeda: moeda || null,

    periodo_declarado: periodoDeclarado,
    periodo_detectado: periodoDetectado,

    saldo_final_informado: extrairSaldo(bloco),

    quantidade_total: transacoes.length,

    fitids_repetidos: fitidsRepetidos.length,

    registros,
    rejeitados,
    alertas,
  };
}

export async function lerArquivoOfx(arquivo) {
  if (!arquivo) {
    throw new Error('Selecione um arquivo OFX.');
  }

  if (!/\.ofx$/i.test(arquivo.name)) {
    throw new Error('Extensão de arquivo inválida.');
  }

  if (
    arquivo.size === 0 ||
    arquivo.size > LIMITE_ARQUIVO
  ) {
    throw new Error(
      'Arquivo vazio ou superior a 25 MB.'
    );
  }

  const buffer = await arquivo.arrayBuffer();

  const {
    texto,
    encoding,
  } = decodificar(buffer);

  if (
    !/<OFX>/i.test(texto) ||
    !/<\/OFX>/i.test(texto)
  ) {
    throw new Error('Estrutura OFX inválida ou incompleta.');
  }

  const blocos = extrairBlocos(
    texto,
    'STMTRS'
  );

  if (!blocos.length) {
    throw new Error(
      'Nenhum extrato de conta bancária foi localizado.'
    );
  }

  const extratos = blocos.map(
    processarExtrato
  );

  return {
    nome_arquivo: arquivo.name,
    tamanho_bytes: arquivo.size,

    hash_sha256: await calcularSha256(buffer),

    encoding,

    quantidade_extratos: extratos.length,

    extratos,
  };
}

export function resumirExtrato(
  extrato,
  inicio,
  fim
) {
  if (!inicio || !fim || inicio > fim) {
    throw new Error('Período inválido.');
  }

  const registros = [];
  const foraPeriodo = [];

  let creditos = 0;
  let debitos = 0;
  let informativos = 0;

  for (const item of extrato.registros) {
    if (
      item.data_transacao < inicio ||
      item.data_transacao > fim
    ) {
      foraPeriodo.push(item);
      continue;
    }

    registros.push(item);

    if (item.valor_centavos > 0) {
      creditos = somarCentavos(
        creditos,
        item.valor_centavos
      );
    } else if (item.valor_centavos < 0) {
      debitos = somarCentavos(
        debitos,
        -item.valor_centavos
      );
    } else {
      informativos += 1;
    }
  }

  return {
    registros,

    quantidade_total:
      extrato.quantidade_total,

    quantidade_no_periodo:
      registros.length,

    quantidade_fora_periodo:
      foraPeriodo.length,

    quantidade_rejeitados:
      extrato.rejeitados.length,

    quantidade_informativos:
      informativos,

    total_creditos_centavos: creditos,
    total_debitos_centavos: debitos,

    movimento_liquido_centavos:
      somarCentavos(creditos, -debitos),
  };
}
