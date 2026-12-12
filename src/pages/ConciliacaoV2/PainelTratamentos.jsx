import ModalOperacional from './ModalOperacional';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ClipboardCheck,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  X,
  RefreshCw,
  Loader2,
  AlertCircle,
  Search,
  FileCheck,
  ChevronLeft,
  ChevronRight,
  Landmark,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';
import HistoricoTratamentos from './HistoricoTratamentos';
import ValidacaoColetivaTratamentos from './ValidacaoColetivaTratamentos';

const PAGINA = 20;
const LOTE = 250;

const FILTROS = {
  busca: '',
  natureza: '',
  categoria: '',
  subcategoria: '',
  tratamento: '',
  situacao: '',
};

const SITUACOES = {
  pendente: 'Pendente',
  validado: 'Validado',
  revogado: 'Revogado',
  desatualizado: 'Desatualizado',
};

const TRATAMENTOS = {
  despesa_bancaria: 'Despesa bancária',
  titulos_pagos: 'Títulos pagos',
  receita: 'Receita',
  transferencia_interna: 'Transferência interna',
  manual: 'Conferência manual',
  informativo: 'Informativo',
};

const moeda = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const dataBR = valor =>
  valor
    ? String(valor).slice(0, 10)
        .split('-').reverse().join('/')
    : '—';

const campo = `
  w-full rounded-lg border border-slate-300
  bg-white px-3 py-2.5 text-sm
`;

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-4 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

const nomeTratamento = valor =>
  TRATAMENTOS[valor] ||
  String(valor ?? 'Não definido')
    .replaceAll('_', ' ');

function centavos(valor) {

  const bruto = String(valor ?? '');

  if (!/^-?\d+(\.\d{1,2})?$/.test(bruto)) {
    throw new Error('Valor monetário inválido.');
  }

  const negativo = bruto.startsWith('-');
  const [inteiro, decimal = ''] =
    bruto.replace(/^-/, '').split('.');

  const total =
    Number(inteiro) * 100 +
    Number(decimal.padEnd(2, '0'));

  if (!Number.isSafeInteger(total)) {
    throw new Error(
      'Valor fora do limite de precisão.'
    );
  }

  return negativo ? -total : total;
}


// =================================================
// 01. CONSULTAS PAGINADAS
// =================================================

async function consultarTodos(
  tabela,
  campos,
  aplicarFiltros,
  vigente
) {

  const registros = [];
  let cursor = null;

  while (true) {

    if (!vigente()) {
      throw new Error('Consulta interrompida.');
    }

    let consulta = aplicarFiltros(
      supabase.from(tabela).select(campos)
    );

    if (cursor) {
      consulta = consulta.gt('id', cursor);
    }

    const { data, error } = await consulta
      .order('id', { ascending: true })
      .limit(LOTE);

    if (error) throw error;

    const itens = data ?? [];

    registros.push(...itens);

    if (itens.length < LOTE) break;

    const proximo = itens[itens.length - 1]?.id;

    if (!proximo || proximo === cursor) {
      throw new Error(
        'Falha na paginação dos registros.'
      );
    }

    cursor = proximo;

  }

  return registros;

}


async function consultarHistorico(sessao, vigente) {

  const eventos = [];
  const ids = new Set();
  const limite = 500;

  let offset = 0;

  while (true) {

    if (!vigente()) {
      throw new Error('Consulta interrompida.');
    }

    const { data, error } = await supabase.rpc(
      'cppro_cb_historico_tratamentos',
      {
        p_sessao_id: sessao.id,
        p_extrato_id: null,
        p_limite: limite,
        p_offset: offset,
      }
    );

    if (error) throw error;

    if (
      data?.status !== 'sucesso' ||
      data.sessao_id !== sessao.id ||
      !Array.isArray(data.resultados) ||
      data.quantidade !== data.resultados.length ||
      data.offset !== offset
    ) {
      throw new Error(
        'Contrato do histórico incompatível.'
      );
    }

    for (const evento of data.resultados) {

      if (
        !evento.id ||
        ids.has(evento.id) ||
        evento.empresa_id !== sessao.empresa_id ||
        evento.sessao_id !== sessao.id ||
        !evento.extrato_transacao_id ||
        !['validar', 'revogar'].includes(evento.acao)
      ) {
        throw new Error(
          'Histórico inconsistente. Atualize a consulta.'
        );
      }

      ids.add(evento.id);
      eventos.push(evento);

    }

    if (data.resultados.length < limite) break;

    offset += data.resultados.length;

  }

  return eventos;

}


// =================================================
// 02. COMPARACAO DAS EVIDENCIAS
// =================================================

// Preservar a precisao de microssegundos.
// Date do JavaScript trabalha com milissegundos,
// por isso nao deve ser usado nesta comparacao.

function timestampNormalizado(valor) {

  if (valor === null || valor === undefined) {
    return null;
  }

  return String(valor)
    .replace(' ', 'T')
    .replace(/\+00:00$/, 'Z')
    .replace(/\+00$/, 'Z')
    .replace(
      /(\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/,
      (_, base, fracao) =>
        base + '.' +
        String(fracao || '').padEnd(6, '0') +
        'Z'
    );

}


function construirSnapshot(
  extrato,
  categoria,
  subcategoria
) {

  return {
    extrato_id: extrato.id,

    conta_bancaria_id:
      extrato.conta_bancaria_id,

    data_transacao:
      extrato.data_transacao,

    valor: extrato.valor,

    moeda: extrato.moeda,

    natureza: extrato.natureza,

    descricao: extrato.descricao_original,

    categoria_id: extrato.categoria_id,

    subcategoria_id: extrato.subcategoria_id,

    status_identificacao:
      extrato.status_identificacao,

    status_classificacao:
      extrato.status_classificacao,

    chave_identidade:
      extrato.chave_identidade,

    tratamento: subcategoria.tratamento,

    exige_documentacao:
      subcategoria.exige_documentacao,

    exige_justificativa:
      subcategoria.exige_justificativa,

    categoria_ativa:
      categoria.ativo,

    subcategoria_ativa:
      subcategoria.ativo,

    ativo: extrato.ativo,

    atualizado_em:
      extrato.atualizado_em,
  };

}


function snapshotsIguais(anterior, atual) {

  if (
    !anterior ||
    typeof anterior !== 'object' ||
    Array.isArray(anterior)
  ) return false;

  const chaves = Object.keys(atual);

  if (
    Object.keys(anterior).length !== chaves.length
  ) return false;

  try {

    return chaves.every(chave => {

      if (
        !Object.prototype.hasOwnProperty.call(
          anterior, chave
        )
      ) return false;

      if (chave === 'valor') {

        return (
          centavos(anterior[chave]) ===
          centavos(atual[chave])
        );

      }

      if (chave === 'atualizado_em') {

        return (
          timestampNormalizado(anterior[chave]) ===
          timestampNormalizado(atual[chave])
        );

      }

      return anterior[chave] === atual[chave];

    });

  } catch {

    return false;

  }

}


function obterSituacao(
  evento,
  extrato,
  categoria,
  subcategoria
) {

  if (!evento) return 'pendente';

  if (evento.acao === 'revogar') {
    return 'revogado';
  }

  const snapshot = construirSnapshot(
    extrato,
    categoria,
    subcategoria
  );

  return snapshotsIguais(
    evento.estado_registro,
    snapshot
  )
    ? 'validado'
    : 'desatualizado';

}


// =================================================
// 03. CARREGAR PAINEL
// =================================================

async function carregarPainel(sessao, vigente) {

  const escopo = consulta => consulta

    .eq('empresa_id', sessao.empresa_id)

    .eq('instituicao_id', sessao.instituicao_id)

    .eq(
      'conta_bancaria_id',
      sessao.conta_bancaria_id
    )

    .eq('moeda', sessao.moeda)

    .eq('ativo', true)

    .gte('data_transacao', sessao.periodo_inicio)

    .lte('data_transacao', sessao.periodo_fim);


  const filtrarEmpresa = consulta => consulta

    .eq('empresa_id', sessao.empresa_id);


  const [
    extratos,
    categorias,
    subcategorias,
    eventos,
    prevalidacao,
  ] = await Promise.all([

    consultarTodos(
      'cb_extrato_transacoes',
      `
        id,empresa_id,instituicao_id,
        conta_bancaria_id,data_transacao,
        moeda,natureza,valor,descricao_original,
        categoria_id,subcategoria_id,
        status_identificacao,status_classificacao,
        chave_identidade,ativo,atualizado_em
      `,
      escopo,
      vigente
    ),

    consultarTodos(
      'cb_categorias',
      'id,empresa_id,codigo,nome,ativo',
      filtrarEmpresa,
      vigente
    ),

    consultarTodos(
      'cb_subcategorias',
      `
        id,empresa_id,categoria_id,codigo,nome,
        ativo,tratamento,exige_documentacao,
        exige_justificativa
      `,
      filtrarEmpresa,
      vigente
    ),

    consultarHistorico(sessao, vigente),

    supabase.rpc(
      'cppro_cb_prevalidar_encerramento',
      { p_sessao_id: sessao.id }
    ),

  ]);

  if (prevalidacao.error) {
    throw prevalidacao.error;
  }

  const diagnostico = prevalidacao.data;

  if (
    diagnostico?.status !== 'sucesso' ||
    diagnostico.empresa_id !== sessao.empresa_id ||
    diagnostico.sessao_id !== sessao.id ||
    String(diagnostico.versao_sessao) !==
      String(sessao.versao)
  ) {
    throw new Error(
      'Sessão desatualizada. Atualize o painel.'
    );
  }


  const mapaCategorias = new Map(
    categorias.map(item => [item.id, item])
  );

  const mapaSubcategorias = new Map(
    subcategorias.map(item => [item.id, item])
  );

  // A RPC retorna os eventos do mais recente
  // para o mais antigo. Preservar essa ordenacao.

  const ultimosEventos = new Map();

  for (const evento of eventos) {

    if (
      !ultimosEventos.has(
        evento.extrato_transacao_id
      )
    ) {

      ultimosEventos.set(
        evento.extrato_transacao_id,
        evento
      );

    }

  }


  const registros = [];

  let semClassificacao = 0;
  let destinadosTitulos = 0;
  let informativos = 0;
  let classificacaoIncompativel = 0;

  for (const extrato of extratos) {

    if (extrato.natureza === 'informativo') {

      informativos += 1;
      continue;

    }

    const categoria = mapaCategorias.get(
      extrato.categoria_id
    );

    const subcategoria = mapaSubcategorias.get(
      extrato.subcategoria_id
    );

    if (
      extrato.status_classificacao !== 'classificada'
    ) {

      semClassificacao += 1;
      continue;

    }

    if (
      !categoria ||
      !subcategoria ||
      categoria.ativo !== true ||
      subcategoria.ativo !== true ||
      subcategoria.categoria_id !== categoria.id ||
      !subcategoria.tratamento ||
      extrato.status_identificacao !== 'confirmada'
    ) {

      classificacaoIncompativel += 1;
      continue;

    }

    if (subcategoria.tratamento === 'titulos_pagos') {

      destinadosTitulos += 1;
      continue;

    }

    const evento = ultimosEventos.get(extrato.id);

    registros.push({

      ...extrato,

      categoria,

      subcategoria,

      tratamento: subcategoria.tratamento,

      ultimoEvento: evento ?? null,

      situacao: obterSituacao(
        evento,
        extrato,
        categoria,
        subcategoria
      ),

      centavos: centavos(extrato.valor),

    });

  }

  registros.sort((a, b) =>

    a.data_transacao.localeCompare(
      b.data_transacao
    ) ||

    a.id.localeCompare(b.id)

  );

  return {

    registros,

    categorias,

    subcategorias,

    diagnostico,

    escopo: {

      totalExtratos: extratos.length,

      semClassificacao,

      destinadosTitulos,

      informativos,

      classificacaoIncompativel,

      totalEventos: eventos.length,

    },

  };

}


// =================================================
// 04. INDICADORES
// =================================================

function consolidar(registros) {

  const resultado = {

    total: registros.length,

    pendente: 0,

    validado: 0,

    revogado: 0,

    desatualizado: 0,

    creditos: 0,

    debitos: 0,

    creditosValidados: 0,

    debitosValidados: 0,

  };

  for (const item of registros) {

    resultado[item.situacao] += 1;

    if (item.centavos > 0) {

      resultado.creditos += item.centavos;

      if (item.situacao === 'validado') {
        resultado.creditosValidados += item.centavos;
      }

    }

    if (item.centavos < 0) {

      resultado.debitos += Math.abs(item.centavos);

      if (item.situacao === 'validado') {
        resultado.debitosValidados +=
          Math.abs(item.centavos);
      }

    }

  }

  for (const valor of Object.values(resultado)) {

    if (!Number.isSafeInteger(valor)) {

      throw new Error(
        'Indicador fora do limite de precisão.'
      );

    }

  }

  return resultado;

}


function Indicador({ titulo, valor, descricao, cor }) {

  return (

    <div className="rounded-lg border bg-white p-3">

      <p className="text-xs text-slate-500">
        {titulo}
      </p>

      <p className={
        'mt-1 text-xl font-bold break-words ' +
        (cor || 'text-blue-950')
      }>
        {valor}
      </p>

      {descricao && (

        <p className="mt-1 text-xs text-slate-500">
          {descricao}
        </p>

      )}

    </div>

  );

}


function Situacao({ valor }) {

  const cor = {

    validado: 'bg-green-50 text-green-800',

    pendente: 'bg-amber-50 text-amber-800',

    revogado: 'bg-slate-100 text-slate-700',

    desatualizado: 'bg-red-50 text-red-800',

  }[valor];

  return (

    <span className={
      'rounded-md px-2 py-1 text-xs font-medium ' +
      (cor || '')
    }>

      {SITUACOES[valor] || valor}

    </span>

  );

}


// =================================================
// 05. COMPONENTE PRINCIPAL
// =================================================


function ValidacaoIndividual({

  sessao,

  item,

  permissoes,

  bloqueado,

  onOcupado,

  onConcluir,

}) {

  const [aberto, setAberto] = useState(false);

  const [justificativa, setJustificativa] =
    useState('');

  const [referencia, setReferencia] =
    useState('');

  const [conferido, setConferido] =
    useState(false);

  const [ocupado, setOcupado] =
    useState(false);

  const [erro, setErro] =
    useState('');

  const [requerAtualizacao, setRequerAtualizacao] =
    useState(false);

  const trava = useRef(false);

  const montado = useRef(true);


  useEffect(() => {

    montado.current = true;

    return () => {

      montado.current = false;

    };

  }, []);


  const podeEditar =

    permissoes?.editar === true &&

    sessao.status_sessao === 'em_andamento' &&

    item.empresa_id === sessao.empresa_id &&

    item.instituicao_id === sessao.instituicao_id &&

    item.conta_bancaria_id ===
      sessao.conta_bancaria_id &&

    item.moeda === sessao.moeda &&

    item.data_transacao >= sessao.periodo_inicio &&

    item.data_transacao <= sessao.periodo_fim &&

    item.ativo === true &&

    item.status_identificacao === 'confirmada' &&

    item.status_classificacao === 'classificada' &&

    item.categoria?.ativo === true &&

    item.subcategoria?.ativo === true &&

    Boolean(item.tratamento) &&

    item.tratamento !== 'titulos_pagos' &&

    item.natureza !== 'informativo';


  const situacaoElegivel =

    ['pendente', 'revogado'].includes(
      item.situacao
    );


  const exigeDocumento =

    item.subcategoria.exige_documentacao === true;


  const formularioValido =

    justificativa.trim().length >= 10 &&

    justificativa.trim().length <= 1500 &&

    referencia.trim().length <= 1000 &&

    (!exigeDocumento || referencia.trim().length > 0) &&

    conferido;


  function limparFormulario() {

    setJustificativa('');
    setReferencia('');
    setConferido(false);
    setErro('');

  }


  async function confirmar(evento) {

    evento.preventDefault();

    if (

      trava.current ||

      ocupado ||

      bloqueado ||

      !podeEditar ||

      !situacaoElegivel ||

      !formularioValido ||

      requerAtualizacao

    ) return;


    // O formulario modal constitui a confirmacao explicita.
    // Preservar as validacoes e a trava financeira abaixo.


    trava.current = true;

    setOcupado(true);

    setErro('');

    onOcupado?.(true);


    let rpcIniciada = false;


    try {

      // ==========================================
      // A. CONFERIR ESTADO ATUAL DA MOVIMENTACAO
      // ==========================================

      const {

        data: extratoAtual,

        error: erroExtrato,

      } = await supabase

        .from('cb_extrato_transacoes')

        .select(`
          id,empresa_id,instituicao_id,
          conta_bancaria_id,data_transacao,
          moeda,natureza,valor,descricao_original,
          categoria_id,subcategoria_id,
          status_identificacao,status_classificacao,
          chave_identidade,ativo,atualizado_em
        `)

        .eq('empresa_id', sessao.empresa_id)

        .eq('instituicao_id', sessao.instituicao_id)

        .eq(
          'conta_bancaria_id',
          sessao.conta_bancaria_id
        )

        .eq('id', item.id)

        .single();


      if (erroExtrato) throw erroExtrato;


      if (

        extratoAtual?.id !== item.id ||

        extratoAtual.empresa_id !== sessao.empresa_id ||

        extratoAtual.categoria_id !== item.categoria_id ||

        extratoAtual.subcategoria_id !==
          item.subcategoria_id

      ) {

        throw new Error(
          'Movimentação alterada. Atualize o painel.'
        );

      }


      const [

        categoriaAtual,

        subcategoriaAtual,

        historicoAtual,

        sessaoAtual,

      ] = await Promise.all([

        supabase

          .from('cb_categorias')

          .select('id,empresa_id,codigo,nome,ativo')

          .eq('empresa_id', sessao.empresa_id)

          .eq('id', extratoAtual.categoria_id)

          .single(),


        supabase

          .from('cb_subcategorias')

          .select(`
            id,empresa_id,categoria_id,codigo,nome,
            ativo,tratamento,exige_documentacao,
            exige_justificativa
          `)

          .eq('empresa_id', sessao.empresa_id)

          .eq('id', extratoAtual.subcategoria_id)

          .eq('categoria_id', extratoAtual.categoria_id)

          .single(),


        supabase.rpc(

          'cppro_cb_historico_tratamentos',

          {

            p_sessao_id: sessao.id,

            p_extrato_id: item.id,

            p_limite: 1,

            p_offset: 0,

          }

        ),


        supabase

          .from('cb_sessoes_conciliacao')

          .select(`
            id,empresa_id,versao,status_sessao,
            instituicao_id,conta_bancaria_id,
            periodo_inicio,periodo_fim,moeda
          `)

          .eq('empresa_id', sessao.empresa_id)

          .eq('id', sessao.id)

          .single(),

      ]);


      for (const consulta of [

        categoriaAtual,

        subcategoriaAtual,

        historicoAtual,

        sessaoAtual,

      ]) {

        if (consulta.error) throw consulta.error;

      }


      const s = sessaoAtual.data;


      if (

        s?.id !== sessao.id ||

        s.empresa_id !== sessao.empresa_id ||

        s.status_sessao !== 'em_andamento' ||

        String(s.versao) !== String(sessao.versao) ||

        s.instituicao_id !== sessao.instituicao_id ||

        s.conta_bancaria_id !== sessao.conta_bancaria_id ||

        s.periodo_inicio !== sessao.periodo_inicio ||

        s.periodo_fim !== sessao.periodo_fim ||

        s.moeda !== sessao.moeda

      ) {

        throw new Error(
          'A sessão foi alterada. Atualize o painel.'
        );

      }


      // ==========================================
      // B. COMPARAR SNAPSHOT DA REVISAO
      // ==========================================

      const snapshotRevisado = construirSnapshot(

        item,

        item.categoria,

        item.subcategoria

      );


      const snapshotAtual = construirSnapshot(

        extratoAtual,

        categoriaAtual.data,

        subcategoriaAtual.data

      );


      if (!snapshotsIguais(

        snapshotRevisado,

        snapshotAtual

      )) {

        throw new Error(

          'Os dados utilizados na conferência foram ' +

          'alterados. Atualize e revise a movimentação.'

        );

      }


      // ==========================================
      // C. VERIFICAR ULTIMO EVENTO
      // ==========================================

      const h = historicoAtual.data;


      if (

        h?.status !== 'sucesso' ||

        h.sessao_id !== sessao.id ||

        !Array.isArray(h.resultados) ||

        h.resultados.length > 1 ||

        h.quantidade !== h.resultados.length

      ) {

        throw new Error(
          'Resposta do histórico incompatível.'
        );

      }


      const ultimoEvento =
        h.resultados[0] ?? null;


      if (

        ultimoEvento &&

        (

          ultimoEvento.empresa_id !== sessao.empresa_id ||

          ultimoEvento.sessao_id !== sessao.id ||

          ultimoEvento.extrato_transacao_id !== item.id ||

          !['validar', 'revogar'].includes(
            ultimoEvento.acao
          )

        )

      ) {

        throw new Error(
          'Evento de tratamento incompatível.'
        );

      }


      if (

        (ultimoEvento?.id ?? null) !==

        (item.ultimoEvento?.id ?? null)

      ) {

        throw new Error(

          'O histórico da movimentação mudou. ' +

          'Atualize o painel.'

        );

      }


      if (ultimoEvento?.acao === 'validar') {

        throw new Error(

          'Esta movimentação já possui tratamento ativo.'

        );

      }


      if (!montado.current) {

        throw new Error(
          'Revisão encerrada antes da confirmação.'
        );

      }


      // ==========================================
      // D. EXECUTAR RPC HOMOLOGADA
      // ==========================================

      rpcIniciada = true;


      const { data, error } = await supabase.rpc(

        'cppro_cb_tratar_extrato',

        {

          p_sessao_id: sessao.id,

          p_extrato_id: item.id,

          p_acao: 'validar',

          p_justificativa: justificativa.trim(),

          p_referencia_documental:

            referencia.trim() || null,

        }

      );


      if (error) throw error;


      // ==========================================
      // E. VALIDAR COMPROVANTE
      // ==========================================

      const registro = data?.evento;


      if (

        data?.status !== 'sucesso' ||

        data.saldo_financeiro_alterado !== false ||

        !registro?.id ||

        registro.empresa_id !== sessao.empresa_id ||

        registro.sessao_id !== sessao.id ||

        registro.extrato_transacao_id !== item.id ||

        registro.acao !== 'validar' ||

        registro.tratamento !== item.tratamento ||

        centavos(registro.valor_original) !==
          item.centavos ||

        registro.justificativa !==
          justificativa.trim() ||

        registro.referencia_documental !==
          (referencia.trim() || null) ||

        !registro.usuario_id ||

        !registro.criado_em ||

        !snapshotsIguais(

          registro.estado_registro,

          snapshotRevisado

        )

      ) {

        throw new Error(

          'A resposta não corresponde integralmente ' +

          'à movimentação revisada.'

        );

      }


      // ==========================================
      // F. ATUALIZAR PAINEL E COMPROVANTE
      // ==========================================

      if (montado.current) {

        setAberto(false);

        limparFormulario();

      }


      onConcluir?.({

        ...registro,

        descricao_original:
          item.descricao_original,

      });


    } catch (e) {

      if (!montado.current) return;


      setRequerAtualizacao(true);

      setConferido(false);


      if (rpcIniciada) {

        setErro(

          (e.message || 'Falha na validação.') +

          ' Consulte o histórico para verificar se ' +

          'o tratamento foi registrado antes de repetir.'

        );

      } else {

        setErro(

          (e.message || 'Falha na conferência.') +

          ' Atualize o painel antes de continuar.'

        );

      }


    } finally {

      trava.current = false;


      if (montado.current) {

        setOcupado(false);

      }


      onOcupado?.(false);

    }

  }


  if (item.situacao === 'validado') {

    return (

      <div className="flex items-center gap-2
        rounded-lg bg-green-50 p-3
        text-xs text-green-800">

        <CheckCircle2 size={18}/>

        Tratamento validado.
        Consulte as evidências registradas.

      </div>

    );

  }


  if (item.situacao === 'desatualizado') {

    return (

      <div className="rounded-lg bg-amber-50
        p-3 text-xs text-amber-900">

        Existe um tratamento ativo desatualizado.
        Será necessário revogá-lo antes de
        realizar uma nova validação.

      </div>

    );

  }


  if (!podeEditar || !situacaoElegivel) {

    return null;

  }


  return (

    <section className="space-y-3 rounded-xl
      border border-blue-200 bg-slate-50 p-3">

      {!aberto && (

        <button

          type="button"

          disabled={
            bloqueado ||
            ocupado ||
            requerAtualizacao
          }

          className={

            botao +
            ' border-blue-800 bg-[#00365e] text-white'

          }

          onClick={() => {

            limparFormulario();

            setAberto(true);

          }}

        >

          <ClipboardCheck size={18}/>

          Validar tratamento

        </button>

      )}


      {erro && (

        <p role="alert"
          className="flex items-start gap-2
            rounded-lg bg-red-50 p-3
            text-sm text-red-800">

          <AlertCircle
            size={18}
            className="shrink-0"
          />

          {erro}

        </p>

      )}


      {aberto && (
  <ModalOperacional
    titulo="Validar tratamento financeiro"
    tamanho="medio"
    ocupado={ocupado}
    fecharComEscape={false}
  >
    <div className="space-y-3">

<form

          onSubmit={confirmar}

          className="space-y-4"

        >

          <h5 className="flex items-center gap-2
            font-semibold text-blue-950">

            <ShieldCheck size={20}/>

            Validação individual do tratamento

          </h5>


          <div className="space-y-2 rounded-lg
            border bg-white p-3">

            <p className="text-xs text-slate-500">

              Movimentação em conferência

            </p>

            <p className="break-words text-sm
              font-medium">

              {item.descricao_original}

            </p>

            <p className="text-xs text-slate-500">

              Data: {dataBR(item.data_transacao)}

            </p>

            <p className={

              'text-xl font-bold ' +

              (item.centavos < 0

                ? 'text-red-700'

                : 'text-green-700')

            }>

              {moeda(item.centavos / 100)}

            </p>

            <p className="text-sm">

              {item.categoria.codigo}

              {' — '}

              {item.categoria.nome}

            </p>

            <p className="text-sm">

              {item.subcategoria.codigo}

              {' — '}

              {item.subcategoria.nome}

            </p>

            <p className="text-xs font-medium
              text-blue-900">

              Tratamento: {

                nomeTratamento(item.tratamento)

              }

            </p>

          </div>


          <fieldset

            disabled={

              ocupado ||

              bloqueado ||

              requerAtualizacao

            }

            className="space-y-3"

          >

            <label className="block space-y-1">

              <span className="text-sm font-medium">

                Justificativa obrigatória

              </span>

              <textarea

                required

                rows={3}

                minLength={10}

                maxLength={1500}

                value={justificativa}

                onChange={e => {

                  setJustificativa(e.target.value);

                  setConferido(false);

                }}

                className={campo}

                placeholder="Descreva a conferência realizada..."

              />

              <span className="text-xs text-slate-500">

                {justificativa.trim().length}/1500

                {' — mínimo de 10 caracteres'}

              </span>

            </label>


            <label className="block space-y-1">

              <span className="text-sm font-medium">

                Referência documental

                {exigeDocumento

                  ? ' (obrigatória)'

                  : ' (opcional)'}

              </span>

              <textarea

                required={exigeDocumento}

                rows={2}

                maxLength={1000}

                value={referencia}

                onChange={e => {

                  setReferencia(e.target.value);

                  setConferido(false);

                }}

                className={campo}

                placeholder="Identifique o documento comprobatório..."

              />

              <span className="text-xs text-slate-500">

                Informe uma referência que permita
                localizar o documento original.

              </span>

            </label>


            <div className="flex items-start gap-2
              rounded-lg bg-amber-50 p-3
              text-xs text-amber-900">

              <AlertTriangle
                size={18}
                className="shrink-0"
              />

              A validação confirma a conferência
              operacional da movimentação.
              Não altera valores originais,
              títulos pagos ou saldos conciliados.

            </div>


            <label className="flex items-start gap-3
              rounded-lg border bg-white p-3">

              <input

                type="checkbox"

                checked={conferido}

                onChange={e =>
                  setConferido(e.target.checked)
                }

                className="mt-1"

              />

              <span className="text-sm">

                Conferi a movimentação, sua classificação
                e as evidências documentais aplicáveis,
                e autorizo a validação do tratamento.

              </span>

            </label>


            <button

              type="submit"

              disabled={

                !formularioValido ||

                ocupado ||

                requerAtualizacao

              }

              className={

                botao + ' bg-green-700 text-white'

              }

            >

              {ocupado

                ? <Loader2

                    size={18}

                    className="animate-spin"

                  />

                : <CheckCircle2 size={18}/>}

              {ocupado

                ? 'Validando tratamento...'

                : 'Confirmar validação'}

            </button>

          </fieldset>


          <button

            type="button"

            disabled={ocupado || bloqueado}

            className={botao}

            onClick={() => {

              if (trava.current) return;

              setAberto(false);

              setConferido(false);

              if (!requerAtualizacao) {

                limparFormulario();

              }

            }}

          >

            Cancelar

          </button>

        </form>


      {erro && (

        <p role="alert"

          className="rounded-lg bg-red-50
            p-3 text-sm text-red-800">

          {erro}

        </p>

      )}


    </div>
  </ModalOperacional>
)}

    </section>

  );

}


export default function PainelTratamentos({

  sessao,

  atualizacao,

  bloqueado,

  permissoes,

  onOcupado,

  onAlterar,

}) {

  const [aberto, setAberto] = useState(false);

  const [dados, setDados] = useState(null);

  const [carregando, setCarregando] =
    useState(false);

  const [erro, setErro] = useState('');

  const [filtros, setFiltros] =
    useState({ ...FILTROS });

  const [pagina, setPagina] = useState(0);

  const [revisao, setRevisao] = useState(0);

  const [validacaoAtiva, setValidacaoAtiva] =
    useState(null);

  const [comprovanteTratamento, setComprovanteTratamento] =
    useState(null);

  const travaPainel = useRef(null);

  const [comprovanteColetivo, setComprovanteColetivo] =
    useState(null);

  function concluirColetivo(resultado) {

    setComprovanteColetivo(resultado);

    setRevisao(v => v + 1);

    onAlterar?.();

  }



  function controlarValidacao(id, ativa) {

    if (ativa) {

      travaPainel.current = id;

      setValidacaoAtiva(id);

      onOcupado?.(true);

    } else if (travaPainel.current === id) {

      travaPainel.current = null;

      setValidacaoAtiva(null);

      onOcupado?.(false);

    }

  }


  function concluirValidacao(resultado) {

    setComprovanteTratamento(resultado);

    setRevisao(v => v + 1);

    onAlterar?.();

  }


  useEffect(() => {

    let ativo = true;

    if (!aberto || bloqueado) {

      setDados(null);
      setCarregando(false);

      return;

    }

    setCarregando(true);
    setErro('');
    setDados(null);

    carregarPainel(sessao, () => ativo)

      .then(resultado => {

        if (ativo) {

          setDados(resultado);
          setPagina(0);

        }

      })

      .catch(e => {

        if (ativo) {

          setErro(
            e.message || 'Falha na consulta.'
          );

        }

      })

      .finally(() => {

        if (ativo) {
          setCarregando(false);
        }

      });

    return () => {
      ativo = false;
    };

  }, [

    aberto,

    bloqueado,

    sessao.id,

    sessao.empresa_id,

    sessao.versao,

    sessao.instituicao_id,

    sessao.conta_bancaria_id,

    sessao.periodo_inicio,

    sessao.periodo_fim,

    sessao.moeda,

    atualizacao,

    revisao,

  ]);


  const registros = dados?.registros ?? [];


  const categoriasDisponiveis = useMemo(() => {

    const unicos = new Map();

    for (const item of registros) {

      unicos.set(
        item.categoria.id,
        item.categoria
      );

    }

    return [...unicos.values()].sort(
      (a, b) => String(a.codigo).localeCompare(
        String(b.codigo)
      )
    );

  }, [dados]);


  const subcategoriasDisponiveis = useMemo(() => {

    const unicos = new Map();

    for (const item of registros) {

      if (
        filtros.categoria &&
        item.categoria.id !== filtros.categoria
      ) continue;

      unicos.set(
        item.subcategoria.id,
        item.subcategoria
      );

    }

    return [...unicos.values()].sort(
      (a, b) => String(a.codigo).localeCompare(
        String(b.codigo)
      )
    );

  }, [dados, filtros.categoria]);


  const tratamentosDisponiveis = useMemo(() =>

    [...new Set(
      registros.map(item => item.tratamento)
    )].sort(),

    [dados]

  );


  const filtrados = useMemo(() => {

    const termo = filtros.busca
      .trim()
      .toLocaleLowerCase('pt-BR');

    return registros.filter(item => {

      if (
        termo &&
        !String(item.descricao_original)
          .toLocaleLowerCase('pt-BR')
          .includes(termo)
      ) return false;

      if (
        filtros.natureza &&
        item.natureza !== filtros.natureza
      ) return false;

      if (
        filtros.categoria &&
        item.categoria.id !== filtros.categoria
      ) return false;

      if (
        filtros.subcategoria &&
        item.subcategoria.id !== filtros.subcategoria
      ) return false;

      if (
        filtros.tratamento &&
        item.tratamento !== filtros.tratamento
      ) return false;

      if (
        filtros.situacao &&
        item.situacao !== filtros.situacao
      ) return false;

      return true;

    });

  }, [dados, filtros]);


  const consolidado = useMemo(

    () => consolidar(registros),

    [dados]

  );

  const resumo = useMemo(

    () => consolidar(filtrados),

    [filtrados]

  );


  const totalPaginas = Math.max(
    1,
    Math.ceil(filtrados.length / PAGINA)
  );

  const itensPagina = filtrados.slice(
    pagina * PAGINA,
    (pagina + 1) * PAGINA
  );


  function alterarFiltro(chave, valor) {

    if (travaPainel.current) return;

    setFiltros(anteriores => ({

      ...anteriores,

      [chave]: valor,

      ...(chave === 'categoria'

        ? { subcategoria: '' }

        : {}),

    }));

    setPagina(0);

  }


  return (

    <section className="space-y-4 rounded-xl
      border border-blue-200 bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">

            <ClipboardCheck size={20}/>
            Tratamentos financeiros

          </h3>

          <p className="mt-1 text-xs text-slate-500">

            Movimentações com finalidade diferente
            da conciliação de títulos pagos.

          </p>

        </div>

        <button
          type="button"
          className={botao}
          disabled={bloqueado || Boolean(validacaoAtiva)}
          onClick={() => setAberto(v => !v)}
        >

          {aberto

            ? 'Recolher'

            : 'Consultar tratamentos'}

        </button>

      </div>


      {aberto && (

        <>

          <div className="flex flex-wrap items-center
            justify-between gap-3 rounded-lg
            bg-blue-50 p-3">

            <p className="text-xs text-blue-900">

              Período: {dataBR(sessao.periodo_inicio)}
              {' a '}
              {dataBR(sessao.periodo_fim)}
              {' | Tratamento operacional'}

            </p>

            <button
              type="button"
              className={botao}
              disabled={carregando || bloqueado || Boolean(validacaoAtiva)}
              onClick={() => setRevisao(v => v + 1)}
            >

              <RefreshCw size={16}/>
              Atualizar

            </button>

          </div>


          {comprovanteColetivo && (

            <div role="status"
              className="space-y-3 rounded-xl
                border border-green-200
                bg-green-50 p-4 text-green-900">

              <div className="flex items-center
                justify-between gap-3">

                <h4 className="flex items-center
                  gap-2 font-semibold">

                  <CheckCircle2 size={20}/>

                  Validação coletiva confirmada

                </h4>

                <button type="button"

                  onClick={() => setComprovanteColetivo(null)}

                  aria-label="Fechar comprovante coletivo"

                >

                  <X size={18}/>

                </button>

              </div>

              <p className="text-2xl font-bold">

                {moeda(
                  comprovanteColetivo.valor_total_movimentado
                )}

              </p>

              <p className="text-sm">

                {comprovanteColetivo.quantidade_validada}

                {' movimentações validadas'}

              </p>

              <p className="text-sm">

                Créditos: {

                  moeda(comprovanteColetivo.valor_creditos)

                }

                {' | Débitos: '}

                {moeda(comprovanteColetivo.valor_debitos)}

              </p>

              <p className="break-all text-xs">

                Lote: {comprovanteColetivo.chave_lote}

              </p>

              <details className="rounded-lg border
                border-green-200 p-3">

                <summary className="cursor-pointer text-sm">

                  Consultar eventos registrados

                </summary>

                {comprovanteColetivo.resultados.map(evento => (

                  <div key={evento.id}
                    className="space-y-1 border-t py-2
                      break-words text-xs">

                    <p>{evento.estado_registro.descricao}</p>

                    <p>{moeda(evento.valor_original)}</p>

                    <p className="break-all">

                      Evento: {evento.id}

                    </p>

                    <p>{evento.justificativa}</p>

                    <p>

                      Referência: {

                        evento.referencia_documental || '—'

                      }

                    </p>

                  </div>

                ))}

              </details>

              <p className="text-xs">

                Operação integralmente confirmada.
                Valores financeiros preservados.

              </p>

            </div>

          )}

          {comprovanteTratamento && (

            <div role="status"
              className="space-y-3 rounded-xl
                border border-green-200
                bg-green-50 p-4 text-green-900">

              <div className="flex items-start
                justify-between gap-3">

                <h4 className="flex items-center
                  gap-2 font-semibold">

                  <CheckCircle2 size={20}/>

                  {comprovanteTratamento.acao === 'revogar'
                    ? 'Tratamento revogado com sucesso'
                    : 'Tratamento validado com sucesso'}

                </h4>

                <button

                  type="button"

                  disabled={Boolean(validacaoAtiva)}

                  onClick={() =>
                    setComprovanteTratamento(null)
                  }

                  aria-label="Fechar comprovante"

                >

                  <X size={18}/>

                </button>

              </div>


              <p className="break-words text-sm">

                {comprovanteTratamento.descricao_original}

              </p>


              <p className="text-2xl font-bold">

                {moeda(

                  comprovanteTratamento.valor_original

                )}

              </p>


              <p className="text-sm">

                Tratamento: {

                  nomeTratamento(

                    comprovanteTratamento.tratamento

                  )

                }

              </p>


              <p className="text-xs">

                Registrado em: {

                  new Date(

                    comprovanteTratamento.criado_em

                  ).toLocaleString('pt-BR')

                }

              </p>


              <details className="rounded-lg
                border border-green-200 p-3">

                <summary className="cursor-pointer
                  text-sm font-medium">

                  Consultar comprovante e evidências

                </summary>

                <div className="mt-3 space-y-2 text-xs
                  break-words">

                  <p className="break-all">

                    Evento: {comprovanteTratamento.id}

                  </p>

                  <p className="break-all">

                    Extrato: {

                      comprovanteTratamento
                        .extrato_transacao_id

                    }

                  </p>

                  <p className="break-all">

                    Responsável: {

                      comprovanteTratamento.usuario_id

                    }

                  </p>

                  <p>

                    Justificativa: {

                      comprovanteTratamento.justificativa

                    }

                  </p>

                  <p>

                    Referência documental: {

                      comprovanteTratamento
                        .referencia_documental || '—'

                    }

                  </p>

                </div>

              </details>


              <p className="text-xs">

                Evento registrado no histórico.
                Valores originais preservados.

              </p>

            </div>

          )}


          {bloqueado ? (

            <p className="text-sm text-slate-500">

              Outra operação financeira está em andamento.

            </p>

          ) : carregando ? (

            <p className="flex items-center gap-2 text-sm">

              <Loader2
                size={18}
                className="animate-spin"
              />

              Consultando movimentações e tratamentos...

            </p>

          ) : erro ? (

            <p role="alert"
              className="flex items-start gap-2
                rounded-lg bg-red-50 p-3
                text-sm text-red-800">

              <AlertCircle size={18}/>
              {erro}

            </p>

          ) : dados && (

            <>

              <div className="grid grid-cols-2
                gap-3 lg:grid-cols-4">

                <Indicador

                  titulo="Pendências gerais"

                  valor={
                    dados.diagnostico.indicadores
                      ?.tratamentos_pendentes ?? '—'
                  }

                  descricao="Pré-validação do backend"

                  cor="text-amber-700"

                />

                <Indicador

                  titulo="Classificados para tratamento"

                  valor={consolidado.total}

                  descricao="Universo consultado no painel"

                />

                <Indicador

                  titulo="Validados"

                  valor={consolidado.validado}

                  cor="text-green-700"

                />

                <Indicador

                  titulo="Aguardando tratamento"

                  valor={

                    consolidado.pendente +

                    consolidado.revogado +

                    consolidado.desatualizado

                  }

                  cor="text-amber-700"

                />

              </div>


              <div className="grid grid-cols-2
                gap-3 lg:grid-cols-4">

                <Indicador

                  titulo="Sem classificação confirmada"

                  valor={dados.escopo.semClassificacao}

                />

                <Indicador

                  titulo="Classificação ou identidade incompatível"

                  valor={
                    dados.escopo.classificacaoIncompativel
                  }

                />

                <Indicador

                  titulo="Destinados a títulos pagos"

                  valor={dados.escopo.destinadosTitulos}

                />

                <Indicador

                  titulo="Movimentações informativas"

                  valor={dados.escopo.informativos}

                />

              </div>


              <div className="rounded-lg bg-slate-50
                p-3 text-xs text-slate-600">

                As pendências gerais da pré-validação
                incluem movimentações ainda não classificadas.
                Os indicadores deste painel consideram apenas
                os registros classificados para tratamento
                financeiro individual.

              </div>


              <div className="grid gap-3
                sm:grid-cols-2 lg:grid-cols-3">

                <label className="block space-y-1">

                  <span className="text-xs font-medium">

                    Pesquisar descrição

                  </span>

                  <div className="relative">

                    <Search
                      size={16}
                      className="absolute left-3 top-3
                        text-slate-400"
                    />

                    <input

                      className={campo + ' pl-9'}
                      disabled={Boolean(validacaoAtiva)}

                      value={filtros.busca}

                      placeholder="Descrição do extrato"

                      onChange={e =>
                        alterarFiltro(
                          'busca', e.target.value
                        )
                      }

                    />

                  </div>

                </label>


                <label className="block space-y-1">

                  <span className="text-xs font-medium">

                    Natureza

                  </span>

                  <select

                    className={campo}
                    disabled={Boolean(validacaoAtiva)}

                    value={filtros.natureza}

                    onChange={e =>
                      alterarFiltro(
                        'natureza', e.target.value
                      )
                    }

                  >

                    <option value="">Todas</option>

                    <option value="entrada">Entrada</option>

                    <option value="saida">Saída</option>

                  </select>

                </label>


                <label className="block space-y-1">

                  <span className="text-xs font-medium">

                    Categoria

                  </span>

                  <select

                    className={campo}
                    disabled={Boolean(validacaoAtiva)}

                    value={filtros.categoria}

                    onChange={e =>
                      alterarFiltro(
                        'categoria', e.target.value
                      )
                    }

                  >

                    <option value="">Todas</option>

                    {categoriasDisponiveis.map(item => (

                      <option
                        key={item.id}
                        value={item.id}
                      >

                        {item.codigo} — {item.nome}

                      </option>

                    ))}

                  </select>

                </label>


                <label className="block space-y-1">

                  <span className="text-xs font-medium">

                    Subcategoria

                  </span>

                  <select

                    className={campo}
                    disabled={Boolean(validacaoAtiva)}

                    value={filtros.subcategoria}

                    onChange={e =>
                      alterarFiltro(
                        'subcategoria', e.target.value
                      )
                    }

                  >

                    <option value="">Todas</option>

                    {subcategoriasDisponiveis.map(item => (

                      <option
                        key={item.id}
                        value={item.id}
                      >

                        {item.codigo} — {item.nome}

                      </option>

                    ))}

                  </select>

                </label>


                <label className="block space-y-1">

                  <span className="text-xs font-medium">

                    Tratamento financeiro

                  </span>

                  <select

                    className={campo}
                    disabled={Boolean(validacaoAtiva)}

                    value={filtros.tratamento}

                    onChange={e =>
                      alterarFiltro(
                        'tratamento', e.target.value
                      )
                    }

                  >

                    <option value="">Todos</option>

                    {tratamentosDisponiveis.map(item => (

                      <option key={item} value={item}>

                        {nomeTratamento(item)}

                      </option>

                    ))}

                  </select>

                </label>


                <label className="block space-y-1">

                  <span className="text-xs font-medium">

                    Situação

                  </span>

                  <select

                    className={campo}
                    disabled={Boolean(validacaoAtiva)}

                    value={filtros.situacao}

                    onChange={e =>
                      alterarFiltro(
                        'situacao', e.target.value
                      )
                    }

                  >

                    <option value="">Todas</option>

                    {Object.entries(SITUACOES)
                      .map(([id, nome]) => (

                        <option key={id} value={id}>

                          {nome}

                        </option>

                      ))}

                  </select>

                </label>

              </div>


              <button

                type="button"

                className={botao}

                onClick={() => {

                  if (travaPainel.current) return;

                  setFiltros({ ...FILTROS });

                  setPagina(0);

                }}

              >

                Limpar filtros

              </button>


              <h4 className="font-semibold text-blue-950">

                Resumo dos registros filtrados

              </h4>


              <div className="grid grid-cols-2
                gap-3 lg:grid-cols-4">

                <Indicador

                  titulo="Registros encontrados"

                  valor={resumo.total}

                />

                <Indicador

                  titulo="Créditos"

                  valor={moeda(resumo.creditos / 100)}

                  cor="text-green-700"

                />

                <Indicador

                  titulo="Débitos"

                  valor={moeda(resumo.debitos / 100)}

                  cor="text-red-700"

                />

                <Indicador

                  titulo="Saldo líquido"

                  valor={

                    moeda(
                      (resumo.creditos - resumo.debitos)
                      / 100
                    )

                  }

                />

              </div>


              <div className="grid grid-cols-2
                gap-3 lg:grid-cols-4">

                <Indicador

                  titulo="Pendentes"

                  valor={resumo.pendente}

                  cor="text-amber-700"

                />

                <Indicador

                  titulo="Validados"

                  valor={resumo.validado}

                  cor="text-green-700"

                />

                <Indicador

                  titulo="Revogados"

                  valor={resumo.revogado}

                />

                <Indicador

                  titulo="Desatualizados"

                  valor={resumo.desatualizado}

                  cor="text-red-700"

                />

                <Indicador

                  titulo="Créditos validados"

                  valor={
                    moeda(resumo.creditosValidados / 100)
                  }

                />

                <Indicador

                  titulo="Débitos validados"

                  valor={
                    moeda(resumo.debitosValidados / 100)
                  }

                />

                <Indicador

                  titulo="Créditos a tratar"

                  valor={moeda(
                    (
                      resumo.creditos -
                      resumo.creditosValidados
                    ) / 100
                  )}

                />

                <Indicador

                  titulo="Débitos a tratar"

                  valor={moeda(
                    (
                      resumo.debitos -
                      resumo.debitosValidados
                    ) / 100
                  )}

                />

              </div>


              <ValidacaoColetivaTratamentos

                sessao={sessao}

                registros={filtrados}

                permissoes={permissoes}

                bloqueado={

                  bloqueado ||

                  (

                    Boolean(validacaoAtiva) &&

                    validacaoAtiva !== 'coletivo'

                  )

                }

                construirSnapshot={construirSnapshot}

                snapshotsIguais={snapshotsIguais}

                converterCentavos={centavos}

                onOcupado={ativa =>

                  controlarValidacao('coletivo', ativa)

                }

                onConcluir={concluirColetivo}

              />

              {!filtrados.length && (

                <p className="rounded-lg bg-slate-50
                  p-6 text-center text-sm text-slate-500">

                  Nenhuma movimentação encontrada
                  para os filtros aplicados.

                </p>

              )}


              <div className="space-y-3">

                {itensPagina.map(item => (

                  <article

                    key={item.id}

                    className="space-y-3
                      rounded-xl border bg-white p-4"

                  >

                    <div className="flex flex-wrap
                      items-start justify-between gap-3">

                      <div className="min-w-0 flex-1">

                        <p className="flex items-center
                          gap-2 text-xs text-slate-500">

                          <Landmark size={16}/>

                          {dataBR(item.data_transacao)}

                          {' | '}

                          {item.natureza === 'entrada'

                            ? 'Entrada'

                            : 'Saída'}

                        </p>

                        <p className="mt-1 break-words
                          text-sm font-semibold">

                          {item.descricao_original}

                        </p>

                      </div>

                      <div className="space-y-2">

                        <p className={

                          'text-lg font-bold ' +

                          (item.centavos < 0

                            ? 'text-red-700'

                            : 'text-green-700')

                        }>

                          {moeda(item.centavos / 100)}

                        </p>

                        <Situacao valor={item.situacao}/>

                      </div>

                    </div>


                    <div className="grid gap-3
                      border-t pt-3 sm:grid-cols-2
                      lg:grid-cols-3">

                      <div>

                        <p className="text-xs text-slate-500">

                          Categoria

                        </p>

                        <p className="text-sm">

                          {item.categoria.codigo}

                          {' — '}

                          {item.categoria.nome}

                        </p>

                      </div>

                      <div>

                        <p className="text-xs text-slate-500">

                          Subcategoria

                        </p>

                        <p className="text-sm">

                          {item.subcategoria.codigo}

                          {' — '}

                          {item.subcategoria.nome}

                        </p>

                      </div>

                      <div>

                        <p className="text-xs text-slate-500">

                          Tratamento

                        </p>

                        <p className="text-sm">

                          {nomeTratamento(item.tratamento)}

                        </p>

                      </div>

                    </div>


                    {item.subcategoria.exige_documentacao && (

                      <p className="flex items-center gap-2
                        rounded-lg bg-amber-50 p-2
                        text-xs text-amber-900">

                        <FileCheck size={17}/>

                        Referência documental obrigatória

                      </p>

                    )}


                    {item.situacao === 'desatualizado' && (

                      <p className="rounded-lg bg-red-50
                        p-3 text-xs text-red-800">

                        A evidência registrada não corresponde
                        ao estado atual da movimentação.
                        O tratamento precisa ser revisto.

                      </p>

                    )}


                    {item.ultimoEvento && (

                      <details className="rounded-lg
                        border bg-slate-50 p-3">

                        <summary className="cursor-pointer
                          text-sm font-medium">

                          Último evento registrado

                        </summary>

                        <div className="mt-3 space-y-2
                          break-words text-xs">

                          <p>

                            Ação: {item.ultimoEvento.acao}

                          </p>

                          <p>

                            Data: {

                              new Date(
                                item.ultimoEvento.criado_em
                              ).toLocaleString('pt-BR')

                            }

                          </p>

                          <p>

                            Justificativa: {

                              item.ultimoEvento.justificativa

                            }

                          </p>

                          <p>

                            Referência documental: {

                              item.ultimoEvento
                                .referencia_documental || '—'

                            }

                          </p>

                          <p className="break-all">

                            Usuário: {

                              item.ultimoEvento.usuario_id

                            }

                          </p>

                        </div>

                      </details>

                    )}


                    <HistoricoTratamentos
                      key={
                        'historico-' + item.id + '-' +
                        (item.ultimoEvento?.id || 'novo')
                      }
                      sessao={sessao}
                      item={item}
                      permissoes={permissoes}
                      bloqueado={
                        bloqueado ||
                        (
                          Boolean(validacaoAtiva) &&
                          validacaoAtiva !== 'revogar-' + item.id
                        )
                      }
                      onOcupado={ativa =>
                        controlarValidacao(
                          'revogar-' + item.id, ativa
                        )
                      }
                      onConcluir={concluirValidacao}
                    />

                    <ValidacaoIndividual

                      key={

                        'validacao-' +

                        item.id + '-' +

                        (item.ultimoEvento?.id || 'novo') +

                        '-' + item.atualizado_em

                      }

                      sessao={sessao}

                      item={item}

                      permissoes={permissoes}

                      bloqueado={

                        bloqueado ||

                        (

                          Boolean(validacaoAtiva) &&

                          validacaoAtiva !== item.id

                        )

                      }

                      onOcupado={ativa =>

                        controlarValidacao(item.id, ativa)

                      }

                      onConcluir={concluirValidacao}

                    />


                    <p className="break-all
                      text-xs text-slate-500">

                      Extrato: {item.id}

                    </p>

                  </article>

                ))}

              </div>


              <div className="flex items-center
                justify-between gap-2">

                <button

                  type="button"

                  className={botao}

                  disabled={pagina === 0 || Boolean(validacaoAtiva)}

                  onClick={() => setPagina(v => v - 1)}

                >

                  <ChevronLeft size={16}/>

                  Anterior

                </button>

                <span className="text-xs text-slate-500">

                  Página {pagina + 1} de {totalPaginas}

                </span>

                <button

                  type="button"

                  className={botao}

                  disabled={pagina + 1 >= totalPaginas || Boolean(validacaoAtiva)}

                  onClick={() => setPagina(v => v + 1)}

                >

                  Próxima

                  <ChevronRight size={16}/>

                </button>

              </div>


              <p className="text-xs text-slate-500">

                As validações são registradas no histórico
                por meio de operações controladas no backend.
                Nenhum saldo bancário ou valor conciliado
                é alterado pelo tratamento individual.

              </p>

            </>

          )}

        </>

      )}

    </section>

  );

}
