import * as XLSX from 'xlsx';

export const limiteImportacao = 1000;

export const tiposImportacao = {
  fornecedores: { rotulo: 'Fornecedor', obrigatorias: ['nome'], opcionais: ['cpf_cnpj'] },
  tipos_documento: { rotulo: 'Tipo de Documento', obrigatorias: ['descricao'], opcionais: [] },
  razoes: { rotulo: 'Razão', obrigatorias: ['nome'], opcionais: [] },
  bancos: { rotulo: 'Banco', obrigatorias: ['nome'], opcionais: [] },
  parcelas: { rotulo: 'Parcelas', obrigatorias: ['descricao'], opcionais: [] },
  lancamentos: {
    rotulo: 'Lançamentos',
    obrigatorias: [
      'data_vencimento', 'fornecedor', 'tipo_documento', 'numero_documento', 'nota_fiscal',
      'parcela', 'razao', 'banco', 'status', 'valor',
    ],
    opcionais: ['observacao', 'cpf_cnpj', 'data_pagamento', 'valor_pago'],
  },
};

const identificadores = ['numero_documento', 'nota_fiscal', 'cpf_cnpj', 'parcela'];

const alternativas = {
  cpfcnpj: 'cpf_cnpj',
  fornecedor_prestador: 'fornecedor',
  tipo_de_documento: 'tipo_documento',
  n_documento: 'numero_documento',
  no_documento: 'numero_documento',
  n_do_documento: 'numero_documento',
  numero_do_documento: 'numero_documento',
  nf: 'nota_fiscal',
  data_do_vencimento: 'data_vencimento',
  vencimento: 'data_vencimento',
  razao_centro_de_custo: 'razao',
  valor_r: 'valor',
};

function cabecalho(valor) {
  const chave = String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return alternativas[chave] ?? chave;
}

function dataISO(valor, sistema1904) {
  let ano, mes, dia;
  if (typeof valor === 'number') {
    if (Number.isInteger(valor) && valor >= 0 && (sistema1904 || valor !== 60)) {
      // No calendário de 1900, o Excel reserva o serial 60 para um dia inexistente.
      const base = sistema1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
      const dias = !sistema1904 && valor > 60 ? valor - 1 : valor;
      const data = new Date(base + dias * 86400000);
      ano = data.getUTCFullYear();
      mes = data.getUTCMonth() + 1;
      dia = data.getUTCDate();
    }
  } else {
    const texto = String(valor).trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
    const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
    if (iso) [ano, mes, dia] = iso.slice(1).map(Number);
    else if (br) [dia, mes, ano] = br.slice(1).map(Number);
  }

  if (!ano || ano < 100 || ano > 9999) throw new Error('Informe uma data válida (DD/MM/AAAA ou AAAA-MM-DD).');
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (data.getUTCDate() !== dia || data.getUTCMonth() !== mes - 1 || data.getUTCFullYear() !== ano) {
    throw new Error('Informe uma data válida (DD/MM/AAAA ou AAAA-MM-DD).');
  }
  return data.toISOString().slice(0, 10);
}

function valorDecimal(valor) {
  if (typeof valor === 'number') {
    if (Number.isFinite(valor) && Math.abs(valor - Number(valor.toFixed(2))) < 0.000001) return valor.toFixed(2);
    throw new Error('Informe um valor válido com até duas casas decimais.');
  }

  const texto = String(valor).trim().replace(/^R\$\s*/i, '');
  if (/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(texto)) {
    return texto.replaceAll('.', '').replace(',', '.');
  }
  if (/^-?\d+\.\d{1,2}$/.test(texto)) return texto;
  throw new Error('Informe um valor válido com até duas casas decimais.');
}

export function baixarModelo(tipo) {
  const { obrigatorias, opcionais } = tiposImportacao[tipo];
  const colunas = [...obrigatorias, ...opcionais];
  const livro = XLSX.utils.book_new();
  const planilha = XLSX.utils.aoa_to_sheet([colunas]);
  planilha['!cols'] = colunas.map(nome => ({ wch: Math.max(18, nome.length + 4) }));
  colunas.forEach((nome, coluna) => {
    if (!identificadores.includes(nome) && !(tipo === 'parcelas' && nome === 'descricao')) return;
    for (let linha = 1; linha <= limiteImportacao; linha += 1) {
      const celula = XLSX.utils.encode_cell({ c: coluna, r: linha });
      planilha[celula] = { t: 's', v: '', z: '@' };
    }
  });
  planilha['!ref'] = XLSX.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: colunas.length - 1, r: limiteImportacao } });
  XLSX.utils.book_append_sheet(livro, planilha, 'Importação');
  XLSX.writeFile(livro, `cp-pro-modelo-${tipo}.xlsx`, { compression: true });
}

export async function lerPlanilha(arquivo, tipo) {
  if (!/\.(xlsx|xls|csv)$/i.test(arquivo.name)) throw new Error('Selecione um arquivo XLSX, XLS ou CSV.');
  if (arquivo.size > 5 * 1024 * 1024) throw new Error('O arquivo deve ter no máximo 5 MB.');
  const buffer = await arquivo.arrayBuffer();
  const csv = /\.csv$/i.test(arquivo.name);
  const origem = csv ? new TextDecoder('utf-8', { fatal: true }).decode(buffer) : buffer;
  const livro = XLSX.read(origem, { type: csv ? 'string' : 'array', raw: true, cellFormula: true });
  const planilha = livro.Sheets[livro.SheetNames[0]];
  if (!planilha?.['!ref']) throw new Error('A primeira aba da planilha está vazia.');
  const faixa = XLSX.utils.decode_range(planilha['!ref']);
  if (faixa.e.r > 20000 || faixa.e.c > 255) throw new Error('Use uma planilha com somente as colunas e linhas do lote.');
  const linhasPlanilha = XLSX.utils.sheet_to_json(planilha, { header: 1, raw: true, defval: '', blankrows: true });
  const linhas = linhasPlanilha.map((valores, indice) => ({
    valores, indice, linha: faixa.s.r + indice + 1,
  })).filter(({ valores }) => valores.some(valor => String(valor).trim() !== ''));
  const primeira = linhas.shift();
  if (!primeira || !linhas.length) throw new Error('Inclua pelo menos uma linha abaixo do cabeçalho.');
  if (linhas.length > limiteImportacao) throw new Error('Divida a planilha em lotes de até 1.000 linhas.');

  const { obrigatorias, opcionais } = tiposImportacao[tipo];
  const aceitas = [...obrigatorias, ...opcionais];
  const colunas = primeira.valores.map(cabecalho);
  const ausentes = obrigatorias.filter(coluna => !colunas.includes(coluna));
  if (ausentes.length) throw new Error(`Colunas obrigatórias ausentes: ${ausentes.join(', ')}.`);
  const repetidas = aceitas.filter(coluna => colunas.indexOf(coluna) !== colunas.lastIndexOf(coluna));
  if (repetidas.length) throw new Error(`Colunas repetidas: ${repetidas.join(', ')}.`);

  const registros = [];
  const erros = [];
  const resumos = {};
  for (const { valores, indice, linha } of linhas) {
    const registro = { linha };
    const mensagens = [];
    colunas.forEach((coluna, posicao) => {
      if (!aceitas.includes(coluna)) return;
      const celula = planilha[XLSX.utils.encode_cell({ r: faixa.s.r + indice, c: faixa.s.c + posicao })];
      const valor = valores[posicao] ?? '';
      try {
        if (celula?.f || celula?.F) throw new Error('Substitua a fórmula pelo valor.');
        if (!String(valor).trim()) return;
        if (['data_vencimento', 'data_pagamento'].includes(coluna)) {
          registro[coluna] = dataISO(valor, livro.Workbook?.WBProps?.date1904);
        } else if (['valor', 'valor_pago'].includes(coluna)) {
          registro[coluna] = valorDecimal(valor);
        } else if (identificadores.includes(coluna) && typeof valor === 'number') {
          if (!Number.isSafeInteger(valor) || valor < 0) throw new Error('Formate o identificador como Texto.');
          if (coluna === 'parcela' && celula?.w !== String(valor)) {
            throw new Error('Formate a parcela como Texto para preservar o rótulo.');
          }
          registro[coluna] = /^\d+$/.test(celula?.w ?? '') ? celula.w : String(valor);
        } else registro[coluna] = String(valor).trim();
      } catch (erro) {
        mensagens.push(`${coluna}: ${erro.message}`);
      }
    });
    resumos[linha] = tipo === 'lancamentos'
      ? [registro.fornecedor || registro.cpf_cnpj, registro.numero_documento, registro.valor].filter(Boolean).join(' · ')
      : registro.nome || registro.descricao;
    if (mensagens.length) erros.push({ linha, status: 'erro', mensagem: mensagens.join(' ') });
    else registros.push(registro);
  }
  return { registros, erros, resumos };
}
