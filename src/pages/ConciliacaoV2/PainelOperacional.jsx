import ModalOperacional from './ModalOperacional';
import TourInterativo from './TourInterativo';
import AssistenteConciliacao from './AssistenteConciliacao';
import { WandSparkles as IconeGuiaCPPRO } from 'lucide-react';
import NavegacaoSecundaria, { SUBABAS_CONCILIACAO } from './NavegacaoSecundaria';
import BarraSelecaoFinanceira from './BarraSelecaoFinanceira';
import IndicadoresSessao from './IndicadoresSessao';
import useProgressoSessao from './useProgressoSessao';
import NavegacaoEtapas from './NavegacaoEtapas';
import {
  useEffect,
  useMemo,
  useRef,
  useLayoutEffect,
  useState,
} from 'react';

import {
  ArrowLeft,
  RefreshCw,
  Search,
  Landmark,
  FileText,
  Loader2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eraser,
  CheckCircle2,
  Calculator,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';
import RelatoriosConciliacao from './RelatoriosConciliacao';
import RevisaoEncerramento from './RevisaoEncerramento';

import HomologacaoRegras from './HomologacaoRegras';
import ClassificacaoLote from './ClassificacaoLote';
import AprovacaoSugestoes from './AprovacaoSugestoes';
import ConfiguracaoMotor from './ConfiguracaoMotor';
import MotorSugestoes from './MotorSugestoes';
import ConciliacaoManual from './ConciliacaoManual';
import HistoricoConciliacoes from './HistoricoConciliacoes';
import PainelTratamentos from './PainelTratamentos';

const LIMITE = 25;

function centavos(valor) {
  const texto = String(valor ?? '').trim();

  const partes = texto.match(
    /^(-?)(\d+)(?:\.(\d{1,2}))?$/
  );

  if (!partes) return null;

  const inteiro = Number(partes[2]);
  const decimal = Number(
    (partes[3] || '').padEnd(2, '0')
  );

  const resultado =
    (inteiro * 100 + decimal) *
    (partes[1] === '-' ? -1 : 1);

  return Number.isSafeInteger(resultado)
    ? resultado
    : null;
}

function somarSelecao(selecao) {
  const total = Object.values(selecao)
    .reduce(
      (soma, item) => soma + item.centavos,
      0
    );

  return Number.isSafeInteger(total)
    ? total
    : null;
}

function obterModalidade(extratos, titulos) {
  if (!extratos || !titulos) return '—';
  if (extratos === 1 && titulos === 1) return '1:1';
  if (extratos === 1) return '1:N';
  if (titulos === 1) return 'N:1';
  return 'N:M';
}

function podeSelecionar(item, extrato, dados) {
  if (extrato) {
    const sub = (dados?.subcategorias ?? [])
      .find(s => s.id === item.subcategoria_id);

    if (
      item.status_classificacao !== 'classificada' ||
      !sub ||
      sub.ativo !== true ||
      sub.tratamento !== 'titulos_pagos'
    ) return false;
  }

  const saldo = centavos(item.saldo_disponivel);

  if (
    !item.ativo ||
    saldo === null ||
    saldo <= 0 ||
    item.status_identificacao !== 'confirmada'
  ) {
    return false;
  }

  if (extrato) {
    return (
      item.natureza === 'saida' &&
      ['pendente', 'parcial'].includes(
        item.status_conciliacao_titulos
      )
    );
  }

  return ['pendente', 'parcial'].includes(
    item.status_conciliacao
  );
}

const moeda = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const dataBR = valor =>
  valor
    ? String(valor).slice(0, 10).split('-').reverse().join('/')
    : '—';

const statusSessao = {
  aberta: 'Aberta',
  em_andamento: 'Em andamento',
  pausada: 'Pausada',
  em_revisao: 'Em revisão',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

const campo = `
  w-full rounded-lg border border-slate-300
  px-3 py-2.5 text-sm outline-none
  focus:border-blue-600
`;

function Indicador({ titulo, valor }) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <p className="text-xs text-slate-500">
        {titulo}
      </p>
      <p className="mt-2 text-xl font-bold text-blue-950">
        {valor}
      </p>
    </div>
  );
}


// UX-12: filtros monetarios da conciliacao manual.
// Valores informados em reais, com precisao de centavos.

function interpretarValorFiltro(valor) {

  const bruto = String(valor ?? '').trim();

  if (!bruto) return null;

  let normalizado = bruto;

  if (bruto.includes(',')) {

    if (
      !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/
        .test(bruto)
    ) return null;

    normalizado = bruto
      .replace(/\./g, '')
      .replace(',', '.');

  } else if (
    /^\d{1,3}(?:\.\d{3})+$/.test(bruto)
  ) {

    normalizado = bruto.replace(/\./g, '');

  }

  if (!/^\d+(?:\.\d{1,2})?$/.test(normalizado)) {
    return null;
  }

  const resultado = centavos(normalizado);

  return (
    Number.isSafeInteger(resultado) &&
    resultado >= 0
  ) ? resultado : null;

}


function prepararFiltroValor(modo, valor, limite) {

  if (!modo) {

    return {
      filtro: null,
      erro: '',
    };

  }

  const primeiro = interpretarValorFiltro(valor);

  const segundo = interpretarValorFiltro(limite);

  if (primeiro === null) {

    return {
      filtro: null,
      erro: 'Informe um valor monetário válido.',
    };

  }

  if (modo === 'entre') {

    if (segundo === null) {

      return {
        filtro: null,
        erro: 'Informe o valor máximo.',
      };

    }

    if (segundo < primeiro) {

      return {
        filtro: null,
        erro: 'O valor máximo deve ser maior ou igual ao mínimo.',
      };

    }

  }

  return {

    filtro: {
      modo,
      minimo: primeiro,
      maximo: modo === 'entre'
        ? segundo
        : null,
    },

    erro: '',

  };

}


function aplicarFiltroValor(
  query,
  extrato,
  filtro
) {

  if (!filtro) return query;

  const coluna = extrato
    ? 'valor_original'
    : 'valor_pago';

  const decimal = numero =>
    (numero / 100).toFixed(2);

  const minimo = decimal(filtro.minimo);

  const negativo = decimal(-filtro.minimo);

  const maximo = filtro.maximo === null
    ? null
    : decimal(filtro.maximo);

  const maximoNegativo = filtro.maximo === null
    ? null
    : decimal(-filtro.maximo);

  if (!extrato) {

    switch (filtro.modo) {

      case 'exato':
        return query.eq(coluna, minimo);

      case 'entre':
        return query
          .gte(coluna, minimo)
          .lte(coluna, maximo);

      case 'menor':
        return query.lt(coluna, minimo);

      case 'maior':
        return query.gt(coluna, minimo);

      default:
        return query;

    }

  }

  // Movimentacoes bancarias podem ter valores
  // positivos ou negativos.
  // A pesquisa considera o valor absoluto.

  switch (filtro.modo) {

    case 'exato':

      return query.or(
        `${coluna}.eq.${minimo},` +
        `${coluna}.eq.${negativo}`
      );

    case 'entre':

      return query.or(
        `and(${coluna}.gte.${minimo},` +
        `${coluna}.lte.${maximo}),` +
        `and(${coluna}.gte.${maximoNegativo},` +
        `${coluna}.lte.${negativo})`
      );

    case 'menor':

      return query
        .gt(coluna, negativo)
        .lt(coluna, minimo);

    case 'maior':

      return query.or(
        `${coluna}.gt.${minimo},` +
        `${coluna}.lt.${negativo}`
      );

    default:

      return query;

  }

}



function useRegistros(
  sessao,
  tipo,
  atualizacao,
  filtrosManuais = false
) {
  const [pagina, setPagina] = useState(0);
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  const [filtro, setFiltro] = useState('');

  const [abaConciliacao, setAbaConciliacao] =
    useState('nao_conciliados');

  const [filtroValor, setFiltroValor] =
    useState(null);


  const [filtroClassificacao, setFiltroClassificacao] =
    useState('');
  const [registros, setRegistros] = useState([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setPagina(0);
      setTermo(busca.trim());
    }, 350);

    return () => clearTimeout(timer);
  }, [busca]);

  useEffect(() => {
    let vigente = true;

    async function carregar() {
      setCarregando(true);
      setErro('');

      try {
        const extrato = tipo === 'extrato';

        const tabela = extrato
          ? 'cb_vw_saldos_extratos'
          : 'cb_vw_saldos_titulos';

        const campoData = extrato
          ? 'data_transacao'
          : 'data_pagamento';

        const campoId = extrato
          ? 'extrato_transacao_id'
          : 'titulo_pago_id';

        const campoBusca = extrato
          ? 'descricao_original'
          : 'fornecedor_nome';

        let query = supabase
          .from(tabela)
          .select('*', { count: 'exact' })
          .eq('empresa_id', sessao.empresa_id)
          .eq('instituicao_id', sessao.instituicao_id)
          .eq('conta_bancaria_id', sessao.conta_bancaria_id)
          .eq('ativo', true)
          .gte(campoData, sessao.periodo_inicio)
          .lte(campoData, sessao.periodo_fim);

        if (termo) {
          query = query.ilike(
            campoBusca,
            `%${termo}%`
          );
        }

        if (filtro && extrato) {
          query = query.eq('natureza', filtro);
        }

        if (filtroClassificacao && extrato) {
          query = query.eq(
            'status_classificacao',
            filtroClassificacao
          );
        }

        if (filtrosManuais) {

          const campoStatus = extrato
            ? 'status_conciliacao_titulos'
            : 'status_conciliacao';

          if (abaConciliacao === 'conciliados') {

            query = query.eq(
              campoStatus,
              'conciliado'
            );

          } else {

            query = query.in(
              campoStatus,
              ['pendente', 'parcial']
            );

          }

          query = aplicarFiltroValor(
            query,
            extrato,
            filtroValor
          );

        }

        const { data, error, count } = await query
          .order(campoData, { ascending: true })
          .order(campoId, { ascending: true })
          .range(
            pagina * LIMITE,
            pagina * LIMITE + LIMITE - 1
          );

        if (error) throw error;

        if (vigente) {
          setRegistros(data ?? []);
          setTotal(count ?? 0);
        }

      } catch (e) {
        if (vigente) {
          setRegistros([]);
          setTotal(0);
          setErro(
            e?.message || 'Erro ao consultar registros.'
          );
        }
      } finally {
        if (vigente) setCarregando(false);
      }
    }

    carregar();

    return () => {
      vigente = false;
    };

  }, [
    sessao,
    tipo,
    pagina,
    termo,
    filtro,
    filtroClassificacao,
    atualizacao,
    filtrosManuais,
    abaConciliacao,
    filtroValor,
  ]);

  useEffect(() => {

    setPagina(0);

  }, [filtrosManuais, sessao.id, sessao.empresa_id]);

  useEffect(() => {

    if (carregando || erro) return;

    const ultimaPagina = Math.max(
      0,
      Math.ceil(total / LIMITE) - 1
    );

    if (pagina > ultimaPagina) {
      setPagina(ultimaPagina);
    }

  }, [pagina, total, carregando, erro]);

  return {
    pagina, setPagina,
    busca, setBusca,

    abaConciliacao,

    setAbaConciliacao: valor => {

      setPagina(0);
      setAbaConciliacao(valor);

    },

    filtroValor,

    setFiltroValor: valor => {

      setPagina(0);
      setFiltroValor(valor);

    },

    termo,
    filtro,
    setFiltro: valor => {
      setPagina(0);
      setFiltro(valor);
    },
    filtroClassificacao,

    setFiltroClassificacao: valor => {
      setPagina(0);
      setFiltroClassificacao(valor);
    },

    registros,
    total,
    carregando,
    erro,
  };
}



function chaveClassificacao(sessao) {

  return JSON.stringify([
    sessao.empresa_id,
    sessao.id,
    String(sessao.versao),
    sessao.status_sessao,
    sessao.instituicao_id,
    sessao.conta_bancaria_id,
    sessao.periodo_inicio,
    sessao.periodo_fim,
    sessao.moeda,
  ]);

}

function elegivelClassificacao(item) {

  return Boolean(
    item?.extrato_transacao_id &&
    item.ativo === true &&
    item.status_identificacao === 'confirmada' &&
    item.valor_alocado != null &&
    Number(item.valor_alocado) === 0
  );

}

function consultarEscopoClassificacao(sessao) {

  return supabase
    .from('cb_vw_saldos_extratos')
    .select('*')
    .eq('empresa_id', sessao.empresa_id)
    .eq('instituicao_id', sessao.instituicao_id)
    .eq('conta_bancaria_id', sessao.conta_bancaria_id)
    .eq('moeda', sessao.moeda)
    .eq('ativo', true)
    .eq('status_identificacao', 'confirmada')
    .eq('valor_alocado', 0)
    .gte('data_transacao', sessao.periodo_inicio)
    .lte('data_transacao', sessao.periodo_fim);

}

async function buscarProximaClassificacao(
  sessao,
  filtros,
  cursor
) {

  if (
    filtros.filtroClassificacao === 'classificada'
  ) return null;

  const dataCursor = String(
    cursor.data_transacao ?? ''
  );

  const idCursor = String(
    cursor.extrato_transacao_id ?? ''
  );

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dataCursor) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idCursor)
  ) {

    throw new Error(
      'Cursor da movimentação inválido.'
    );

  }

  let consulta = consultarEscopoClassificacao(sessao)
    .in(
      'status_classificacao',
      ['pendente', 'sugerida', 'conflito']
    );

  if (filtros.termo) {

    consulta = consulta.ilike(
      'descricao_original',
      `%${filtros.termo}%`
    );

  }

  if (filtros.filtro) {

    consulta = consulta.eq(
      'natureza',
      filtros.filtro
    );

  }

  if (filtros.filtroClassificacao) {

    consulta = consulta.eq(
      'status_classificacao',
      filtros.filtroClassificacao
    );

  }

  const { data, error } = await consulta

    .or(
      `data_transacao.gt.${dataCursor},` +
      `and(data_transacao.eq.${dataCursor},` +
      `extrato_transacao_id.gt.${idCursor})`
    )

    .order(
      'data_transacao',
      { ascending: true }
    )

    .order(
      'extrato_transacao_id',
      { ascending: true }
    )

    .limit(1);

  if (error) throw error;

  if (!Array.isArray(data)) {

    throw new Error(
      'Resposta inválida da consulta sequencial.'
    );

  }

  const proximo = data[0] ?? null;

  if (!proximo) return null;

  if (
    !elegivelClassificacao(proximo) ||
    proximo.empresa_id !== sessao.empresa_id ||
    proximo.instituicao_id !== sessao.instituicao_id ||
    proximo.conta_bancaria_id !== sessao.conta_bancaria_id ||
    proximo.moeda !== sessao.moeda ||
    !['pendente', 'sugerida', 'conflito']
      .includes(proximo.status_classificacao) ||
    proximo.extrato_transacao_id === idCursor
  ) {

    throw new Error(
      'Movimentação incompatível com a sequência.'
    );

  }

  return proximo;

}


function ClassificacaoManual({
  item,
  sessao,
  dados,
  onFechar,
  onSalvar,
  onPular,
  onOcupado,
  sequencial,
  bloqueado,
  avancando,
  pendenteAvanco,
}) {
  const [registro, setRegistro] = useState(null);
  const [categoriaId, setCategoriaId] = useState('');
  const [subcategoriaId, setSubcategoriaId] = useState('');
  const [justificativa, setJustificativa] = useState('');

  const [aprendizado, setAprendizado] =
    useState('individual');

  const [padrao, setPadrao] = useState('');

  const [tipoCorrespondencia, setTipoCorrespondencia] =
    useState('prefixo');

  const [prioridade, setPrioridade] = useState('100');

  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const [descarte, setDescarte] =
    useState('');

  const [gravado, setGravado] =
    useState(false);

  const [requerRecarga, setRequerRecarga] =
    useState(false);

  const travaClassificacao = useRef(false);

  const contextoAtual = useRef(null);

  const chaveContexto =
    chaveClassificacao(sessao);

  useLayoutEffect(() => {

    contextoAtual.current = {
      chave: chaveContexto,
      podeEditar: dados.permissoes?.editar === true,
      bloqueado,
    };

    return () => {
      contextoAtual.current = null;
    };

  }, [
    chaveContexto,
    dados.permissoes?.editar,
    bloqueado,
  ]);

  const podeEditar =
    dados.permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';

  useEffect(() => {
    let vigente = true;

    async function carregar() {
      try {
        const { data, error } = await supabase
          .from('cb_extrato_transacoes')
          .select(`
            id, empresa_id, instituicao_id,
            conta_bancaria_id, natureza, valor,
            descricao_original, descricao_normalizada,
            data_transacao,
            categoria_id, subcategoria_id,
            status_classificacao, status_identificacao,
            atualizado_em, ativo, moeda
          `)
          .eq('empresa_id', sessao.empresa_id)
          .eq('instituicao_id', sessao.instituicao_id)
          .eq('conta_bancaria_id', sessao.conta_bancaria_id)
          .eq('id', item.extrato_transacao_id)
          .eq('ativo', true)
          .eq('moeda', sessao.moeda)
          .gte('data_transacao', sessao.periodo_inicio)
          .lte('data_transacao', sessao.periodo_fim)
          .single();

        if (error) throw error;

        if (
          data?.id !== item.extrato_transacao_id ||
          data.empresa_id !== sessao.empresa_id ||
          data.instituicao_id !== sessao.instituicao_id ||
          data.conta_bancaria_id !== sessao.conta_bancaria_id ||
          data.moeda !== sessao.moeda ||
          data.ativo !== true ||
          data.status_identificacao !== 'confirmada' ||
          data.status_classificacao !==
            item.status_classificacao
        ) {

          throw new Error(
            'Movimentação alterada. Atualize a lista.'
          );

        }

        if (vigente) {
          setRegistro(data);
          setPadrao(data.descricao_normalizada || '');
          setCategoriaId(data.categoria_id || '');
          setSubcategoriaId(data.subcategoria_id || '');
        }

      } catch (e) {
        if (vigente) {
          setErro(e.message || 'Erro ao consultar movimentação.');
        }
      } finally {
        if (vigente) setCarregando(false);
      }
    }

    carregar();

    return () => {
      vigente = false;
    };

  }, [
    item.extrato_transacao_id,
    chaveContexto,
  ]);

  const subsCompativeis = (dados.subcategorias ?? [])
    .filter(s =>
      s.empresa_id === sessao.empresa_id &&
      s.ativo &&
      registro &&
      (
        s.natureza === registro.natureza ||
        (
          s.natureza === 'ambas' &&
          ['entrada', 'saida'].includes(registro.natureza)
        )
      )
    );

  const categorias = (dados.categorias ?? [])
    .filter(c =>
      c.empresa_id === sessao.empresa_id &&
      c.ativo &&
      subsCompativeis.some(s => s.categoria_id === c.id)
    )
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  const subcategorias = subsCompativeis
    .filter(s => s.categoria_id === categoriaId)
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  const subSelecionada = subcategorias.find(
    s => s.id === subcategoriaId
  );

  const tratamentos = {
    titulos_pagos: 'Conciliação com títulos pagos',
    recebiveis: 'Validação de recebíveis',
    despesa_bancaria: 'Despesas bancárias',
    transferencia_propria: 'Transferência de mesma titularidade',
    operacao_financeira: 'Operação financeira',
    depositos: 'Validação de depósitos',
    estorno: 'Estorno ou devolução',
    validacao_manual: 'Validação manual',
    informativo: 'Registro informativo',
  };

  const formularioAlterado = Boolean(
    registro &&
    !gravado &&
    !pendenteAvanco &&
    (
      categoriaId !== (registro.categoria_id || '') ||
      subcategoriaId !== (registro.subcategoria_id || '') ||
      justificativa !== '' ||
      aprendizado !== 'individual' ||
      padrao !== (registro.descricao_normalizada || '') ||
      tipoCorrespondencia !== 'prefixo' ||
      prioridade !== '100'
    )
  );

  const ocupadoClassificacao =
    salvando || avancando || carregando;

  function solicitarSaida(acao) {

    if (
      ocupadoClassificacao ||
      travaClassificacao.current
    ) return;

    if (formularioAlterado) {

      setDescarte(acao);
      return;

    }

    if (acao === 'pular') {

      if (
        bloqueado ||
        pendenteAvanco ||
        !podeEditar
      ) return;

      onPular?.();

    } else {

      onFechar?.();

    }

  }

  async function salvar(evento) {

    evento.preventDefault();

    const continuar =
      evento.nativeEvent?.submitter?.value ===
        'proxima' && sequencial;

    if (
      ocupadoClassificacao ||
      bloqueado ||
      pendenteAvanco ||
      gravado ||
      requerRecarga ||
      descarte ||
      travaClassificacao.current ||
      !registro ||
      !podeEditar ||
      registro.id !== item.extrato_transacao_id ||
      contextoAtual.current?.chave !== chaveContexto ||
      contextoAtual.current?.podeEditar !== true
    ) return;

    if (!subSelecionada || !justificativa.trim()) {
      setErro('Informe a subcategoria e a justificativa.');
      return;
    }

    if (aprendizado !== 'individual') {
      const numeroPrioridade = Number(prioridade);

      if (
        !Number.isInteger(numeroPrioridade) ||
        numeroPrioridade < 1 ||
        numeroPrioridade > 999999
      ) {
        setErro('Prioridade deve estar entre 1 e 999999.');
        return;
      }
    }

    if (
      aprendizado === 'padrao' &&
      (
        padrao.trim().length < 3 ||
        padrao.trim().length > 1000
      )
    ) {
      setErro('O padrão deve possuir de 3 a 1000 caracteres.');
      return;
    }

    if (!registro.atualizado_em) {
      setErro('Versão do registro indisponível.');
      return;
    }

    travaClassificacao.current = true;

    setSalvando(true);
    setErro('');

    onOcupado?.(true);

    let rpcIniciada = false;

    try {

      const [consultaSessao, consultaExtrato] =
        await Promise.all([

          supabase
            .from('cb_sessoes_conciliacao')
            .select(
              'id,empresa_id,versao,status_sessao,' +
              'instituicao_id,conta_bancaria_id,' +
              'periodo_inicio,periodo_fim,moeda'
            )
            .eq('empresa_id', sessao.empresa_id)
            .eq('id', sessao.id)
            .single(),

          consultarEscopoClassificacao(sessao)
            .eq('extrato_transacao_id', registro.id)
            .single(),

        ]);

      if (consultaSessao.error) {
        throw consultaSessao.error;
      }

      if (consultaExtrato.error) {
        throw consultaExtrato.error;
      }

      if (
        !consultaSessao.data ||
        chaveClassificacao(consultaSessao.data) !==
          chaveContexto ||
        contextoAtual.current?.chave !== chaveContexto ||
        contextoAtual.current?.podeEditar !== true ||
        contextoAtual.current?.bloqueado ||
        !elegivelClassificacao(consultaExtrato.data) ||
        consultaExtrato.data.extrato_transacao_id !==
          registro.id ||
        consultaExtrato.data.status_classificacao !==
          registro.status_classificacao
      ) {

        throw new Error(
          'O contexto foi alterado. Atualize a lista.'
        );

      }

      rpcIniciada = true;
      const { data, error } = await supabase.rpc(
        'cppro_cb_classificar_manual',
        {
          p_extrato_id: registro.id,
          p_subcategoria_id: subSelecionada.id,
          p_justificativa: justificativa.trim(),
          p_aprendizado: aprendizado,

          p_padrao:
            aprendizado === 'padrao'
              ? padrao.trim()
              : null,

          p_tipo_correspondencia:
            aprendizado === 'exata'
              ? 'exata'
              : tipoCorrespondencia,

          p_prioridade:
            aprendizado === 'individual'
              ? 100
              : Number(prioridade),
          p_atualizado_em_esperado: registro.atualizado_em,
        }
      );

      if (error) throw error;

      if (
        data?.status !== 'sucesso' ||
        data?.extrato_id !== registro.id ||
        data?.status_classificacao !== 'classificada'
      ) {
        throw new Error('Classificação não confirmada pelo servidor.');
      }

      setGravado(true);

      onSalvar(data, continuar);

    } catch (e) {

      setRequerRecarga(true);

      setErro(
        (
          e.code === '40001'
            ? 'Registro alterado por outro usuário.'
            : e.message ||
              'Erro ao classificar movimentação.'
        ) +
        (
          rpcIniciada
            ? ' Confira a situação do registro antes de repetir.'
            : ' Feche e atualize a lista antes de tentar novamente.'
        )
      );

    } finally {

      travaClassificacao.current = false;

      setSalvando(false);

      onOcupado?.(false);

    }
  }

  return (
    <section className="rounded-xl border border-blue-200
      bg-white p-5 space-y-4">

      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold text-blue-950">
          Classificar movimentação bancária
        </h3>

        <button
          type="button"
          disabled={ocupadoClassificacao}
          onClick={() => solicitarSaida('fechar')}
          className="rounded-lg border px-3 py-2 text-sm"
        >
          Fechar
        </button>
      </div>

      {carregando && (
        <Loader2 className="animate-spin text-blue-900"/>
      )}

      {erro && (
        <p role="alert" className="rounded-lg bg-red-50
          p-3 text-sm text-red-700">
          {erro}
        </p>
      )}

      {registro && (
        <form onSubmit={salvar} className="space-y-4">

          {registro.status_classificacao === 'sugerida' && (
            <div className="rounded-lg border border-blue-200
              bg-blue-50 p-3 text-sm text-blue-900">

              <p className="font-semibold">
                Classificação sugerida pelo motor
              </p>

              <p className="mt-1">
                Confira a categoria e a subcategoria
                preenchidas. Você pode confirmar a sugestão
                ou corrigir a classificação.
              </p>

              <p className="mt-1 text-xs">
                Mantenha o modo individual caso não deseje
                criar outra regra de aprendizagem.
              </p>

            </div>
          )}

          <div className="rounded-lg bg-slate-50 p-4">
            <p className="text-xs text-slate-500">
              {dataBR(registro.data_transacao)}
            </p>

            <p className="font-semibold text-slate-800">
              {registro.descricao_original}
            </p>

            <p className={
              'mt-2 text-xl font-bold ' +
              (Number(registro.valor) < 0
                ? 'text-red-700'
                : 'text-emerald-700')
            }>
              {moeda(registro.valor)}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Status: {registro.status_classificacao}
            </p>
          </div>

          <fieldset
            disabled={
              ocupadoClassificacao ||
              bloqueado ||
              pendenteAvanco ||
              gravado ||
              requerRecarga ||
              Boolean(descarte) ||
              !podeEditar
            }
            className="space-y-4"
          >

            <div className="grid gap-4 md:grid-cols-2">

              <label className="space-y-2">
                <span className="text-sm font-medium">
                  Categoria
                </span>

                <select
                  required
                  className={campo}
                  value={categoriaId}
                  onChange={e => {
                    setCategoriaId(e.target.value);
                    setSubcategoriaId('');
                  }}
                >
                  <option value="">Selecione</option>
                  {categorias.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.codigo} — {c.nome}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-2">
                <span className="text-sm font-medium">
                  Subcategoria
                </span>

                <select
                  required
                  disabled={!categoriaId}
                  className={campo}
                  value={subcategoriaId}
                  onChange={e =>
                    setSubcategoriaId(e.target.value)
                  }
                >
                  <option value="">Selecione</option>
                  {subcategorias.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.codigo} — {s.nome}
                    </option>
                  ))}
                </select>
              </label>

            </div>

            {subSelecionada && (
              <div className="rounded-lg bg-blue-50
                p-3 text-sm text-blue-900">

                <p className="font-semibold">
                  Tratamento financeiro
                </p>

                <p>
                  {tratamentos[subSelecionada.tratamento] ||
                    subSelecionada.tratamento}
                </p>

                {subSelecionada.exige_documentacao && (
                  <p className="mt-2 text-xs">
                    Esta classificação exige documentação
                    na etapa de validação financeira.
                  </p>
                )}

              </div>
            )}

            <label className="block space-y-2">
              <span className="text-sm font-medium">
                Justificativa obrigatória
              </span>

              <textarea
                required
                rows={3}
                maxLength={2000}
                className={campo}
                value={justificativa}
                onChange={e =>
                  setJustificativa(e.target.value)
                }
                placeholder="Informe a finalidade da movimentação..."
              />
            </label>


            <section className="space-y-4 rounded-xl
              border border-blue-200 bg-blue-50/40 p-4">

              <div>
                <h4 className="font-semibold text-blue-950">
                  Aprendizagem supervisionada
                </h4>

                <p className="mt-1 text-xs text-slate-600">
                  Escolha como o sistema deverá reutilizar
                  esta classificação no futuro.
                </p>
              </div>

              <div className="grid gap-2 md:grid-cols-3">

                {[
                  [
                    'individual',
                    'Somente esta movimentação',
                    'Não cria regra de aprendizagem.'
                  ],
                  [
                    'exata',
                    'Descrição exata',
                    'Reconhece descrições iguais.'
                  ],
                  [
                    'padrao',
                    'Aprender por padrão',
                    'Reconhece descrições por critérios textuais.'
                  ],
                ].map(([id, titulo, descricao]) => (

                  <label
                    key={id}
                    className={
                      'cursor-pointer rounded-lg border p-3 ' +
                      (aprendizado === id
                        ? 'border-blue-600 bg-white ring-1 ring-blue-200'
                        : 'border-slate-200 bg-white')
                    }
                  >

                    <div className="flex items-start gap-2">

                      <input
                        type="radio"
                        name="aprendizado"
                        value={id}
                        checked={aprendizado === id}
                        onChange={() => setAprendizado(id)}
                        className="mt-1 text-blue-700"
                      />

                      <div>
                        <p className="text-sm font-medium">
                          {titulo}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {descricao}
                        </p>
                      </div>

                    </div>

                  </label>

                ))}

              </div>

              {aprendizado === 'exata' && (
                <div className="rounded-lg border bg-white p-3">

                  <p className="text-xs text-slate-500">
                    Descrição normalizada de referência
                  </p>

                  <p className="mt-1 break-words text-sm font-medium">
                    {registro.descricao_normalizada}
                  </p>

                </div>
              )}

              {aprendizado === 'padrao' && (

                <div className="grid gap-3 md:grid-cols-2">

                  <label className="block space-y-2">

                    <span className="text-sm font-medium">
                      Tipo de correspondência
                    </span>

                    <select
                      className={campo}
                      value={tipoCorrespondencia}
                      onChange={e =>
                        setTipoCorrespondencia(e.target.value)
                      }
                    >

                      <option value="exata">
                        Descrição exata
                      </option>

                      <option value="prefixo">
                        Começa com
                      </option>

                      <option value="contem">
                        Contém
                      </option>

                      <option value="sufixo">
                        Termina com
                      </option>

                    </select>

                  </label>

                  <label className="block space-y-2">

                    <span className="text-sm font-medium">
                      Padrão de reconhecimento
                    </span>

                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={1000}
                      className={campo}
                      value={padrao}
                      onChange={e => setPadrao(e.target.value)}
                    />

                  </label>

                </div>

              )}

              {aprendizado !== 'individual' && (

                <>

                  <label className="block max-w-xs space-y-2">

                    <span className="text-sm font-medium">
                      Prioridade da regra
                    </span>

                    <input
                      type="number"
                      required
                      min={1}
                      max={999999}
                      step={1}
                      className={campo}
                      value={prioridade}
                      onChange={e =>
                        setPrioridade(e.target.value)
                      }
                    />

                  </label>

                  <div className="rounded-lg border
                    border-amber-200 bg-amber-50 p-3
                    text-xs text-amber-900">

                    <p className="font-semibold">
                      Aprendizagem sujeita à homologação
                    </p>

                    <p className="mt-1">
                      Uma nova regra será criada como rascunho
                      ou uma regra equivalente será reutilizada.
                      Nenhuma nova regra será ativada
                      automaticamente por esta operação.
                    </p>

                    <p className="mt-2">
                      Escopo: empresa atual, instituição bancária
                      e natureza desta movimentação.
                    </p>

                  </div>

                </>

              )}

            </section>

            <div className="grid gap-2 sm:grid-cols-2">

              {sequencial && (

                <button
                  type="submit"
                  value="proxima"
                  disabled={
                    ocupadoClassificacao ||
                    gravado ||
                    !subSelecionada ||
                    !justificativa.trim()
                  }
                  className="flex items-center
                    justify-center gap-2 rounded-lg
                    bg-[#00365e] px-4 py-3
                    text-sm font-medium text-white
                    disabled:opacity-40 sm:col-span-2"
                >

                  {salvando
                    ? <Loader2 size={17}
                        className="animate-spin"/>
                    : <CheckCircle2 size={17}/>}

                  Salvar e classificar próxima

                </button>

              )}

              <button
                type="submit"
                value="fechar"
                disabled={
                  ocupadoClassificacao ||
                  gravado ||
                  !subSelecionada ||
                  !justificativa.trim()
                }
                className="flex items-center
                  justify-center gap-2 rounded-lg
                  border border-blue-200 bg-white
                  px-4 py-3 text-sm font-medium
                  text-blue-950 disabled:opacity-40"
              >

                {salvando
                  ? 'Classificando...'
                  : 'Salvar e fechar'}

              </button>

            </div>

          </fieldset>

          <p className="text-xs text-slate-500">
            {aprendizado === 'individual'
              ? 'Classificação individual, sem aprendizagem.'
              : 'Classificação com aprendizagem supervisionada. A nova regra dependerá de homologação.'}
          </p>

        </form>
      )}


      {sequencial &&
        !gravado &&
        !pendenteAvanco &&
        !requerRecarga && (

        <button
          type="button"
          disabled={
            ocupadoClassificacao ||
            Boolean(descarte) ||
            bloqueado ||
            !podeEditar
          }
          onClick={() => solicitarSaida('pular')}
          className="w-full rounded-lg border
            px-4 py-2.5 text-sm font-medium
            text-slate-700 disabled:opacity-40"
        >

          Pular movimentação

        </button>

      )}

      {descarte && (

        <div role="alert"
          className="space-y-3 rounded-xl
            border border-amber-200
            bg-amber-50 p-4">

          <h4 className="font-semibold text-amber-950">
            Existem alterações não salvas
          </h4>

          <p className="text-sm text-amber-900">
            Os campos preenchidos serão descartados.
            Nenhuma classificação será gravada.
          </p>

          <div className="flex flex-wrap gap-2">

            <button
              type="button"
              onClick={() => setDescarte('')}
              className="rounded-lg border
                bg-white px-4 py-2 text-sm"
            >
              Continuar editando
            </button>

            <button
              type="button"
              disabled={ocupadoClassificacao}
              onClick={() => {

                if (travaClassificacao.current) return;

                const acao = descarte;

                setDescarte('');

                if (acao === 'pular') {

                  onPular?.();

                } else {

                  onFechar?.();

                }

              }}
              className="rounded-lg bg-amber-700
                px-4 py-2 text-sm text-white
                disabled:opacity-40"
            >

              {descarte === 'pular'
                ? 'Descartar e pular'
                : 'Descartar e fechar'}

            </button>

          </div>

        </div>

      )}

    </section>
  );
}



function FiltrosConciliacaoManual({
  lista,
  extrato,
}) {

  const [modo, setModo] = useState(
    lista.filtroValor?.modo || ''
  );

  const [valor, setValor] = useState(
    lista.filtroValor
      ? (lista.filtroValor.minimo / 100)
          .toFixed(2).replace('.', ',')
      : ''
  );

  const [limite, setLimite] = useState(
    lista.filtroValor?.maximo != null
      ? (lista.filtroValor.maximo / 100)
          .toFixed(2).replace('.', ',')
      : ''
  );

  const [erroValor, setErroValor] =
    useState('');

  const nomeTabela = extrato
    ? 'movimentações bancárias'
    : 'títulos pagos';

  function limparValor() {

    setModo('');
    setValor('');
    setLimite('');
    setErroValor('');

    lista.setFiltroValor(null);

  }

  function aplicarValor() {

    const resultado = prepararFiltroValor(
      modo,
      valor,
      limite
    );

    setErroValor(resultado.erro);

    if (resultado.erro) return;

    lista.setFiltroValor(resultado.filtro);

  }

  const filtroAtivo = lista.filtroValor;

  const rotulos = {

    exato: 'Valor exato',
    entre: 'Entre',
    menor: 'Menor que',
    maior: 'Maior que',

  };

  return (

    <div className="space-y-3 border-t pt-3">

      {/* Sub-abas de conciliacao */}

      <div
        role="group"
        aria-label={
          'Status da conciliação de ' +
          nomeTabela
        }
        className="grid grid-cols-2 gap-1
          rounded-lg border bg-slate-100 p-1"
      >

        {[
          ['conciliados', 'Conciliados'],
          ['nao_conciliados', 'Não conciliados'],
        ].map(([id, titulo]) => (

          <button
            key={id}
            type="button"
            aria-pressed={
              lista.abaConciliacao === id
            }
            onClick={() =>
              lista.setAbaConciliacao(id)
            }
            className={
              'min-h-[40px] rounded-md px-2 ' +
              'py-2 text-xs font-medium ' +
              'transition-colors sm:text-sm ' +
              (
                lista.abaConciliacao === id
                  ? 'bg-[#00365e] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white'
              )
            }
          >

            {titulo}

          </button>

        ))}

      </div>

      {/* Pesquisa monetaria */}

      <div className="space-y-2">

        <div className="flex items-center
          justify-between gap-2">

          <span className="text-xs
            font-medium text-slate-600">

            Filtrar por valor

          </span>

          {filtroAtivo && (

            <button
              type="button"
              onClick={limparValor}
              className="flex items-center gap-1
                text-xs text-blue-900
                hover:underline"
            >

              <Eraser size={13}/>

              Limpar valor

            </button>

          )}

        </div>

        <form
          className="space-y-2"
          onSubmit={evento => {

            evento.preventDefault();

            aplicarValor();

          }}
        >

          <select
            aria-label={
              'Tipo de filtro monetário de ' +
              nomeTabela
            }
            className={campo}
            value={modo}
            onChange={evento => {

              const proximo =
                evento.target.value;

              setModo(proximo);
              setErroValor('');

              if (!proximo) {

                limparValor();

              } else if (proximo !== 'entre') {

                setLimite('');

              }

            }}
          >

            <option value="">
              Todos os valores
            </option>

            <option value="exato">
              Valor exato
            </option>

            <option value="entre">
              Está entre
            </option>

            <option value="menor">
              Menor que
            </option>

            <option value="maior">
              Maior que
            </option>

          </select>

          {modo && (

            <div className={
              'grid gap-2 ' +
              (
                modo === 'entre'
                  ? 'sm:grid-cols-2'
                  : 'grid-cols-1'
              )
            }>

              <label className="space-y-1">

                <span className="text-xs
                  text-slate-500">

                  {modo === 'entre'
                    ? 'Valor mínimo (R$)'
                    : 'Valor (R$)'}

                </span>

                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={24}
                  value={valor}
                  placeholder="0,00"
                  className={campo}
                  onChange={evento => {

                    setValor(evento.target.value);

                    setErroValor('');

                  }}
                />

              </label>

              {modo === 'entre' && (

                <label className="space-y-1">

                  <span className="text-xs
                    text-slate-500">

                    Valor máximo (R$)

                  </span>

                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={24}
                    value={limite}
                    placeholder="0,00"
                    className={campo}
                    onChange={evento => {

                      setLimite(
                        evento.target.value
                      );

                      setErroValor('');

                    }}
                  />

                </label>

              )}

            </div>

          )}

          {modo && (

            <div className="flex flex-wrap gap-2">

              <button
                type="submit"
                className="flex flex-1
                  items-center justify-center
                  gap-2 rounded-lg bg-[#00365e]
                  px-3 py-2.5 text-xs
                  font-medium text-white"
              >

                <Search size={15}/>

                Aplicar filtro

              </button>

              <button
                type="button"
                onClick={limparValor}
                className="rounded-lg border
                  px-3 py-2.5 text-xs
                  font-medium text-slate-600
                  hover:bg-slate-50"
              >

                Limpar

              </button>

            </div>

          )}

        </form>

        {erroValor && (

          <p role="alert"
            className="rounded-lg bg-red-50
              p-2 text-xs text-red-700">

            {erroValor}

            {filtroAtivo && (
              ' O filtro anterior permanece aplicado.'
            )}

          </p>

        )}

        {filtroAtivo && (

          <div role="status"
            className="break-words rounded-lg
              bg-blue-50 px-3 py-2 text-xs
              font-medium text-blue-900">

            Filtro aplicado:

            {' '}{rotulos[filtroAtivo.modo]}

            {' '}{moeda(
              filtroAtivo.minimo / 100
            )}

            {filtroAtivo.modo === 'entre' && (

              ' até ' + moeda(
                filtroAtivo.maximo / 100
              )

            )}

          </div>

        )}

      </div>

    </div>

  );

}


function ListaFinanceira({
  sessao,
  tipo,
  atualizacao,
  selecionados,
  onSelecionar,
  selecaoHabilitada,
  dados,
  onClassificar,
  filtrosManuais = false,
}) {
  const extrato = tipo === 'extrato';

  const lista = useRegistros(
    sessao,
    tipo,
    atualizacao,
    filtrosManuais
  );

  const Icone = extrato ? Landmark : FileText;

  const paginas = Math.max(
    1,
    Math.ceil(lista.total / LIMITE)
  );

  return (
    <section className="min-w-0 overflow-hidden
      rounded-xl border bg-white">

      <header className="space-y-3 border-b p-4">

        <div className="flex items-center
          justify-between gap-2">

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">

            <Icone size={19}/>

            {extrato
              ? 'Movimentações bancárias'
              : 'Títulos pagos'}
          </h3>

          <span className="text-xs text-slate-500">
            {lista.total.toLocaleString('pt-BR')} registros
          </span>

        </div>

        <div className="flex items-center justify-between
          rounded-lg bg-blue-50 px-3 py-2 text-xs
          font-medium text-blue-900">

          <span>
            {Object.keys(selecionados).length}
            {' selecionado(s)'}
          </span>

          <span>
            {somarSelecao(selecionados) === null
              ? 'Total fora do limite'
              : moeda(somarSelecao(selecionados) / 100)}
          </span>

        </div>

        <label className="flex items-center gap-2">
          <Search size={17} className="text-slate-400"/>

          <input
            className={campo}
            value={lista.busca}
            aria-label={
              extrato
                ? 'Buscar movimentações'
                : 'Buscar fornecedores'
            }
            onChange={e => lista.setBusca(e.target.value)}
            placeholder={
              extrato
                ? 'Buscar descrição...'
                : 'Buscar fornecedor...'
            }
          />
        </label>

        {extrato && (
          <select
            className={campo}
            aria-label="Natureza da movimentação"
            value={lista.filtro}
            onChange={e => lista.setFiltro(e.target.value)}
          >
            <option value="">Todas as movimentações</option>
            <option value="entrada">Créditos</option>
            <option value="saida">Débitos</option>
            <option value="informativo">Informativos</option>
          </select>
        )}

        {extrato && (
          <div className="space-y-1">

            <label
              htmlFor="filtro-classificacao"
              className="text-xs font-medium text-slate-600"
            >
              Status da classificação
            </label>

            <select
              id="filtro-classificacao"
              className={campo}
              value={lista.filtroClassificacao}
              onChange={e =>
                lista.setFiltroClassificacao(e.target.value)
              }
            >
              <option value="">
                Todas as classificações
              </option>

              <option value="pendente">
                Pendentes de classificação
              </option>

              <option value="sugerida">
                Classificações sugeridas
              </option>

              <option value="classificada">
                Classificadas
              </option>

              <option value="conflito">
                Conflitos de classificação
              </option>

            </select>

          </div>
        )}

        {filtrosManuais && (

          <FiltrosConciliacaoManual
            key={
              sessao.empresa_id + ':' +
              sessao.id + ':' + tipo
            }
            lista={lista}
            extrato={extrato}
          />

        )}

      </header>

      <div className="max-h-[65vh] min-h-[320px]
        overflow-auto">

        {lista.carregando ? (

          <div className="flex justify-center p-10">
            <Loader2 className="animate-spin text-blue-900"/>
          </div>

        ) : lista.erro ? (

          <div role="alert" className="m-4 flex gap-2
            rounded-lg bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={18}/>
            {lista.erro}
          </div>

        ) : lista.registros.length === 0 ? (

          <p className="p-10 text-center
            text-sm text-slate-500">
            Nenhum registro encontrado.
          </p>

        ) : (

          <table className="w-full text-left text-sm">

            <thead className="sticky top-0
              bg-slate-100 text-xs text-slate-600">

              <tr>
                <th className="w-10 p-3">
                  <span className="sr-only">Selecionar</span>
                </th>
                <th className="p-3">Data</th>
                <th className="p-3">
                  {extrato ? 'Descrição' : 'Fornecedor'}
                </th>
                <th className="p-3 text-right">Valor</th>
              </tr>

            </thead>

            <tbody className="divide-y">

              {lista.registros.map(item => {

                const valor = extrato
                  ? item.valor_original
                  : item.valor_pago;

                const chave = extrato
                  ? item.extrato_transacao_id
                  : item.titulo_pago_id;

                const status = extrato
                  ? item.status_conciliacao_titulos
                  : item.status_conciliacao;

                const marcado = Boolean(
                  selecionados[chave]
                );

                const selecionavel =
                  selecaoHabilitada &&
                  podeSelecionar(item, extrato, dados);

                return (
                  <tr
                    key={chave}
                    className={
                      marcado
                        ? 'bg-blue-50'
                        : 'hover:bg-slate-50'
                    }
                  >

                    <td className="p-3 align-top">

                      <input
                        type="checkbox"
                        checked={marcado}
                        disabled={!marcado && !selecionavel}
                        aria-label={
                          'Selecionar ' +
                          (extrato
                            ? item.descricao_original
                            : item.fornecedor_nome)
                        }
                        title={
                          selecionavel || marcado
                            ? 'Selecionar registro'
                            : 'Registro indisponível para seleção'
                        }
                        onChange={() =>
                          onSelecionar(item, tipo)
                        }
                        className="h-4 w-4 cursor-pointer
                          rounded border-slate-300
                          text-blue-700
                          disabled:cursor-not-allowed
                          disabled:opacity-40"
                      />

                    </td>

                    <td className="whitespace-nowrap
                      p-3 align-top text-xs text-slate-600">

                      {dataBR(
                        extrato
                          ? item.data_transacao
                          : item.data_pagamento
                      )}
                    </td>

                    <td className="break-words p-3">

                      <p className="text-sm font-medium">
                        {extrato
                          ? item.descricao_original
                          : item.fornecedor_nome}
                      </p>

                      {!extrato && (
                        <p className="mt-1 text-xs
                          text-slate-500">
                          NF: {item.nota_fiscal || '—'}
                          {' | Parcela: '}
                          {item.parcela || '—'}
                        </p>
                      )}

                      <p className="mt-1 text-xs
                        text-slate-500">

                        Conciliação: {
                          (status || 'pendente')
                            .replaceAll('_', ' ')
                        }

                      </p>

                      {extrato && (
                        <div className="mt-2 flex
                          flex-wrap items-center gap-1">

                          <span className="text-xs text-slate-500">
                            Classificação:
                          </span>

                          <span className={
                            'rounded-full px-2 py-1 ' +
                            'text-xs font-medium ' +
                            ({
                              pendente:
                                'bg-amber-100 text-amber-800',
                              sugerida:
                                'bg-blue-100 text-blue-800',
                              classificada:
                                'bg-green-100 text-green-800',
                              conflito:
                                'bg-red-100 text-red-800',
                            }[item.status_classificacao] ||
                              'bg-slate-100 text-slate-700')
                          }>

                            {{
                              pendente: 'Pendente',
                              sugerida: 'Sugerida',
                              classificada: 'Classificada',
                              conflito: 'Conflito',
                            }[item.status_classificacao] ||
                              item.status_classificacao}

                          </span>

                        </div>
                      )}

                      {extrato && (
                        <div className="mt-2 space-y-1">

                          {item.subcategoria_id && (
                            <p className="text-xs font-medium
                              text-blue-900">
                              {(dados.subcategorias ?? [])
                                .find(s =>
                                  s.id === item.subcategoria_id
                                )?.nome || 'Subcategoria cadastrada'}
                            </p>
                          )}

                          {selecaoHabilitada &&
                            item.ativo &&
                            item.status_identificacao === 'confirmada' &&
                            Number(item.valor_alocado ?? 0) === 0 && (

                            <button
                              type="button"
                              disabled={
                                lista.busca.trim() !==
                                lista.termo
                              }
                              onClick={() => onClassificar(
                                item,
                                {
                                  termo: lista.termo,
                                  filtro: lista.filtro,
                                  filtroClassificacao:
                                    lista.filtroClassificacao,
                                }
                              )}
                              className="rounded border
                                border-blue-200 px-2.5 py-1.5
                                text-xs font-medium text-blue-900
                                hover:bg-blue-50"
                            >
                              {item.status_classificacao === 'classificada'
                                ? 'Reclassificar'
                                : item.status_classificacao === 'sugerida'
                                  ? 'Revisar sugestão'
                                  : item.status_classificacao === 'conflito'
                                    ? 'Resolver conflito'
                                    : 'Classificar'}
                            </button>

                          )}

                        </div>
                      )}

                    </td>

                    <td className={
                      'whitespace-nowrap p-3 text-right ' +
                      'align-top font-medium ' +
                      (extrato && Number(valor) < 0
                        ? 'text-red-700'
                        : extrato && Number(valor) > 0
                          ? 'text-emerald-700'
                          : 'text-slate-800')
                    }>

                      {moeda(valor)}

                      <p className="mt-1 text-xs
                        font-normal text-slate-500">
                        Disponível: {
                          moeda(item.saldo_disponivel)
                        }
                      </p>

                    </td>

                  </tr>
                );

              })}

            </tbody>

          </table>

        )}

      </div>

      <footer className="flex flex-wrap items-center
        justify-between gap-2 border-t p-3">

        <button
          type="button"
          disabled={lista.pagina === 0 || lista.carregando}
          onClick={() => lista.setPagina(p => p - 1)}
          className="flex items-center gap-1 rounded-lg
            border px-3 py-2 text-xs disabled:opacity-40"
        >
          <ChevronLeft size={15}/>
          Anterior
        </button>

        <span className="text-xs text-slate-500">
          Página {lista.pagina + 1} de {paginas}
        </span>

        <button
          type="button"
          disabled={
            lista.carregando ||
            lista.pagina + 1 >= paginas
          }
          onClick={() => lista.setPagina(p => p + 1)}
          className="flex items-center gap-1 rounded-lg
            border px-3 py-2 text-xs disabled:opacity-40"
        >
          Próxima
          <ChevronRight size={15}/>
        </button>

      </footer>

    </section>
  );
}

export default function PainelOperacional({
  sessao,
  dados,
  onVoltar,
}) {
  const [atualizacao, setAtualizacao] = useState(0);

  const [etapaAtiva, setEtapaAtiva] =
    useState('classificacao');

  // Preferencia visual por empresa e sessao.
  // Nenhum dado financeiro e armazenado.

  const chaveGuia =
    `cppro:guia:${sessao.empresa_id}:${sessao.id}`;

  const [preferenciaGuia, setPreferenciaGuia] =
    useState(null);

  const [painelGuia, setPainelGuia] =
    useState(null);

  const [tourAtual, setTourAtual] =
    useState(null);

  const painelGuiaVisivel =
    painelGuia?.chave !== chaveGuia ||
    painelGuia.aberto;

  function abrirPainelGuia() {

    setPainelGuia({

      chave: chaveGuia,

      aberto: true,

    });

  }

  function ocultarPainelGuia() {

    setPainelGuia({

      chave: chaveGuia,

      aberto: false,

    });

  }

  function fecharTour() {

    setTourAtual(null);

    requestAnimationFrame(() => {

      document
        .getElementById('cb-reabrir-guia')
        ?.focus({ preventScroll: true });

    });

  }



  const guiaAtivo = (() => {

    if (preferenciaGuia?.chave === chaveGuia) {

      return preferenciaGuia.ativo;

    }

    try {

      return sessionStorage.getItem(chaveGuia) === '1';

    } catch {

      return false;

    }

  })();



  const [subabas, setSubabas] = useState({

    classificacao: 'lote',
    conciliacao: 'motor',
    configuracoes: 'regras',

  });

  const [listaMobile, setListaMobile] =
    useState('extrato');




  const [loteAtivo, setLoteAtivo] = useState(false);
  const [aprovacaoAtiva, setAprovacaoAtiva] = useState(false);
  const [motorAtivo, setMotorAtivo] = useState(false);
  const [conciliacaoAtiva, setConciliacaoAtiva] = useState(false);

  const [modalConciliacao, setModalConciliacao] =
    useState(null);

  const chaveModalConciliacao =
    `${sessao.empresa_id}:${sessao.id}`;

  const modalConciliacaoAberto =
    modalConciliacao === chaveModalConciliacao;


  const [historicoAtivo, setHistoricoAtivo] = useState(false);

  const [tratamentoAtivo, setTratamentoAtivo] =
    useState(false);

  const [itemClassificacao, setItemClassificacao] =
    useState(null);

  const [mensagemClassificacao, setMensagemClassificacao] =
    useState('');

  const [filaClassificacao, setFilaClassificacao] =
    useState(null);

  const [classificacaoOcupada, setClassificacaoOcupada] =
    useState(false);

  const [avancandoClassificacao, setAvancandoClassificacao] =
    useState(false);

  const [erroSequencia, setErroSequencia] =
    useState('');

  const [resumoFila, setResumoFila] =
    useState(null);

  const filaRef = useRef(null);

  const travaSequencia = useRef(false);

  const contextoClassificacaoRef = useRef(null);

  const contextoClassificacao =
    chaveClassificacao(sessao);

  const outroProcessamentoClassificacao = Boolean(
    loteAtivo ||
    aprovacaoAtiva ||
    motorAtivo ||
    conciliacaoAtiva ||
    historicoAtivo ||
    tratamentoAtivo ||
    modalConciliacaoAberto
  );

  useLayoutEffect(() => {

    contextoClassificacaoRef.current = {
      chave: contextoClassificacao,
      podeEditar: dados?.permissoes?.editar === true,
      bloqueado: outroProcessamentoClassificacao,
    };

    return () => {
      contextoClassificacaoRef.current = null;
    };

  }, [
    contextoClassificacao,
    dados?.permissoes?.editar,
    outroProcessamentoClassificacao,
  ]);

  function atualizarFila(fila) {

    filaRef.current = fila;
    setFilaClassificacao(fila);

  }

  function contextoFilaValido(fila) {

    return Boolean(
      fila &&
      filaRef.current?.id === fila.id &&
      fila.contexto ===
        contextoClassificacaoRef.current?.chave &&
      contextoClassificacaoRef.current?.podeEditar === true &&
      !contextoClassificacaoRef.current?.bloqueado
    );

  }

  function abrirClassificacao(item, filtros) {

    if (
      navegacaoBloqueada ||
      filaRef.current ||
      !selecaoHabilitada ||
      !elegivelClassificacao(item) ||
      item.empresa_id !== sessao.empresa_id ||
      item.instituicao_id !== sessao.instituicao_id ||
      item.conta_bancaria_id !== sessao.conta_bancaria_id ||
      item.moeda !== sessao.moeda ||
      !globalThis.crypto?.randomUUID
    ) return;

    limparSelecao();

    setMensagemClassificacao('');
    setErroSequencia('');
    setResumoFila(null);

    atualizarFila({

      id: crypto.randomUUID(),

      contexto: contextoClassificacao,

      filtros: {
        termo: filtros?.termo || '',
        filtro: filtros?.filtro || '',
        filtroClassificacao:
          filtros?.filtroClassificacao || '',
      },

      cursor: item,

      classificadas: 0,

      puladas: 0,

      pendenteAvanco: false,

      sequencial: (
        classificacaoManualVisivel &&
        item.status_classificacao !== 'classificada' &&
        filtros?.filtroClassificacao !== 'classificada'
      ),

    });

    setItemClassificacao(item);

  }

  function finalizarFila(fila, concluida) {

    if (!fila) return;

    setResumoFila({
      classificadas: fila.classificadas,
      puladas: fila.puladas,
      concluida,
    });

    atualizarFila(null);

    setItemClassificacao(null);
    setErroSequencia('');

    atualizarPainel();

  }

  function fecharClassificacao() {

    if (
      classificacaoOcupada ||
      avancandoClassificacao ||
      travaSequencia.current
    ) return;

    finalizarFila(filaRef.current, false);

  }

  async function avancarClassificacao(fila) {

    if (
      travaSequencia.current ||
      !fila?.pendenteAvanco
    ) return;

    if (!contextoFilaValido(fila)) {

      setErroSequencia(
        'O contexto da fila foi alterado. Feche e atualize.'
      );

      return;

    }

    travaSequencia.current = true;

    setAvancandoClassificacao(true);
    setErroSequencia('');

    try {

      const proxima =
        await buscarProximaClassificacao(
          sessao,
          fila.filtros,
          fila.cursor
        );

      if (!contextoFilaValido(fila)) {

        throw new Error(
          'O contexto da sequência foi alterado.'
        );

      }

      if (!proxima) {

        finalizarFila(fila, true);
        return;

      }

      atualizarFila({
        ...fila,
        cursor: proxima,
        pendenteAvanco: false,
      });

      setItemClassificacao(proxima);

    } catch (e) {

      if (filaRef.current?.id === fila.id) {

        setErroSequencia(
          (e.message ||
            'Erro ao consultar a próxima movimentação.') +
          ' Nenhuma gravação será repetida.'
        );

      }

    } finally {

      travaSequencia.current = false;
      setAvancandoClassificacao(false);

    }

  }

  function concluirClassificacao(
    resultado,
    continuar = false
  ) {

    const fila = filaRef.current;

    if (
      !fila ||
      fila.pendenteAvanco ||
      resultado?.status !== 'sucesso' ||
      resultado?.status_classificacao !== 'classificada' ||
      resultado?.extrato_id !==
        fila.cursor.extrato_transacao_id
    ) return;

    const atualizada = {
      ...fila,
      classificadas: fila.classificadas + 1,
      pendenteAvanco: true,
    };

    atualizarFila(atualizada);

    if (!contextoFilaValido(atualizada)) {

      atualizarFila(null);
      setItemClassificacao(null);
      setErroSequencia('');
      setResumoFila(null);
      atualizarPainel();

      return;

    }

    setMensagemClassificacao(
      resultado?.regra_aprendizado_id
        ? 'Movimentação classificada. Regra de aprendizagem registrada ou reutilizada com sucesso.'
        : 'Movimentação classificada com sucesso.'
    );

    if (!continuar || !fila.sequencial) {

      finalizarFila(atualizada, false);
      return;

    }

    atualizarPainel();

    void avancarClassificacao(atualizada);

  }

  function pularClassificacao() {

    const fila = filaRef.current;

    if (
      classificacaoOcupada ||
      avancandoClassificacao ||
      travaSequencia.current ||
      !fila?.sequencial ||
      fila.pendenteAvanco ||
      !contextoFilaValido(fila)
    ) return;

    const atualizada = {
      ...fila,
      puladas: fila.puladas + 1,
      pendenteAvanco: true,
    };

    atualizarFila(atualizada);

    void avancarClassificacao(atualizada);

  }

  useEffect(() => {

    const fila = filaRef.current;

    if (
      fila &&
      !classificacaoOcupada &&
      !avancandoClassificacao &&
      (
        fila.contexto !== contextoClassificacao ||
        dados?.permissoes?.editar !== true
      )
    ) {

      atualizarFila(null);

      setItemClassificacao(null);
      setErroSequencia('');
      setResumoFila(null);
      setMensagemClassificacao('');

    }

  }, [
    contextoClassificacao,
    dados?.permissoes?.editar,
    classificacaoOcupada,
    avancandoClassificacao,
  ]);

  const [extratosSelecionados, setExtratosSelecionados] =
    useState({});

  const [titulosSelecionados, setTitulosSelecionados] =
    useState({});

  const selecaoHabilitada =
    dados?.permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';

  const navegacaoBloqueada =
    classificacaoOcupada ||
    avancandoClassificacao ||
    modalConciliacaoAberto ||

    loteAtivo ||
    aprovacaoAtiva ||
    motorAtivo ||
    conciliacaoAtiva ||
    historicoAtivo ||
    tratamentoAtivo ||
    Boolean(itemClassificacao);

  const progressoSessao = useProgressoSessao(
    sessao,
    atualizacao,
    navegacaoBloqueada
  );

  const subabaAtiva = subabas[etapaAtiva];

  const classificacaoManualVisivel =
    etapaAtiva === 'classificacao' &&
    subabas.classificacao === 'manual';

  const conciliacaoManualVisivel =
    etapaAtiva === 'conciliacao' &&
    subabas.conciliacao === 'manual';

  function alterarSubaba(novaSubaba) {

    if (navegacaoBloqueada) return;

    const opcoes =
      SUBABAS_CONCILIACAO[etapaAtiva] || [];

    if (!opcoes.some(x => x.id === novaSubaba)) {
      return;
    }

    setSubabas(anterior => ({

      ...anterior,

      [etapaAtiva]: novaSubaba,

    }));

  }

  useEffect(() => {

    setTourAtual(null);

  }, [chaveGuia, navegacaoBloqueada]);

  function alterarGuia(ativo) {

    if (navegacaoBloqueada) return;

    setPreferenciaGuia({

      chave: chaveGuia,

      ativo,

    });

    setTourAtual(null);

    if (ativo) {

      abrirPainelGuia();

    } else {

      ocultarPainelGuia();

    }



    try {

      if (ativo) {

        sessionStorage.setItem(chaveGuia, '1');

      } else {

        sessionStorage.removeItem(chaveGuia);

      }

    } catch {

      // A orientacao continua funcionando sem armazenamento.

    }

  }

  function navegarGuia(tarefa) {

    if (
      navegacaoBloqueada ||
      progressoSessao.carregando ||
      !progressoSessao.dados
    ) return;

    const etapasPermitidas = [

      'classificacao',
      'conciliacao',
      'tratamentos',
      'revisao',
      'encerramento',
      'relatorios',

    ];

    if (!etapasPermitidas.includes(tarefa?.etapa)) {

      return;

    }

    if (
      tarefa.etapa === 'encerramento' &&
      progressoSessao.dados.encerramentoDisponivel !== true
    ) {

      return;

    }

    if (tarefa.subaba) {

      const opcoes =
        SUBABAS_CONCILIACAO[tarefa.etapa] || [];

      if (!opcoes.some(
        item => item.id === tarefa.subaba
      )) {

        return;

      }

      setSubabas(anterior => ({

        ...anterior,

        [tarefa.etapa]: tarefa.subaba,

      }));

    }

    setEtapaAtiva(tarefa.etapa);

    ocultarPainelGuia();

    setTourAtual({

      chave: chaveGuia,

      tarefa,

    });

  }

  function alterarEtapa(novaEtapa) {

    if (!navegacaoBloqueada) {
      setEtapaAtiva(novaEtapa);
    }

  }

  const resumoSelecao = useMemo(() => {
    const quantidadeExtratos =
      Object.keys(extratosSelecionados).length;

    const quantidadeTitulos =
      Object.keys(titulosSelecionados).length;

    const totalExtratos =
      somarSelecao(extratosSelecionados);

    const totalTitulos =
      somarSelecao(titulosSelecionados);

    const valoresValidos =
      totalExtratos !== null &&
      totalTitulos !== null &&
      Number.isSafeInteger(totalExtratos - totalTitulos);

    const diferenca = valoresValidos
      ? totalExtratos - totalTitulos
      : null;

    return {
      quantidadeExtratos,
      quantidadeTitulos,
      totalExtratos,
      totalTitulos,
      diferenca,
      valoresValidos,

      modalidade: obterModalidade(
        quantidadeExtratos,
        quantidadeTitulos
      ),

      equilibrado:
        quantidadeExtratos > 0 &&
        quantidadeTitulos > 0 &&
        valoresValidos &&
        diferenca === 0,
    };

  }, [extratosSelecionados, titulosSelecionados]);

  function abrirModalConciliacao() {

    if (
      navegacaoBloqueada ||
      !selecaoHabilitada ||
      !conciliacaoManualVisivel ||
      !resumoSelecao.equilibrado
    ) return;

    setModalConciliacao(
      chaveModalConciliacao
    );

  }

  function fecharModalConciliacao() {

    if (conciliacaoAtiva) return;

    setModalConciliacao(null);

  }

  function concluirModalConciliacao() {

    setModalConciliacao(null);

    atualizarPainel();

  }

  function limparSelecao() {
    setExtratosSelecionados({});
    setTitulosSelecionados({});
  }

  function selecionarRegistro(item, tipo) {
    const extrato = tipo === 'extrato';

    const id = extrato
      ? item.extrato_transacao_id
      : item.titulo_pago_id;

    const atualizar = extrato
      ? setExtratosSelecionados
      : setTitulosSelecionados;

    atualizar(anterior => {
      const proximo = { ...anterior };

      if (proximo[id]) {
        delete proximo[id];
        return proximo;
      }

      if (
        !id ||
        !selecaoHabilitada ||
        !podeSelecionar(item, extrato, dados)
      ) {
        return anterior;
      }

      proximo[id] = {
        id,
        centavos: centavos(item.saldo_disponivel),
        classificacao: item.status_classificacao,
        descricao: extrato
          ? item.descricao_original
          : item.fornecedor_nome,
      };

      return proximo;
    });
  }

  function atualizarPainel() {
    limparSelecao();
    setAtualizacao(v => v + 1);
  }
  const [indicadores, setIndicadores] = useState(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);

  const banco = dados.instituicoes.find(
    item => item.id === sessao.instituicao_id
  );

  const conta = dados.contas_bancarias.find(
    item => item.id === sessao.conta_bancaria_id
  );

  useEffect(() => {
    let vigente = true;

    async function carregar() {
      setCarregando(true);
      setErro('');

      try {
        const { data, error } = await supabase.rpc(
          'cppro_cb_indicadores_sessao',
          { p_sessao_id: sessao.id }
        );

        if (error) throw error;

        if (vigente) setIndicadores(data);

      } catch (e) {
        if (vigente) {
          setIndicadores(null);
          setErro(e?.message || 'Erro nos indicadores.');
        }
      } finally {
        if (vigente) setCarregando(false);
      }
    }

    carregar();

    return () => {
      vigente = false;
    };

  }, [sessao.id, atualizacao]);

  return (
    <div className="space-y-4">

      <header className="flex flex-wrap items-center
        justify-between gap-4 rounded-xl border
        bg-white p-4">

        <div className="flex items-center gap-3">

          <button
            type="button"
            disabled={navegacaoBloqueada}
            onClick={onVoltar}
            aria-label="Voltar para sessões"
            className="rounded-lg border p-2.5"
          >
            <ArrowLeft size={20}/>
          </button>

          <div>

            <h2 className="text-xl font-bold text-blue-950">
              Conciliação — {banco?.nome || 'Banco'}
            </h2>

            <p className="text-sm text-slate-500">
              {conta?.identificacao || 'Conta bancária'}
              {' · '}
              {dataBR(sessao.periodo_inicio)}
              {' a '}
              {dataBR(sessao.periodo_fim)}
              {' · '}
              {sessao.moeda || 'BRL'}
            </p>

          </div>

        </div>

        <div className="flex flex-wrap items-center gap-2">

          <span className="rounded-full bg-blue-50
            px-3 py-1.5 text-xs font-medium text-blue-900">

            {statusSessao[sessao.status_sessao] ||
              sessao.status_sessao}

          </span>

          <button

            type="button"

            disabled={navegacaoBloqueada}

            aria-pressed={guiaAtivo}

            onClick={() => {

              if (guiaAtivo) {

                abrirPainelGuia();

              } else {

                alterarGuia(true);

              }

            }}

            className={

              'flex items-center justify-center gap-2 ' +
              'rounded-lg px-3 py-2 text-sm font-medium ' +
              'disabled:opacity-40 ' +

              (guiaAtivo

                ? 'border border-blue-200 ' +
                  'bg-blue-50 text-blue-900'

                : 'bg-[#00365e] text-white ' +
                  'hover:bg-blue-950')

            }

          >

            <IconeGuiaCPPRO size={17}/>

            {guiaAtivo

              ? 'Abrir assistente'

              : 'Conciliação guiada'}

          </button>

          <button
            type="button"
            disabled={navegacaoBloqueada}
            onClick={atualizarPainel}
            className="flex items-center gap-2 rounded-lg
              border px-3 py-2 text-sm"
          >
            <RefreshCw size={15}/>
            Atualizar
          </button>

        </div>

      </header>

      <IndicadoresSessao
        estado={progressoSessao}
        bloqueado={navegacaoBloqueada}
        onAtualizar={atualizarPainel}
        onNavegar={alterarEtapa}
      />






















      {resumoFila && (

        <section role="status"
          className="space-y-3 rounded-xl
            border border-blue-200 bg-white p-4">

          <div className="flex items-center
            justify-between gap-3">

            <h3 className="font-semibold text-blue-950">

              {resumoFila.concluida
                ? 'Sequência concluída'
                : 'Classificação encerrada'}

            </h3>

            <button
              type="button"
              onClick={() => setResumoFila(null)}
              className="rounded-lg border
                px-3 py-2 text-xs"
            >

              Fechar resumo

            </button>

          </div>

          <div className="grid grid-cols-2 gap-3">

            <Indicador
              titulo="Classificadas"
              valor={resumoFila.classificadas}
            />

            <Indicador
              titulo="Puladas"
              valor={resumoFila.puladas}
            />

          </div>

          {resumoFila.concluida && (

            <p className="rounded-lg bg-green-50
              p-3 text-sm text-green-800">

              Não existem outras movimentações
              elegíveis após o cursor atual,
              considerando os filtros da sequência.

            </p>

          )}

          {resumoFila.puladas > 0 && (

            <p className="text-xs text-amber-800">

              As movimentações puladas não foram
              modificadas e poderão ser
              classificadas posteriormente.

            </p>

          )}

        </section>

      )}


      {mensagemClassificacao && (
        <p role="status" className="rounded-lg
          border border-green-200 bg-green-50 p-3
          text-sm text-green-800">
          {mensagemClassificacao}
        </p>
      )}



{itemClassificacao && filaClassificacao && (

        <ModalOperacional

          key={'classificacao-' + filaClassificacao.id}

          titulo="Classificar movimentação bancária"

          tamanho="medio"

          ocupado={
            classificacaoOcupada ||
            avancandoClassificacao
          }

          fecharComEscape={false}

        >

          <div className="space-y-3">

            {filaClassificacao.sequencial && (

              <div className="space-y-3 rounded-xl
                border border-blue-200 bg-blue-50 p-3">

                <h3 className="text-sm font-bold
                  text-blue-950">

                  Classificação sequencial

                </h3>

                <div className="grid grid-cols-3 gap-2">

                  {[
                    ['Classificadas',
                      filaClassificacao.classificadas],
                    ['Puladas',
                      filaClassificacao.puladas],
                    ['Percorridas',
                      filaClassificacao.classificadas +
                      filaClassificacao.puladas],
                  ].map(([titulo, valor], indice) => (

                    <div
                      key={titulo}
                      className="rounded-lg bg-white p-2"
                    >

                      <p className="text-xs text-slate-500">
                        {titulo}
                      </p>

                      <p className={
                        'text-xl font-bold ' +
                        (
                          indice === 0
                            ? 'text-green-700'
                            : indice === 1
                              ? 'text-amber-700'
                              : 'text-blue-950'
                        )
                      }>

                        {valor}

                      </p>

                    </div>

                  ))}

                </div>

                {(filaClassificacao.classificadas +
                  filaClassificacao.puladas) > 0 && (

                  <div className="flex h-2
                    overflow-hidden rounded-full
                    bg-slate-200">

                    <div
                      className="bg-green-600"
                      style={{
                        width: `${
                          filaClassificacao.classificadas /
                          (
                            filaClassificacao.classificadas +
                            filaClassificacao.puladas
                          ) * 100
                        }%`,
                      }}
                    />

                    <div
                      className="bg-amber-500"
                      style={{
                        width: `${
                          filaClassificacao.puladas /
                          (
                            filaClassificacao.classificadas +
                            filaClassificacao.puladas
                          ) * 100
                        }%`,
                      }}
                    />

                  </div>

                )}

                <p className="text-xs text-slate-500">

                  Distribuição dos registros percorridos.

                </p>

                <p className="break-words
                  text-xs text-blue-900">

                  Busca: {
                    filaClassificacao.filtros.termo ||
                    'Todas'
                  }

                  {' | Natureza: '}

                  {
                    filaClassificacao.filtros.filtro ||
                    'Todas'
                  }

                  {' | Classificação: '}

                  {
                    filaClassificacao.filtros
                      .filtroClassificacao ||
                    'Não classificadas'
                  }

                </p>

              </div>

            )}

            {avancandoClassificacao && (

              <p role="status"
                className="flex items-center gap-2
                  rounded-lg bg-blue-50 p-3
                  text-sm text-blue-900">

                <Loader2 size={18}
                  className="animate-spin"/>

                Consultando próxima movimentação...

              </p>

            )}

            {erroSequencia && (

              <div role="alert"
                className="space-y-2 rounded-lg
                  bg-amber-50 p-3 text-sm
                  text-amber-900">

                <p>{erroSequencia}</p>

                <button
                  type="button"
                  disabled={
                    avancandoClassificacao ||
                    classificacaoOcupada ||
                    outroProcessamentoClassificacao ||
                    !selecaoHabilitada ||
                    filaClassificacao.contexto !==
                      contextoClassificacao
                  }
                  className="rounded-lg border
                    bg-white px-3 py-2
                    disabled:opacity-40"
                  onClick={() => {
                    void avancarClassificacao(
                      filaRef.current
                    );
                  }}
                >

                  Tentar continuar a sequência

                </button>

              </div>

            )}

            <ClassificacaoManual

              key={itemClassificacao.extrato_transacao_id}

              item={itemClassificacao}

              sessao={sessao}

              dados={dados}

              onFechar={fecharClassificacao}

              onSalvar={concluirClassificacao}

              onPular={pularClassificacao}

              onOcupado={setClassificacaoOcupada}

              sequencial={
                filaClassificacao.sequencial
              }

              avancando={
                avancandoClassificacao
              }

              pendenteAvanco={
                filaClassificacao.pendenteAvanco
              }

              bloqueado={
                outroProcessamentoClassificacao ||
                filaClassificacao.contexto !==
                  contextoClassificacao
              }

            />

          </div>

        </ModalOperacional>

      )}


      {guiaAtivo && (

        <>

          <div

            hidden={!painelGuiaVisivel || Boolean(tourAtual)}

            className="fixed inset-x-2 bottom-2 z-40
              max-h-[85dvh] overflow-y-auto
              overscroll-contain rounded-xl
              bg-white shadow-2xl

              md:inset-x-auto md:bottom-4
              md:right-4 md:top-20
              md:w-[420px] md:max-w-[90vw]
              md:max-h-none"

          >

            <AssistenteConciliacao

              key={chaveGuia}

              sessao={sessao}

              estado={progressoSessao}

              etapaAtiva={etapaAtiva}

              subabaAtiva={subabaAtiva}

              bloqueado={navegacaoBloqueada}

              podeEditar={
                dados?.permissoes?.editar === true
              }

              onNavegar={navegarGuia}

              onAtualizar={atualizarPainel}

              onPausar={() => alterarGuia(false)}

              onOcultar={ocultarPainelGuia}

            />

          </div>

          {!painelGuiaVisivel && !tourAtual && (

            <button

              id="cb-reabrir-guia"

              type="button"

              onClick={abrirPainelGuia}

              aria-label="Abrir assistente de conciliação"

              className="fixed bottom-4 right-4
                z-40 flex items-center gap-2
                rounded-full bg-[#00365e]
                px-4 py-3 text-sm font-medium
                text-white shadow-lg
                hover:bg-blue-950
                focus-visible:ring-2
                focus-visible:ring-blue-400"

            >

              <IconeGuiaCPPRO size={20}/>

              <span>Assistente</span>

            </button>

          )}

          {tourAtual?.chave === chaveGuia &&
            !modalConciliacaoAberto &&
            !navegacaoBloqueada && (

              <TourInterativo

                key={
                  chaveGuia + ':' +
                  tourAtual.tarefa.id
                }

                tarefa={tourAtual.tarefa}

                onFechar={fecharTour}

              />

            )}

        </>

      )}

      <NavegacaoEtapas
        progresso={progressoSessao.dados}
        etapaAtiva={etapaAtiva}
        onAlterarEtapa={alterarEtapa}
        bloqueado={navegacaoBloqueada}
      />

      <NavegacaoSecundaria

        etapa={etapaAtiva}

        ativa={subabaAtiva}

        onAlterar={alterarSubaba}

        bloqueado={navegacaoBloqueada}

      />





      <div
        id="cb-etapa-classificacao"
        role="tabpanel"
        aria-labelledby={'cb-tab-' + (
          etapaAtiva === 'encerramento' &&
          'classificacao' === 'revisao'
            ? 'encerramento'
            : 'classificacao'
        )}
        hidden={etapaAtiva !== 'classificacao'}
        className="space-y-4"
      >

      <div
        id="cb-ferramenta-classificacao-lote"
          style={{ scrollMarginTop: 120 }}
        hidden={subabas.classificacao !== 'lote'}
      >
      <ClassificacaoLote
        sessao={sessao}
        dados={dados}
        bloqueado={
          Boolean(itemClassificacao) || aprovacaoAtiva || motorAtivo || conciliacaoAtiva || historicoAtivo || tratamentoAtivo
        }
        onOcupado={setLoteAtivo}
        onAlterar={atualizarPainel}
      />
      </div>

      <div
        id="cb-ferramenta-classificacao-sugestoes"
          style={{ scrollMarginTop: 120 }}
        hidden={subabas.classificacao !== 'sugestoes'}
      >
      <AprovacaoSugestoes
        sessao={sessao}
        dados={dados}
        bloqueado={
          Boolean(itemClassificacao) || loteAtivo || motorAtivo || conciliacaoAtiva || historicoAtivo || tratamentoAtivo
        }
        onOcupado={setAprovacaoAtiva}
        onAlterar={atualizarPainel}
      />
      </div>

      <div className="rounded-xl border
        border-blue-100 bg-blue-50/50 p-3
        text-sm text-blue-900">

        Execute a classificação em lote,
        revise as sugestões e classifique
        manualmente as movimentações restantes.

      </div>

      </div>


      <div
        id="cb-etapa-conciliacao"
        role="tabpanel"
        aria-labelledby={'cb-tab-' + (
          etapaAtiva === 'encerramento' &&
          'conciliacao' === 'revisao'
            ? 'encerramento'
            : 'conciliacao'
        )}
        hidden={etapaAtiva !== 'conciliacao'}
        className="space-y-4"
      >

      <div
        id="cb-ferramenta-motor"
          style={{ scrollMarginTop: 120 }}
        hidden={subabas.conciliacao !== 'motor'}
      >
      <MotorSugestoes
        key={`motor-${sessao.id}`}
        sessao={sessao}
        atualizacao={atualizacao}
        bloqueado={
          loteAtivo ||
          aprovacaoAtiva ||
          conciliacaoAtiva ||
          Boolean(itemClassificacao)
        }
        onOcupado={setMotorAtivo}
        dados={dados}
        onConcluir={atualizarPainel}
      />
      </div>


        <div
          id="cb-ferramenta-historico"
          style={{ scrollMarginTop: 120 }}
          hidden={subabas.conciliacao !== 'historico'}
        >

      <HistoricoConciliacoes
        key={`historico-${sessao.id}`}
        sessao={sessao}
        atualizacao={atualizacao}

        dados={dados}
        onOcupado={setHistoricoAtivo}
        onAlterar={atualizarPainel}
        bloqueado={
          loteAtivo ||
          aprovacaoAtiva ||
          motorAtivo ||
          conciliacaoAtiva ||
          tratamentoAtivo || Boolean(itemClassificacao)
        }
      />

        </div>

      </div>


      <div
        id="cb-etapa-tratamentos"
          style={{ scrollMarginTop: 120 }}
        role="tabpanel"
        aria-labelledby={'cb-tab-' + (
          etapaAtiva === 'encerramento' &&
          'tratamentos' === 'revisao'
            ? 'encerramento'
            : 'tratamentos'
        )}
        hidden={etapaAtiva !== 'tratamentos'}
        className="space-y-4"
      >

      <PainelTratamentos
        key={`tratamentos-${sessao.id}`}
        sessao={sessao}
        atualizacao={atualizacao}

        permissoes={dados?.permissoes}

        onOcupado={setTratamentoAtivo}

        onAlterar={atualizarPainel}
        bloqueado={
          loteAtivo ||
          aprovacaoAtiva ||
          motorAtivo ||
          conciliacaoAtiva ||
          historicoAtivo ||
          Boolean(itemClassificacao)
        }
      />

      </div>


      <div
        id="cb-etapa-revisao"
          style={{ scrollMarginTop: 120 }}
        role="tabpanel"
        aria-labelledby={'cb-tab-' + (
          etapaAtiva === 'encerramento' &&
          'revisao' === 'revisao'
            ? 'encerramento'
            : 'revisao'
        )}
        hidden={etapaAtiva !== 'revisao' && etapaAtiva !== 'encerramento'}
        className="space-y-4"
      >

      <RevisaoEncerramento
        key={`revisao-${sessao.id}-${sessao.versao}`}

        modo={
          etapaAtiva === 'encerramento'
            ? 'encerramento'
            : 'revisao'
        }
        sessao={sessao}
        atualizacao={atualizacao}
        permissoes={dados?.permissoes}
        bloqueado={
          loteAtivo ||
          aprovacaoAtiva ||
          motorAtivo ||
          conciliacaoAtiva ||
          historicoAtivo ||
          tratamentoAtivo ||
          Boolean(itemClassificacao)
        }
        onOcupado={setTratamentoAtivo}
      />

      </div>


      <div
        id="cb-etapa-relatorios"
          style={{ scrollMarginTop: 120 }}
        role="tabpanel"
        aria-labelledby={'cb-tab-' + (
          etapaAtiva === 'encerramento' &&
          'relatorios' === 'revisao'
            ? 'encerramento'
            : 'relatorios'
        )}
        hidden={etapaAtiva !== 'relatorios'}
        className="space-y-4"
      >

      <RelatoriosConciliacao
        key={`relatorios-${sessao.id}-${sessao.versao}`}
        sessao={sessao}
        permissoes={dados?.permissoes}
        bloqueado={
          loteAtivo ||
          aprovacaoAtiva ||
          motorAtivo ||
          conciliacaoAtiva ||
          historicoAtivo ||
          tratamentoAtivo ||
          Boolean(itemClassificacao)
        }
        onOcupado={setTratamentoAtivo}
      />

      </div>


      <div
        id="cb-etapa-configuracoes"
        role="tabpanel"
        aria-labelledby={'cb-tab-' + (
          etapaAtiva === 'encerramento' &&
          'configuracoes' === 'revisao'
            ? 'encerramento'
            : 'configuracoes'
        )}
        hidden={etapaAtiva !== 'configuracoes'}
        className="space-y-4"
      >

      <div className="rounded-xl border
        border-slate-200 bg-white p-4">

        <h3 className="font-semibold text-blue-950">
          Configurações administrativas
        </h3>

        <p className="mt-1 text-sm text-slate-500">

          Gerencie os parâmetros e as regras
          utilizados no processo de conciliação.

        </p>

      </div>

      <div id="cb-ferramenta-regras" hidden={subabas.configuracoes !== 'regras'}>
      <fieldset disabled={navegacaoBloqueada}>
      <HomologacaoRegras
        sessao={sessao}
        dados={dados}
        onAlterar={atualizarPainel}
      />
      </fieldset>
      </div>

      <div
        id="cb-ferramenta-configuracao-motor"
        hidden={subabas.configuracoes !== 'motor'}
      >
      <ConfiguracaoMotor
        key={sessao.empresa_id}
        sessao={sessao}
        dados={dados}
        bloqueado={
          loteAtivo ||
          aprovacaoAtiva ||
          motorAtivo ||
          conciliacaoAtiva ||
          Boolean(itemClassificacao)
        }
        onAlterar={atualizarPainel}
      />
      </div>

      </div>


      <div

        id="cb-area-financeira"
          style={{ scrollMarginTop: 120 }}

        hidden={
          !classificacaoManualVisivel &&
          !conciliacaoManualVisivel
        }

        className="space-y-4"

      >

        {conciliacaoManualVisivel && (

          <div className="flex gap-1 rounded-xl
            border bg-white p-1 xl:hidden">

            {[
              ['extrato', 'Movimentações'],
              ['titulo', 'Títulos pagos'],
            ].map(([id, nome]) => (

              <button

                key={id}

                type="button"

                disabled={navegacaoBloqueada}

                aria-pressed={listaMobile === id}

                onClick={() => setListaMobile(id)}

                className={

                  'flex-1 rounded-lg px-3 py-2.5 ' +
                  'text-sm font-medium ' +
                  'disabled:opacity-50 ' +

                  (listaMobile === id

                    ? 'bg-[#00365e] text-white'

                    : 'text-slate-600 hover:bg-slate-50')

                }

              >

                {nome}

              </button>

            ))}

          </div>

        )}

        <div className={

          conciliacaoManualVisivel

            ? 'grid grid-cols-1 gap-4 xl:grid-cols-2'

            : 'grid grid-cols-1 gap-4'

        }>

          <div className={

            'min-w-0 ' +

            (conciliacaoManualVisivel &&
              listaMobile !== 'extrato'

              ? 'hidden xl:block'

              : '')

          }>

        <ListaFinanceira
          sessao={sessao}
          tipo="extrato"
          filtrosManuais={conciliacaoManualVisivel}
          atualizacao={atualizacao}
          selecionados={extratosSelecionados}
          onSelecionar={selecionarRegistro}
          selecaoHabilitada={
            selecaoHabilitada && !itemClassificacao && !loteAtivo && !aprovacaoAtiva && !motorAtivo && !conciliacaoAtiva && !historicoAtivo && !tratamentoAtivo
          }
          dados={dados}
          onClassificar={abrirClassificacao}
        />

          </div>

          <div

            hidden={!conciliacaoManualVisivel}

            className={

              'min-w-0 ' +

              (listaMobile !== 'titulo'

                ? 'hidden xl:block'

                : '')

            }

          >

        <ListaFinanceira
          sessao={sessao}
          tipo="titulo"
          filtrosManuais={conciliacaoManualVisivel}
          atualizacao={atualizacao}
          selecionados={titulosSelecionados}
          onSelecionar={selecionarRegistro}
          selecaoHabilitada={
            selecaoHabilitada && !itemClassificacao && !loteAtivo && !aprovacaoAtiva && !motorAtivo && !conciliacaoAtiva && !historicoAtivo && !tratamentoAtivo
          }
          dados={dados}
        />

          </div>

        </div>

        <div

          hidden={!conciliacaoManualVisivel}

          className="space-y-4"

        >

          <BarraSelecaoFinanceira

            resumo={resumoSelecao}

            bloqueado={navegacaoBloqueada}

            onLimpar={limparSelecao}

            onConferir={abrirModalConciliacao}

          />











        </div>

      </div>

      {modalConciliacaoAberto && (

        <ModalOperacional

          key={chaveModalConciliacao}

          titulo="Conferir conciliação manual"

          tamanho="grande"

          ocupado={conciliacaoAtiva}

          fecharComEscape={false}

          rodape={

            <div className="flex flex-wrap
              items-center justify-between gap-2">

              <p className="text-xs text-slate-500">

                Confira os registros e utilize
                a confirmação financeira acima.

              </p>

              <button

                type="button"

                disabled={conciliacaoAtiva}

                onClick={fecharModalConciliacao}

                className="rounded-lg border
                  px-4 py-2 text-sm font-medium
                  text-slate-700 hover:bg-slate-50
                  disabled:opacity-40"

              >

                Voltar à seleção

              </button>

            </div>

          }

        >

          <div className="space-y-4">

            <header className="flex items-center
              justify-between gap-3 rounded-xl
              border bg-white p-4">

              <div className="min-w-0">

                <h2 className="flex items-center
                  gap-2 text-lg font-bold
                  text-blue-950">

                  <Calculator size={20}/>

                  Conferir conciliação manual

                </h2>

                <p className="mt-1
                  text-xs text-slate-500">

                  {banco?.nome || 'Banco'}

                  {' · '}

                  {dataBR(sessao.periodo_inicio)}

                  {' a '}

                  {dataBR(sessao.periodo_fim)}

                </p>

              </div>

              <button

                type="button"

                disabled={conciliacaoAtiva}

                onClick={fecharModalConciliacao}

                aria-label="Fechar conferência"

                className="rounded-lg border
                  px-3 py-2 text-xs
                  text-slate-600 hover:bg-slate-50
                  disabled:opacity-40"

              >

                Fechar

              </button>

            </header>


          <div className="grid grid-cols-1
            gap-3 md:grid-cols-2">

            {[
              [
                'Movimentações bancárias',
                extratosSelecionados,
              ],
              [
                'Títulos pagos',
                titulosSelecionados,
              ],
            ].map(([titulo, registros]) => (

              <section

                key={titulo}

                className="min-w-0 rounded-xl
                  border bg-white p-3"

              >

                <h3 className="mb-3
                  text-sm font-semibold
                  text-blue-950">

                  {titulo}

                  <span className="ml-2
                    font-normal text-slate-500">

                    ({Object.keys(registros).length})

                  </span>

                </h3>

                <div className="max-h-48
                  space-y-2 overflow-y-auto">

                  {Object.values(registros)
                    .map(registro => (

                      <div

                        key={registro.id}

                        className="flex flex-wrap
                          items-center justify-between
                          gap-2 rounded-lg
                          bg-slate-50 p-2"

                      >

                        <p className="min-w-0 flex-1
                          break-words text-xs
                          text-slate-700">

                          {registro.descricao}

                        </p>

                        <span className="text-sm
                          font-semibold tabular-nums
                          text-blue-950">

                          {moeda(registro.centavos / 100)}

                        </span>

                      </div>

                    ))}

                </div>

              </section>

            ))}

          </div>


            <section className="rounded-xl border
        border-blue-200 bg-white p-4">

        <div className="mb-4 flex flex-wrap items-center
          justify-between gap-3">

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">
            <Calculator size={20}/>
            Composição da conciliação
          </h3>

          <button
            type="button"
            onClick={limparSelecao}
            disabled={navegacaoBloqueada}
            className="flex items-center gap-2 rounded-lg
              border px-3 py-2 text-sm"
          >
            <Eraser size={16}/>
            Limpar seleção
          </button>

        </div>

        {!selecaoHabilitada && (
          <p className="mb-4 rounded-lg bg-amber-50
            p-3 text-sm text-amber-800">
            A seleção exige uma sessão em andamento
            e permissão de edição.
          </p>
        )}

        <div className="grid grid-cols-2
          gap-3 lg:grid-cols-4">

          <Indicador
            titulo={
              'Extratos (' +
              resumoSelecao.quantidadeExtratos + ')'
            }
            valor={
              resumoSelecao.totalExtratos === null
                ? '—'
                : moeda(resumoSelecao.totalExtratos / 100)
            }
          />

          <Indicador
            titulo={
              'Títulos (' +
              resumoSelecao.quantidadeTitulos + ')'
            }
            valor={
              resumoSelecao.totalTitulos === null
                ? '—'
                : moeda(resumoSelecao.totalTitulos / 100)
            }
          />

          <div className="rounded-xl border bg-white p-4">

            <p className="text-xs text-slate-500">
              Diferença financeira
            </p>

            <p className={
              'mt-2 text-xl font-bold ' +
              (resumoSelecao.equilibrado
                ? 'text-emerald-700'
                : resumoSelecao.diferenca !== 0
                  ? 'text-red-700'
                  : 'text-slate-800')
            }>
              {resumoSelecao.diferenca === null
                ? '—'
                : moeda(resumoSelecao.diferenca / 100)}
            </p>

          </div>

          <Indicador
            titulo="Modalidade"
            valor={resumoSelecao.modalidade}
          />

        </div>

        <div
          role="status"
          className={
            'mt-4 flex items-center gap-2 rounded-lg ' +
            'p-3 text-sm ' +
            (resumoSelecao.equilibrado
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-slate-50 text-slate-600')
          }
        >

          {resumoSelecao.equilibrado
            ? <CheckCircle2 size={19}/>
            : <AlertCircle size={19}/>}

          {!resumoSelecao.valoresValidos
            ? 'Total fora do limite de precisão.'
            : resumoSelecao.equilibrado
              ? 'Valores financeiramente equilibrados.'
              : !resumoSelecao.quantidadeExtratos ||
                !resumoSelecao.quantidadeTitulos
                ? 'Selecione débitos e títulos pagos.'
                : 'Existe diferença entre os valores selecionados.'
          }

        </div>

        <p className="mt-3 text-xs text-slate-500">
          Os totais utilizam os saldos disponíveis
          dos registros selecionados.
          Equilíbrio financeiro não significa
          conciliação confirmada.
          Nenhum grupo será gravado nesta etapa.
        </p>

      </section>

            <ConciliacaoManual
        key={`manual-${sessao.id}`}
        sessao={sessao}
        dados={dados}
        selecionadosExtratos={extratosSelecionados}
        selecionadosTitulos={titulosSelecionados}
        bloqueado={
          loteAtivo ||
          aprovacaoAtiva ||
          motorAtivo || historicoAtivo || tratamentoAtivo || Boolean(itemClassificacao)
        }
        onOcupado={setConciliacaoAtiva}
        onConcluir={concluirModalConciliacao}
      />

          </div>

        </ModalOperacional>

      )}

      <details
        hidden={etapaAtiva !== 'configuracoes'}
        className="rounded-xl border bg-white p-4">

        <summary className="cursor-pointer
          text-sm font-semibold text-blue-950">
          Indicadores técnicos da sessão
        </summary>

        {carregando ? (
          <p className="mt-3 text-sm">Carregando...</p>
        ) : erro ? (
          <p className="mt-3 text-sm text-red-700">
            {erro}
          </p>
        ) : (
          <pre className="mt-3 max-h-80 overflow-auto
            rounded-lg bg-slate-50 p-3 text-xs">
            {JSON.stringify(indicadores, null, 2)}
          </pre>
        )}

      </details>

      <p className="text-xs text-slate-500">
        Modo de seleção operacional. As seleções
        são temporárias e não alteram registros financeiros.
      </p>

    </div>
  );
}
