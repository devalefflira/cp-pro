import ModalOperacional from './ModalOperacional';
import { useEffect, useRef, useState } from 'react';

import {
  Cpu,
  Search,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Landmark,
  FileText,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';


import ConciliacaoManual from './ConciliacaoManual';
import AprovacaoConciliacoes from './AprovacaoConciliacoes';

function converterCentavos(valor) {

  const bruto = String(valor ?? '');

  if (!/^\d+(\.\d{1,2})?$/.test(bruto)) {
    throw new Error('Valor monetário inválido na sugestão.');
  }

  const [inteiro, decimal = ''] = bruto.split('.');

  const centavos =
    Number(inteiro) * 100 +
    Number(decimal.padEnd(2, '0'));

  if (
    !Number.isSafeInteger(centavos) ||
    centavos <= 0
  ) {
    throw new Error('Valor fora do limite de precisão.');
  }

  return centavos;
}


function prepararSelecaoAssistida(
  item,
  registros,
  extrato
) {

  const alocacoes = extrato
    ? item.alocacoes_extratos
    : item.alocacoes_titulos;

  const ids = extrato
    ? item.extratos
    : item.titulos;

  if (
    !Array.isArray(alocacoes) ||
    !Array.isArray(ids) ||
    !alocacoes.length ||
    alocacoes.length !== ids.length ||
    new Set(ids).size !== ids.length
  ) {
    throw new Error('Composição inválida.');
  }

  const selecao = {};

  let total = 0;

  for (const alocacao of alocacoes) {

    const registro = registros[alocacao.id];

    if (
      !registro ||
      !ids.includes(alocacao.id) ||
      selecao[alocacao.id]
    ) {
      throw new Error(
        'Registro ausente ou duplicado na sugestão.'
      );
    }

    const centavos =
      converterCentavos(alocacao.valor);

    total += centavos;

    if (!Number.isSafeInteger(total)) {
      throw new Error(
        'Total fora do limite de precisão.'
      );
    }

    selecao[alocacao.id] = {
      id: alocacao.id,
      centavos,

      descricao: extrato

        ? [
            registro.descricao_original,
            dataBR(registro.data_transacao),
          ].filter(Boolean).join(' | ')

        : [
            registro.fornecedor_nome,
            dataBR(registro.data_pagamento),
            registro.nota_fiscal
              ? 'NF ' + registro.nota_fiscal
              : '',
            registro.parcela
              ? 'Parcela ' + registro.parcela
              : '',
          ].filter(Boolean).join(' | '),
    };
  }

  if (total !== converterCentavos(item.valor_total)) {
    throw new Error(
      'Total das alocações divergente.'
    );
  }

  return selecao;
}


function assinaturaSugestao(item) {

  const normalizar = registros =>
    registros.map(registro => [
      registro.id,
      converterCentavos(registro.valor),
    ]).sort((a, b) => a[0].localeCompare(b[0]));

  return JSON.stringify({

    id: item.id,

    modalidade: item.modalidade,

    extratos:
      normalizar(item.alocacoes_extratos),

    titulos:
      normalizar(item.alocacoes_titulos),

    valor:
      converterCentavos(item.valor_total),

    pontuacao:
      Number(item.pontuacao),

    conflito:
      item.possui_conflito,

    quantidadeConflitos:
      Number(item.quantidade_conflitos),

    conflitos:
      [...(item.ids_conflitantes ?? [])].sort(),

    conta:
      item.todos_titulos_com_conta,

    completa:
      item.busca_completa,

    status:
      item.status_sugestao,

  });
}

const PAGINA = 15;
const LIMITE_CONSULTA = 100;

const STATUS = {
  alta_pontuacao: 'Alta pontuação',
  ambiguo: 'Correspondência ambígua',
  conta_pendente: 'Conta bancária pendente',
  busca_incompleta: 'Busca incompleta',
  revisao_recomendada: 'Revisão recomendada',
};

const moeda = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const numero = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR');

const dataBR = valor =>
  valor
    ? String(valor).slice(0, 10).split('-').reverse().join('/')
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

function Indicador({ titulo, valor }) {
  return (
    <div className="rounded-lg border bg-white p-3">
      <p className="text-xs text-slate-500">{titulo}</p>
      <p className="mt-2 text-xl font-bold text-blue-950">
        {numero(valor)}
      </p>
    </div>
  );
}

async function consultarDetalhes(
  sessao,
  ids,
  extrato,
  vigente
) {
  const resultado = {};

  const tabela = extrato
    ? 'cb_extrato_transacoes'
    : 'cb_titulos_pagos';

  const campos = extrato
    ? 'id, data_transacao, descricao_original, valor, conta_bancaria_id'
    : 'id, data_pagamento, fornecedor_nome, nota_fiscal, parcela, valor_pago, conta_bancaria_id';

  const campoData = extrato
    ? 'data_transacao'
    : 'data_pagamento';

  for (let i = 0; i < ids.length; i += LIMITE_CONSULTA) {

    if (!vigente()) return resultado;

    let query = supabase
      .from(tabela)
      .select(campos)
      .eq('empresa_id', sessao.empresa_id)
      .eq('instituicao_id', sessao.instituicao_id)
      .eq('ativo', true)
      .gte(campoData, sessao.periodo_inicio)
      .lte(campoData, sessao.periodo_fim)
      .in('id', ids.slice(i, i + LIMITE_CONSULTA));

    if (extrato) {
      query = query.eq(
        'conta_bancaria_id',
        sessao.conta_bancaria_id
      );
    } else {
      query = query.or(
        'conta_bancaria_id.eq.' +
        sessao.conta_bancaria_id +
        ',conta_bancaria_id.is.null'
      );
    }

    const { data, error } = await query;

    if (error) throw error;

    for (const item of data ?? []) {
      resultado[item.id] = item;
    }
  }

  return resultado;
}

function CartaoSugestao({
  item,
  extratos,
  titulos,
  podeRevisar,
  bloqueado,
  onRevisar,
  onDetalhes,
  resumido = false,
  somenteConsulta = false,
}) {
  const conflito = item.possui_conflito === true;

  const alerta =
    conflito ||
    !item.busca_completa ||
    !item.todos_titulos_com_conta ||
    item.status_sugestao === 'busca_incompleta';

  const cor = alerta
    ? 'text-amber-800'
    : Number(item.pontuacao) >= 90
      ? 'text-emerald-700'
      : 'text-blue-800';

  return (
    <article className="space-y-3 rounded-xl
      border bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>
          <h4 className="font-semibold text-blue-950">
            Correspondência {item.modalidade}
          </h4>

          <p className={'mt-1 text-xs ' + cor}>
            {STATUS[item.status_sugestao] ||
              item.status_sugestao}
          </p>
        </div>

        <div className="text-right">
          <p className={'text-2xl font-bold ' + cor}>
            {item.pontuacao}
            <span className="text-xs font-normal"> / 100</span>
          </p>
          <p className="text-xs text-slate-500">
            Pontuação do motor
          </p>
        </div>

      </div>

      <div className="h-2 overflow-hidden
        rounded-full bg-slate-200">

        <div
          className={
            'h-full rounded-full ' +
            (alerta ? 'bg-amber-600' : 'bg-blue-800')
          }
          style={{
            width: `${
              Math.min(
                100,
                Math.max(0, Number(item.pontuacao))
              )
            }%`
          }}
        />

      </div>


      {resumido && (

        <div className="grid grid-cols-2
          gap-3 rounded-lg bg-slate-50 p-3
          sm:grid-cols-4">

          <div>
            <p className="text-xs text-slate-500">
              Valor
            </p>
            <p className="font-bold text-blue-950">
              {moeda(item.valor_total)}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              Extratos
            </p>
            <p className="font-semibold">
              {item.extratos.length}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              Títulos
            </p>
            <p className="font-semibold">
              {item.titulos.length}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">
              Conflitos
            </p>
            <p className={
              conflito
                ? 'font-semibold text-red-700'
                : 'font-semibold text-slate-800'
            }>
              {numero(item.quantidade_conflitos)}
            </p>
          </div>

        </div>

      )}

      {resumido && (

        <div className="grid gap-2 text-xs
          text-slate-600 md:grid-cols-2">

          <p className="break-words">
            <strong>Extrato: </strong>

            {extratos[item.extratos[0]]
              ?.descricao_original ||
              'Consultar registros'}

            {item.extratos.length > 1 &&
              ` (+${item.extratos.length - 1})`}
          </p>

          <p className="break-words">
            <strong>Fornecedor: </strong>

            {titulos[item.titulos[0]]
              ?.fornecedor_nome ||
              'Consultar registros'}

            {item.titulos.length > 1 &&
              ` (+${item.titulos.length - 1})`}
          </p>

        </div>

      )}

      {resumido && alerta && (

        <p className="rounded-lg bg-amber-50
          p-2 text-xs text-amber-900">

          Confira os conflitos, a cobertura
          da pesquisa e as contas atribuídas.

        </p>

      )}

      {!resumido && (

        <>

      <div className="grid gap-3 lg:grid-cols-2">

        <div className="rounded-lg border bg-slate-50 p-3">

          <h5 className="mb-2 flex items-center gap-2
            text-sm font-semibold text-blue-950">

            <Landmark size={17}/>
            Extratos ({item.extratos.length})

          </h5>

          <div className="divide-y">

            {item.alocacoes_extratos.map(alocacao => {

              const registro = extratos[alocacao.id];

              return (
                <div key={alocacao.id}
                  className="space-y-1 py-3">

                  <p className="text-xs text-slate-500">
                    {dataBR(registro?.data_transacao)}
                  </p>

                  <p className="break-words text-sm font-medium">
                    {registro?.descricao_original ||
                      'Detalhes indisponíveis'}
                  </p>

                  <p className="font-semibold text-red-700">
                    {moeda(-Number(alocacao.valor))}
                  </p>

                  <p className="text-xs text-slate-500">
                    Valor proposto para alocação
                  </p>

                </div>
              );
            })}

          </div>

        </div>

        <div className="rounded-lg border bg-slate-50 p-3">

          <h5 className="mb-2 flex items-center gap-2
            text-sm font-semibold text-blue-950">

            <FileText size={17}/>
            Títulos pagos ({item.titulos.length})

          </h5>

          <div className="divide-y">

            {item.alocacoes_titulos.map(alocacao => {

              const registro = titulos[alocacao.id];

              return (
                <div key={alocacao.id}
                  className="space-y-1 py-3">

                  <p className="text-xs text-slate-500">
                    {dataBR(registro?.data_pagamento)}
                  </p>

                  <p className="break-words text-sm font-medium">
                    {registro?.fornecedor_nome ||
                      'Detalhes indisponíveis'}
                  </p>

                  <p className="text-xs text-slate-500">
                    NF: {registro?.nota_fiscal || '—'}
                    {' | Parcela: '}
                    {registro?.parcela || '—'}
                  </p>

                  <p className="font-semibold text-slate-800">
                    {moeda(alocacao.valor)}
                  </p>

                  <p className="text-xs text-slate-500">
                    Valor proposto para alocação
                  </p>

                </div>
              );
            })}

          </div>

        </div>

      </div>

      <div className="grid grid-cols-2
        gap-3 lg:grid-cols-4">

        <div>
          <p className="text-xs text-slate-500">
            Valor da correspondência
          </p>
          <p className="font-bold text-blue-950">
            {moeda(item.valor_total)}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">
            Distância máxima entre datas
          </p>
          <p className="font-semibold">
            {item.diferenca_dias} dia(s)
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">
            Contas atribuídas
          </p>
          <p className="font-semibold">
            {item.todos_titulos_com_conta ? 'Sim' : 'Não'}
          </p>
        </div>

        <div>
          <p className="text-xs text-slate-500">
            Conflitos identificados
          </p>
          <p className={
            'font-semibold ' +
            (conflito ? 'text-red-700' : 'text-slate-800')
          }>
            {numero(item.quantidade_conflitos)}
          </p>
        </div>

      </div>

      {conflito && (
        <p className="flex items-start gap-2 rounded-lg
          bg-amber-50 p-3 text-xs text-amber-900">

          <AlertTriangle size={18} className="shrink-0"/>

          Existem candidatos concorrentes envolvendo
          pelo menos um dos registros desta correspondência.
          Não confirme com base apenas no valor.

        </p>
      )}

      <details className="rounded-lg border p-3">

        <summary className="cursor-pointer
          text-xs font-semibold text-blue-900">

          Evidências e diagnóstico técnico

        </summary>

        <div className="mt-3 space-y-2 text-xs text-slate-600">

          <p>
            Identificador: {item.id}
          </p>

          <p>
            Busca local completa: {
              item.busca_completa ? 'Sim' : 'Não'
            }
          </p>

          <p>
            Isolado no universo pesquisado: {
              item.isolado_no_universo_pesquisado
                ? 'Sim'
                : 'Não'
            }
          </p>

          <p>Bloqueios de confirmação automática:</p>

          <ul className="list-disc space-y-1 pl-5">
            {(item.motivos_bloqueio_automatico ?? [])
              .map((motivo, indice) => (
                <li key={indice}>
                  {motivo.replaceAll('_', ' ')}
                </li>
              ))}
          </ul>

          {!!item.ids_conflitantes?.length && (
            <div>
              <p>Candidatos conflitantes:</p>
              {item.ids_conflitantes.map(id => (
                <p key={id} className="break-all">
                  {id}
                </p>
              ))}
            </div>
          )}

        </div>

      </details>

      <p className="text-xs text-slate-500">
        Sugestão não confirmada.
        Nenhum vínculo financeiro foi gravado.
      </p>



        </>

      )}

      {resumido && (

        <button

          type="button"

          disabled={bloqueado}

          className={botao}

          onClick={() => onDetalhes?.(item)}

        >

          <Search size={16}/>

          Consultar detalhes

        </button>

      )}

      {!somenteConsulta && (

      <button
        type="button"
        disabled={
          !podeRevisar ||
          bloqueado ||
          item.todos_titulos_com_conta !== true
        }
        className={botao +
          ' bg-[#00365e] text-white'}
        onClick={() => onRevisar(item)}
      >
        <Search size={16}/>
        Revisar e conciliar
      </button>

      )}



      {item.todos_titulos_com_conta !== true && (
        <p className="text-xs text-amber-700">
          Atribua a conta bancária pendente
          antes de confirmar.
        </p>
      )}

    </article>
  );
}

export default function MotorSugestoes({
  sessao,
  atualizacao,
  bloqueado,
  onOcupado,
  dados,
  onConcluir,
}) {
  const [aberto, setAberto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState(null);

  const [detalheSugestao, setDetalheSugestao] =
    useState(null);

  const sugestaoConsultada =
    detalheSugestao?.empresaId === sessao.empresa_id &&
    detalheSugestao?.sessaoId === sessao.id &&
    detalheSugestao?.versao === sessao.versao

      ? resultado?.resultados?.find(
          item => item.id === detalheSugestao.id
        )

      : null;



  const [revisaoAssistida, setRevisaoAssistida] =
    useState(null);

  const [assistidaAtiva, setAssistidaAtiva] =
    useState(false);

  const [comprovante, setComprovante] =
    useState(null);

  const [comprovanteLote, setComprovanteLote] =
    useState(null);

  const podeRevisar =
    dados?.permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';
  const [extratos, setExtratos] = useState({});
  const [titulos, setTitulos] = useState({});
  const [erro, setErro] = useState('');

  const [modalidade, setModalidade] = useState('');
  const [situacao, setSituacao] = useState('');
  const [scoreMinimo, setScoreMinimo] = useState(0);
  const [pagina, setPagina] = useState(0);

  const trava = useRef(false);
  const montado = useRef(true);
  const geracao = useRef(0);

  useEffect(() => {
    montado.current = true;

    return () => {
      montado.current = false;
      geracao.current += 1;
    };
  }, []);

  useEffect(() => {
    geracao.current += 1;

    setResultado(null);
    setExtratos({});
    setTitulos({});
    setRevisaoAssistida(null);
    setDetalheSugestao(null);
    setPagina(0);
    setErro('');

  }, [sessao.id, sessao.versao, atualizacao]);

  useEffect(() => {
    setComprovante(null);
    setComprovanteLote(null);
  }, [sessao.id, sessao.empresa_id]);

  const sessaoElegivel = [
    'aberta',
    'em_andamento',
  ].includes(sessao.status_sessao);

  async function pesquisar() {
    if (
      trava.current ||
      bloqueado ||
      !sessaoElegivel ||
      assistidaAtiva ||
      revisaoAssistida
    ) return;

    trava.current = true;
    setOcupado(true);
    onOcupado?.(true);

    const token = ++geracao.current;

    const vigente = () =>
      montado.current &&
      geracao.current === token;

    setErro('');
    setResultado(null);
    setExtratos({});
    setTitulos({});
    setPagina(0);

    try {
      const { data, error } = await supabase.rpc(
        'cppro_cb_pesquisar_sugestoes',
        {
          p_sessao_id: sessao.id,
        }
      );

      if (error) throw error;

      if (data?.status === 'motor_desabilitado') {
        throw new Error(
          'Motor desabilitado. Confira a configuração.'
        );
      }

      if (
        data?.status !== 'sucesso' ||
        data.empresa_id !== sessao.empresa_id ||
        data.sessao_id !== sessao.id ||
        !Array.isArray(data.resultados) ||
        data.quantidade_sugestoes !== data.resultados.length ||
        data.confirmacao_automatica_permitida !== false ||
        data.sugestoes_persistidas !== false
      ) {
        throw new Error(
          'Resposta inesperada do motor.'
        );
      }

      for (const item of data.resultados) {
        if (
          !Array.isArray(item.extratos) ||
          !Array.isArray(item.titulos) ||
          !Array.isArray(item.alocacoes_extratos) ||
          !Array.isArray(item.alocacoes_titulos) ||
          !Number.isFinite(Number(item.pontuacao))
        ) {
          throw new Error(
            'Estrutura de sugestão inválida.'
          );
        }
      }

      if (!vigente()) return;

      const idsExtratos = [...new Set(
        data.resultados.flatMap(item => item.extratos)
      )];

      const idsTitulos = [...new Set(
        data.resultados.flatMap(item => item.titulos)
      )];

      const [detalhesExtratos, detalhesTitulos] =
        await Promise.all([
          consultarDetalhes(
            sessao, idsExtratos, true, vigente
          ),
          consultarDetalhes(
            sessao, idsTitulos, false, vigente
          ),
        ]);

      if (!vigente()) return;

      if (
        idsExtratos.some(id => !detalhesExtratos[id]) ||
        idsTitulos.some(id => !detalhesTitulos[id])
      ) {
        throw new Error(
          'Registros indisponíveis ou alterados durante a pesquisa. ' +
          'Atualize e tente novamente.'
        );
      }

      setExtratos(detalhesExtratos);
      setTitulos(detalhesTitulos);
      setResultado(data);

    } catch (e) {
      if (vigente()) {
        setErro(e.message || 'Erro ao pesquisar sugestões.');
      }
    } finally {
      trava.current = false;

      if (montado.current) {
        setOcupado(false);
        onOcupado?.(false);
      }
    }
  }


  function revisarSugestao(item) {

    if (
      !podeRevisar ||
      bloqueado ||
      ocupado ||
      assistidaAtiva ||
      revisaoAssistida ||
      !resultado
    ) return;

    setErro('');
    setComprovante(null);

    try {

      if (item.todos_titulos_com_conta !== true) {
        throw new Error('Conta bancária pendente.');
      }

      const alertas = [];

      if (item.possui_conflito) {

        alertas.push(
          'Existem candidatos concorrentes envolvendo ' +
          'estes registros. Conferi evidências que ' +
          'justificam esta composição específica.'
        );
      }

      if (
        !item.busca_completa ||
        !resultado.cobertura_modalidades_habilitadas_na_sessao
      ) {

        alertas.push(
          'A pesquisa não foi integralmente concluída. ' +
          'Estou ciente de que podem existir outras ' +
          'correspondências ainda não analisadas.'
        );
      }

      setRevisaoAssistida({

        candidato: item,

        assinatura:
          assinaturaSugestao(item),

        empresaId: sessao.empresa_id,
        sessaoId: sessao.id,
        versaoSessao: sessao.versao,

        versaoConfiguracao:
          resultado.versao_configuracao,

        versaoMotor:
          resultado.versao_motor,

        cobertura:
          resultado.cobertura_modalidades_habilitadas_na_sessao,

        extratos:
          prepararSelecaoAssistida(
            item, extratos, true
          ),

        titulos:
          prepararSelecaoAssistida(
            item, titulos, false
          ),

        alerta:
          alertas.join(' '),

      });

    } catch (e) {
      setErro(e.message);
    }
  }


  async function revalidarSugestao() {

    const revisao = revisaoAssistida;

    if (
      !revisao ||
      !podeRevisar ||
      revisao.empresaId !== sessao.empresa_id ||
      revisao.sessaoId !== sessao.id ||
      revisao.versaoSessao !== sessao.versao
    ) {
      throw new Error(
        'A sessão foi alterada. Pesquise novamente.'
      );
    }

    const { data, error } = await supabase.rpc(
      'cppro_cb_pesquisar_sugestoes',
      {
        p_sessao_id: sessao.id,
      }
    );

    if (error) throw error;

    if (
      data?.status !== 'sucesso' ||
      data.empresa_id !== revisao.empresaId ||
      data.sessao_id !== revisao.sessaoId ||
      data.versao_configuracao !==
        revisao.versaoConfiguracao ||
      data.versao_motor !==
        revisao.versaoMotor ||
      data.cobertura_modalidades_habilitadas_na_sessao !==
        revisao.cobertura ||
      data.confirmacao_automatica_permitida !== false ||
      data.sugestoes_persistidas !== false ||
      !Array.isArray(data.resultados)
    ) {
      throw new Error(
        'A configuração ou cobertura foi alterada. ' +
        'Cancele a revisão e pesquise novamente.'
      );
    }

    const candidato = data.resultados.find(
      item => item.id === revisao.candidato.id
    );

    if (
      !candidato ||
      candidato.todos_titulos_com_conta !== true ||
      assinaturaSugestao(candidato) !== revisao.assinatura
    ) {
      throw new Error(
        'A sugestão foi alterada ou não está mais disponível. ' +
        'Cancele a revisão e execute uma nova pesquisa.'
      );
    }
  }


  function controlarConfirmacao(ativa) {

    setAssistidaAtiva(ativa);
    onOcupado?.(ativa);

  }


  function concluirAssistida(grupo) {

    setComprovante({
      id: grupo.id,
      modalidade:
        revisaoAssistida.candidato.modalidade,
      valor:
        revisaoAssistida.candidato.valor_total,
    });

    setRevisaoAssistida(null);
    setResultado(null);
    setExtratos({});
    setTitulos({});

    onConcluir?.(grupo);

  }

  function concluirLote(comprovante) {

    setComprovanteLote(comprovante);
    setComprovante(null);
    setResultado(null);
    setExtratos({});
    setTitulos({});
    setRevisaoAssistida(null);
    setPagina(0);

    onConcluir?.();

  }

  const sugestoes = resultado?.resultados ?? [];

  const filtradas = sugestoes.filter(item =>
    (!modalidade || item.modalidade === modalidade) &&
    (!situacao || item.status_sugestao === situacao) &&
    Number(item.pontuacao) >= Number(scoreMinimo || 0)
  );

  const ambiguas = sugestoes.filter(
    item => item.possui_conflito
  ).length;

  const altas = sugestoes.filter(
    item => item.status_sugestao === 'alta_pontuacao'
  ).length;

  const totalPaginas = Math.max(
    1,
    Math.ceil(filtradas.length / PAGINA)
  );

  return (
    <section className="space-y-4 rounded-xl
      border border-blue-200 bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">

            <Cpu size={20}/>
            Motor inteligente de conciliação

          </h3>

          <p className="mt-1 text-xs text-slate-500">
            Pesquisa de correspondências entre extratos
            bancários e títulos pagos.
          </p>

        </div>

        <button
          type="button"
          disabled={
            ocupado ||
            bloqueado ||
            assistidaAtiva ||
            !!revisaoAssistida
          }
          className={botao}
          onClick={() => setAberto(v => !v)}
        >
          {aberto ? 'Recolher' : 'Abrir motor'}
        </button>

      </div>

      {aberto && (
        <>

          <p className="rounded-lg bg-blue-50 p-3
            text-xs text-blue-900">

            Período: {dataBR(sessao.periodo_inicio)}
            {' a '}
            {dataBR(sessao.periodo_fim)}.
            A pesquisa não altera os registros financeiros.

          </p>

          <button
            type="button"
            disabled={
              ocupado ||
              bloqueado ||
              assistidaAtiva ||
              !!revisaoAssistida ||
              !sessaoElegivel
            }
            className={botao +
              ' bg-[#00365e] text-white'}
            onClick={pesquisar}
          >

            {ocupado
              ? <Loader2 size={17} className="animate-spin"/>
              : <Search size={17}/>}

            {ocupado
              ? 'Pesquisando correspondências...'
              : 'Buscar sugestões de conciliação'}

          </button>

          {erro && (
            <p role="alert" className="rounded-lg
              bg-red-50 p-3 text-sm text-red-700">
              {erro}
            </p>
          )}

          {comprovanteLote && (

            <div role="status"
              className="space-y-3 rounded-xl
                border border-green-200
                bg-green-50 p-4 text-green-900">

              <h4 className="flex items-center
                gap-2 font-semibold">

                <CheckCircle2 size={20}/>
                Aprovação coletiva confirmada

              </h4>

              <p className="text-2xl font-bold">

                {moeda(
                  comprovanteLote.valor_total_conciliado
                )}

              </p>

              <p className="text-sm">

                {comprovanteLote.quantidade_confirmada}
                {' conciliações confirmadas'}

              </p>

              <p className="break-all text-xs">

                Lote: {comprovanteLote.chave_lote}

              </p>

              <details className="rounded-lg
                border border-green-200 p-3">

                <summary className="cursor-pointer
                  text-sm font-medium">

                  Consultar grupos financeiros

                </summary>

                <div className="mt-3 divide-y
                  divide-green-200">

                  {comprovanteLote.resultados.map(item => (

                    <div key={item.grupo_id}
                      className="space-y-1 py-2">

                      <p className="font-medium">

                        {moeda(item.valor_total)}

                      </p>

                      <p className="break-all text-xs">

                        Grupo: {item.grupo_id}

                      </p>

                    </div>

                  ))}

                </div>

              </details>

              <button
                type="button"
                className={botao}
                onClick={() => setComprovanteLote(null)}
              >

                Fechar comprovante

              </button>

              <p className="text-xs">

                Execute uma nova pesquisa para
                atualizar as correspondências.

              </p>

            </div>

          )}

          {comprovante && (

            <div role="status"
              className="space-y-2 rounded-xl
                border border-green-200
                bg-green-50 p-4 text-green-900">

              <h4 className="flex items-center gap-2
                font-semibold">

                <CheckCircle2 size={20}/>
                Conciliação assistida confirmada

              </h4>

              <p className="text-2xl font-bold">
                {moeda(comprovante.valor)}
              </p>

              <p className="text-sm">
                Modalidade {comprovante.modalidade}
              </p>

              <p className="break-all text-xs">
                Grupo: {comprovante.id}
              </p>

              <button
                type="button"
                className={botao}
                onClick={() => setComprovante(null)}
              >
                Fechar comprovante
              </button>

              <p className="text-xs">
                Execute uma nova pesquisa para
                atualizar as correspondências.
              </p>

            </div>

          )}

          {sugestaoConsultada &&
              !revisaoAssistida && (

            <ModalOperacional

              titulo="Detalhes da correspondência"

              tamanho="grande"

              fecharComEscape

              onSolicitarFechamento={() =>
                setDetalheSugestao(null)
              }

              rodape={

                <div className="flex justify-end">

                  <button

                    type="button"

                    className={botao}

                    onClick={() =>
                      setDetalheSugestao(null)
                    }

                  >

                    Fechar detalhes

                  </button>

                </div>

              }

            >

              <CartaoSugestao

                item={sugestaoConsultada}

                extratos={extratos}

                titulos={titulos}

                podeRevisar={false}

                bloqueado={false}

                somenteConsulta

              />

            </ModalOperacional>

          )}

          {revisaoAssistida && (

            <ModalOperacional

              titulo="Revisar e conciliar sugestão"

              tamanho="grande"

              ocupado={assistidaAtiva}

              fecharComEscape={false}

            >

            <section className="space-y-3 rounded-xl
              border border-blue-200 bg-slate-50 p-4">

              <div className="flex flex-wrap items-center
                justify-between gap-3">

                <div>

                  <h4 className="font-semibold text-blue-950">
                    Revisão da sugestão selecionada
                  </h4>

                  <p className="text-xs text-slate-500">
                    Modalidade {
                      revisaoAssistida.candidato.modalidade
                    }
                    {' | Pontuação: '}
                    {revisaoAssistida.candidato.pontuacao}/100
                  </p>

                </div>

                <button
                  type="button"
                  disabled={assistidaAtiva}
                  className={botao}
                  onClick={() =>
                    setRevisaoAssistida(null)
                  }
                >
                  Cancelar sugestão
                </button>

              </div>

              <p className="break-all text-xs text-slate-500">
                Candidato: {revisaoAssistida.candidato.id}
              </p>

              {revisaoAssistida.alerta && (
                <p className="rounded-lg bg-amber-50
                  p-3 text-sm text-amber-900">
                  {revisaoAssistida.alerta}
                </p>
              )}

              <CartaoSugestao

                item={revisaoAssistida.candidato}

                extratos={extratos}

                titulos={titulos}

                podeRevisar={false}

                bloqueado={assistidaAtiva}

                somenteConsulta

              />

              <ConciliacaoManual

                key={
                  `assistido-${revisaoAssistida.candidato.id}`
                }

                sessao={sessao}
                dados={dados}

                selecionadosExtratos={
                  revisaoAssistida.extratos
                }

                selecionadosTitulos={
                  revisaoAssistida.titulos
                }

                metodo="assistido"

                alertaAdicional={
                  revisaoAssistida.alerta
                }

                validarAntesDeConfirmar={
                  revalidarSugestao
                }

                bloqueado={bloqueado}

                onOcupado={
                  controlarConfirmacao
                }

                onConcluir={
                  concluirAssistida
                }

              />

            </section>

            </ModalOperacional>

          )}

          {resultado && (

            <AprovacaoConciliacoes
              sessao={sessao}
              dados={dados}
              resultado={resultado}
              extratos={extratos}
              titulos={titulos}
              bloqueado={
                bloqueado ||
                ocupado ||
                assistidaAtiva ||
                !!revisaoAssistida ||
                !!sugestaoConsultada
              }
              onOcupado={controlarConfirmacao}
              onConcluir={concluirLote}
            />

          )}

          {resultado && (
            <>

              <div className="flex items-center gap-2
                rounded-lg bg-emerald-50 p-3
                text-sm text-emerald-800">

                <CheckCircle2 size={19}/>

                Pesquisa concluída.
                Nenhuma conciliação confirmada.

              </div>

              <div className="grid grid-cols-2
                gap-3 lg:grid-cols-4">

                {[
                  [
                    'Extratos elegíveis',
                    resultado.quantidade_extratos_elegiveis
                  ],
                  [
                    'Títulos elegíveis',
                    resultado.quantidade_titulos_elegiveis
                  ],
                  [
                    'Candidatos encontrados',
                    resultado.quantidade_candidatos_encontrados
                  ],
                  [
                    'Candidatos analisados',
                    resultado.quantidade_candidatos_analisados
                  ],
                  [
                    'Sugestões retornadas',
                    sugestoes.length
                  ],
                  [
                    'Alta pontuação',
                    altas
                  ],
                  [
                    'Sugestões ambíguas',
                    ambiguas
                  ],
                  [
                    'Versão da configuração',
                    resultado.versao_configuracao
                  ],
                ].map(([titulo, valor]) => (
                  <Indicador
                    key={titulo}
                    titulo={titulo}
                    valor={valor}
                  />
                ))}

              </div>

              {!resultado
                .cobertura_modalidades_habilitadas_na_sessao && (

                <div className="flex items-start gap-2
                  rounded-lg border border-amber-200
                  bg-amber-50 p-3 text-sm text-amber-900">

                  <AlertTriangle size={20}/>

                  A cobertura da pesquisa foi incompleta.
                  Podem existir outras correspondências
                  ainda não analisadas.

                </div>

              )}

              <div className="rounded-lg border
                bg-slate-50 p-3 text-xs text-slate-600">

                <p>
                  Motor: {resultado.versao_motor}
                  {' | Limite de análise: '}
                  {resultado.limite_analise}
                </p>

                <p className="mt-1">
                  Modalidades pesquisadas: {
                    Object.entries(resultado.modalidades ?? {})
                      .filter(([, ativa]) => ativa)
                      .map(([nome]) => nome)
                      .join(', ') || 'Nenhuma'
                  }
                </p>

                <p className="mt-1">
                  Conflitos globais homologados: Não.
                  Confirmação automática: Desabilitada.
                </p>

              </div>

              <div className="grid gap-3 md:grid-cols-3">

                <label className="block space-y-1">
                  <span className="text-xs font-medium">
                    Modalidade
                  </span>

                  <select
                    className={campo}
                    value={modalidade}
                    onChange={e => {
                      setModalidade(e.target.value);
                      setPagina(0);
                    }}
                  >
                    <option value="">Todas</option>
                    {['1:1', '1:N', 'N:1', 'N:M'].map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium">
                    Situação
                  </span>

                  <select
                    className={campo}
                    value={situacao}
                    onChange={e => {
                      setSituacao(e.target.value);
                      setPagina(0);
                    }}
                  >
                    <option value="">Todas</option>

                    {Object.entries(STATUS).map(([id, nome]) => (
                      <option key={id} value={id}>
                        {nome}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium">
                    Pontuação mínima para exibição
                  </span>

                  <input
                    type="number"
                    min={0}
                    max={100}
                    className={campo}
                    value={scoreMinimo}
                    onChange={e => {
                      setScoreMinimo(
                        Math.min(
                          100,
                          Math.max(0, Number(e.target.value))
                        )
                      );
                      setPagina(0);
                    }}
                  />
                </label>

              </div>

              <p className="text-xs text-slate-500">
                Exibindo {filtradas.length} de {
                  sugestoes.length
                } sugestões retornadas.
                Os filtros não executam nova pesquisa.
              </p>

              {filtradas.length === 0 && (
                <p className="rounded-lg bg-slate-50
                  p-6 text-center text-sm text-slate-500">

                  Nenhuma sugestão encontrada
                  para os critérios atuais.

                </p>
              )}

              <div className="space-y-3">

                {filtradas
                  .slice(
                    pagina * PAGINA,
                    (pagina + 1) * PAGINA
                  )
                  .map(item => (
                    <CartaoSugestao
                      key={item.id}
                      item={item}
                      extratos={extratos}
                      titulos={titulos}
                      podeRevisar={podeRevisar}
                      bloqueado={
                        bloqueado ||
                        ocupado ||
                        assistidaAtiva ||
                        !!revisaoAssistida
                      }
                      resumido

                      onDetalhes={item =>
                        setDetalheSugestao({

                          id: item.id,

                          empresaId: sessao.empresa_id,

                          sessaoId: sessao.id,

                          versao: sessao.versao,

                        })
                      }

                      onRevisar={revisarSugestao}
                    />
                  ))}

              </div>

              <div className="flex items-center
                justify-between gap-3">

                <button
                  type="button"
                  disabled={pagina === 0}
                  className={botao}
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
                  disabled={pagina + 1 >= totalPaginas}
                  className={botao}
                  onClick={() => setPagina(v => v + 1)}
                >
                  Próxima
                  <ChevronRight size={16}/>
                </button>

              </div>

            </>
          )}

          <p className="text-xs text-slate-500">
            Pontuação não representa probabilidade de acerto.
            Sugestões são temporárias e precisam ser
            revalidadas antes de qualquer confirmação.
          </p>

        </>
      )}

    </section>
  );
}
