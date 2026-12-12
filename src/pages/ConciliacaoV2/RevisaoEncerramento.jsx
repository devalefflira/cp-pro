import ModalOperacional from './ModalOperacional';
import { useEffect, useRef, useState } from 'react';

import {
  ClipboardCheck,
  CheckCircle2,
  AlertCircle,
  Lock,
  RefreshCw,
  Loader2,
  Undo2,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const INDICADORES = [
  ['identificacao_pendente', 'Identificações pendentes'],
  ['classificacao_pendente', 'Classificações pendentes'],
  ['extratos_pendentes', 'Extratos a conciliar'],
  ['titulos_pendentes', 'Títulos a conciliar'],
  ['titulos_sem_conta', 'Títulos sem conta bancária'],
  ['tratamentos_pendentes', 'Tratamentos pendentes'],
  ['grupos_pendentes', 'Grupos pendentes'],
  ['origens_invalidas', 'Origens inválidas'],
];

const STATUS = {
  aberta: 'Aberta',
  em_andamento: 'Em andamento',
  pausada: 'Pausada',
  em_revisao: 'Em revisão',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

const MOTIVOS = {
  sessao_fora_de_revisao:
    'Encaminhe a sessão para revisão.',
  sessao_sem_extratos:
    'A sessão não possui extratos.',
  identificacao_pendente:
    'Existem registros sem identificação confirmada.',
  classificacao_pendente:
    'Existem movimentações sem classificação confirmada.',
  extratos_nao_conciliados:
    'Existem extratos a conciliar.',
  titulos_nao_conciliados:
    'Existem títulos a conciliar.',
  titulos_sem_conta_atribuida:
    'Existem títulos sem conta bancária atribuída.',
  tratamentos_individuais_pendentes:
    'Existem tratamentos financeiros pendentes.',
  grupos_nao_resolvidos:
    'Existem grupos aguardando decisão.',
  origens_financeiras_invalidas:
    'Existem origens financeiras inválidas.',
};

const moeda = valor => Number(valor).toLocaleString(
  'pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }
);

const botao =
  'flex items-center justify-center gap-2 rounded-lg ' +
  'border px-4 py-2.5 text-sm font-medium ' +
  'disabled:opacity-40';

async function consultar(sessao) {

  const { data, error } = await supabase.rpc(
    'cppro_cb_prevalidar_encerramento',
    { p_sessao_id: sessao.id }
  );

  if (error) throw error;

  if (
    data?.status !== 'sucesso' ||
    data.empresa_id !== sessao.empresa_id ||
    data.sessao_id !== sessao.id ||
    String(data.versao_sessao) !== String(sessao.versao) ||
    data.status_sessao !== sessao.status_sessao ||
    !data.indicadores ||
    !Array.isArray(data.motivos_bloqueio) ||
    typeof data.encerramento_definitivo_disponivel !==
      'boolean'
  ) {
    throw new Error(
      'Sessão desatualizada ou resposta incompatível. ' +
      'Recarregue a página.'
    );
  }

  for (const [chave] of INDICADORES) {

    const valor = data.indicadores[chave];

    if (
      valor === null ||
      valor === undefined ||
      !Number.isSafeInteger(Number(valor)) ||
      Number(valor) < 0
    ) {
      throw new Error('Indicador inválido: ' + chave);
    }

  }

  for (const chave of [
    'saldo_extratos_pendente',
    'saldo_titulos_pendente',
  ]) {

    if (
      data.indicadores[chave] === null ||
      data.indicadores[chave] === undefined ||
      !Number.isFinite(Number(data.indicadores[chave]))
    ) {
      throw new Error('Saldo inválido: ' + chave);
    }

  }

  return data;
}

export default function RevisaoEncerramento({
  sessao,
  atualizacao,
  permissoes,
  bloqueado,
  onOcupado,
  modo = 'revisao',
}) {

  const [aberto, setAberto] = useState(true);
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [acao, setAcao] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [ciente, setCiente] = useState(false);
  const [revisao, setRevisao] = useState(0);
  const [requerAtualizacao, setRequerAtualizacao] =
    useState(false);

  const [comprovante, setComprovante] =
    useState(null);

  const [contextoAcao, setContextoAcao] =
    useState(null);

  const trava = useRef(false);

  const operacaoConfirmada = useRef(false);

  const chaveContexto = JSON.stringify([

    sessao.empresa_id,
    sessao.id,
    String(sessao.versao),
    sessao.status_sessao,
    sessao.instituicao_id,
    sessao.conta_bancaria_id,
    sessao.periodo_inicio,
    sessao.periodo_fim,
    sessao.moeda,
    modo,
    atualizacao,

  ]);

  const contextoAtual = useRef(null);

  useEffect(() => {

    contextoAtual.current = chaveContexto;

    return () => {

      contextoAtual.current = null;

    };

  }, [chaveContexto]);

  useEffect(() => {

    if (!trava.current &&
        !operacaoConfirmada.current) {

      setAcao('');
      setContextoAcao(null);
      setJustificativa('');
      setCiente(false);

    }

  }, [chaveContexto]);

  const podeEditar = permissoes?.editar === true;

  const modoEncerramento =
    modo === 'encerramento';

  useEffect(() => {

    setAcao('');
    setJustificativa('');
    setCiente(false);
    setAberto(true);

  }, [modo]);



  useEffect(() => {

    setAcao('');
    setJustificativa('');
    setCiente(false);
    setDados(null);

  }, [sessao.id, sessao.empresa_id, sessao.versao]);

  useEffect(() => {

    if (!aberto) return;

    let vigente = true;

    setCarregando(true);
    setDados(null);
    setErro('');

    consultar(sessao)

      .then(resultado => {

        if (vigente) {
          setDados(resultado);
          setRequerAtualizacao(false);
        }

      })

      .catch(e => {
        if (vigente) setErro(e.message);
      })

      .finally(() => {
        if (vigente) setCarregando(false);
      });

    return () => {
      vigente = false;
    };

  }, [
    aberto,
    sessao.id,
    sessao.empresa_id,
    sessao.versao,
    sessao.status_sessao,
    atualizacao,
    revisao,
  ]);

  const indicadores = dados?.indicadores;

  const podeConcluir =
    podeEditar &&
    sessao.status_sessao === 'em_revisao' &&
    dados?.encerramento_definitivo_disponivel === true &&
    dados?.sem_pendencias_nos_criterios_avaliados === true &&
    dados?.motivos_bloqueio?.length === 0 &&
    INDICADORES.every(
      ([chave]) => Number(indicadores?.[chave]) === 0
    ) &&
    Number(indicadores?.saldo_extratos_pendente) === 0 &&
    Number(indicadores?.saldo_titulos_pendente) === 0;

  const indisponivel =
    Boolean(comprovante) ||
    bloqueado ||
    ocupado ||
    carregando ||
    requerAtualizacao;

  function preparar(novaAcao) {

    if (
      modoEncerramento
        ? novaAcao !== 'concluir'
        : novaAcao === 'concluir'
    ) return;



    if (indisponivel || trava.current || !podeEditar) {
      return;
    }

    if (!dados) return;

    if (
      !['revisar', 'reabrir', 'concluir']
        .includes(novaAcao)
    ) return;

    if (
      novaAcao === 'revisar' &&
      (
        sessao.status_sessao !== 'em_andamento' ||
        Number(indicadores.grupos_pendentes) !== 0
      )
    ) return;

    if (
      novaAcao === 'reabrir' &&
      sessao.status_sessao !== 'em_revisao'
    ) return;

    if (
      novaAcao === 'concluir' &&
      !podeConcluir
    ) return;

    setContextoAcao(chaveContexto);

    setAcao(novaAcao);
    setJustificativa('');
    setCiente(false);
    setErro('');

  }

  async function executar(e) {

    e.preventDefault();

    if (
      modoEncerramento
        ? acao !== 'concluir'
        : acao === 'concluir'
    ) return;



    if (
      trava.current ||
      indisponivel ||
      !podeEditar ||
      !ciente
    ) return;

    if (!['revisar', 'reabrir', 'concluir'].includes(acao)) {
      return;
    }

    if (
      acao === 'revisar' &&
      sessao.status_sessao !== 'em_andamento'
    ) return;

    if (
      acao === 'reabrir' &&
      sessao.status_sessao !== 'em_revisao'
    ) return;

    if (
      acao === 'concluir' &&
      !podeConcluir
    ) return;

    if (
      acao !== 'revisar' &&
      justificativa.trim().length < 10
    ) return;

    // A confirmacao ocorre no proprio
    // formulario modal, sem dialogo adicional.

    if (
      !contextoAcao ||
      contextoAcao !== chaveContexto ||
      contextoAtual.current !== chaveContexto ||
      operacaoConfirmada.current ||
      justificativa.trim().length > 1500
    ) return;

    if (
      acao === 'revisar' &&
      Number(indicadores?.grupos_pendentes) !== 0
    ) return;

    trava.current = true;
    setOcupado(true);
    setErro('');
    onOcupado?.(true);

    try {

      const atual = await consultar(sessao);

      if (
        contextoAtual.current !== chaveContexto
      ) {

        throw new Error(
          'O contexto da sessão foi alterado. ' +
          'Atualize os indicadores.'
        );

      }

      if (
        acao === 'revisar' &&
        Number(
          atual.indicadores.grupos_pendentes
        ) !== 0
      ) {

        throw new Error(
          'Existem grupos pendentes de decisão.'
        );

      }

      if (
        acao === 'concluir' &&
        (
          atual.encerramento_definitivo_disponivel !== true ||
          atual.sem_pendencias_nos_criterios_avaliados !== true ||
          atual.motivos_bloqueio.length !== 0 ||
          Number(atual.indicadores.saldo_extratos_pendente) !== 0 ||
          Number(atual.indicadores.saldo_titulos_pendente) !== 0 ||
          INDICADORES.some(
            ([chave]) => Number(atual.indicadores[chave]) !== 0
          )
        )
      ) {
        throw new Error(
          'Existem pendências que impedem o encerramento.'
        );
      }

      const { data, error } = await supabase.rpc(
        'cppro_cb_alterar_sessao',
        {
          p_sessao_id: sessao.id,
          p_versao_esperada: sessao.versao,
          p_acao: acao,
          p_justificativa:
            justificativa.trim() || null,
        }
      );

      if (error) throw error;

      const destino = {
        revisar: 'em_revisao',
        reabrir: 'em_andamento',
        concluir: 'concluida',
      }[acao];

      const posterior = data?.sessao;

      if (
        data?.status !== 'sucesso' ||
        posterior?.id !== sessao.id ||
        posterior.empresa_id !== sessao.empresa_id ||
        posterior.status_sessao !== destino ||
        BigInt(posterior.versao) !==
          BigInt(sessao.versao) + 1n
      ) {
        throw new Error(
          'Resposta da alteração incompatível.'
        );
      }

      operacaoConfirmada.current = true;

      setComprovante({

        id: posterior.id,

        empresaId: posterior.empresa_id,

        anterior: sessao.status_sessao,

        posterior: posterior.status_sessao,

        versaoAnterior: String(sessao.versao),

        versaoPosterior: String(posterior.versao),

        inicio: sessao.periodo_inicio,

        fim: sessao.periodo_fim,

        justificativa: justificativa.trim(),

        acao,

      });

      setAcao('');
      setContextoAcao(null);
      setJustificativa('');
      setCiente(false);

      setRequerAtualizacao(true);

    } catch (e) {

      setErro(
        (e.message || 'Falha na operação.') +
        ' Consulte novamente a situação da sessão ' +
        'antes de repetir.'
      );

      setRequerAtualizacao(true);
      setCiente(false);

    } finally {

      if (!operacaoConfirmada.current) {

        trava.current = false;
        setOcupado(false);
        onOcupado?.(false);

      }

      // Em caso de sucesso, preservar o bloqueio
      // ate a atualizacao da pagina.

    }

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
            {modoEncerramento

              ? 'Encerramento definitivo'

              : 'Revisão da sessão'}

          </h3>

          <p className="mt-1 text-xs text-slate-500">
            Situação: {
              STATUS[sessao.status_sessao] ||
              sessao.status_sessao
            }
          </p>
        </div>

        <button
          type="button"
          className={botao}
          disabled={bloqueado || ocupado}
          onClick={() => setAberto(v => !v)}
        >
          {aberto ? 'Recolher' : 'Revisar pendências'}
        </button>

      </div>


      {comprovante && (

        <ModalOperacional

          titulo="Operação concluída"

          tamanho="medio"

          fecharComEscape={false}

          ocupado={true}

          rodape={

            <button

              type="button"

              className={botao +
                ' w-full bg-[#00365e] text-white'}

              onClick={() =>
                window.location.reload()
              }

            >

              <RefreshCw size={18}/>

              Atualizar página e continuar

            </button>

          }

        >

          <div className="space-y-4 p-3">

            <div role="status"
              className="space-y-3 rounded-xl
                border border-green-200
                bg-green-50 p-5 text-green-900">

              <CheckCircle2 size={38}
                className="text-green-700"/>

              <h3 className="text-xl font-bold">

                {comprovante.acao === 'concluir'

                  ? 'Sessão encerrada com sucesso'

                  : 'Sessão atualizada com sucesso'}

              </h3>

              <p className="text-sm">

                A alteração foi confirmada
                pelo sistema financeiro.

              </p>

            </div>

            <div className="grid grid-cols-2
              gap-3 rounded-xl border p-4">

              <div>

                <p className="text-xs text-slate-500">

                  Situação anterior

                </p>

                <p className="font-medium">

                  {STATUS[comprovante.anterior]}

                </p>

              </div>

              <div>

                <p className="text-xs text-slate-500">

                  Nova situação

                </p>

                <p className="font-semibold
                  text-green-800">

                  {STATUS[comprovante.posterior]}

                </p>

              </div>

              <div>

                <p className="text-xs text-slate-500">

                  Versão anterior

                </p>

                <p className="font-medium">

                  {comprovante.versaoAnterior}

                </p>

              </div>

              <div>

                <p className="text-xs text-slate-500">

                  Nova versão

                </p>

                <p className="font-medium">

                  {comprovante.versaoPosterior}

                </p>

              </div>

              <p className="col-span-2 break-all
                text-xs text-slate-500">

                Sessão: {comprovante.id}

              </p>

            </div>

            {comprovante.justificativa && (

              <div className="rounded-xl border p-4">

                <p className="mb-2 text-xs
                  font-semibold text-slate-500">

                  Justificativa informada

                </p>

                <p className="whitespace-pre-wrap
                  break-words text-sm">

                  {comprovante.justificativa}

                </p>

              </div>

            )}

            {comprovante.acao === 'concluir' && (

              <p className="flex items-start gap-2
                rounded-lg bg-blue-50 p-3
                text-sm text-blue-900">

                <Lock size={18}
                  className="shrink-0"/>

                O período está concluído e sujeito
                às proteções financeiras do sistema.

              </p>

            )}

            <p className="text-xs text-slate-500">

              Atualize a página para carregar a nova
              situação da sessão. As operações permanecem
              bloqueadas até essa atualização.

            </p>

          </div>

        </ModalOperacional>

      )}


      {aberto && (

        <>

          <button
            type="button"
            className={botao}
            disabled={bloqueado || ocupado || carregando}
            onClick={() => {
              setAcao('');
              setCiente(false);
              setRevisao(v => v + 1);
            }}
          >
            <RefreshCw size={16}/>
            Atualizar indicadores
          </button>

          {carregando && (
            <p className="flex items-center gap-2 text-sm">
              <Loader2 size={18} className="animate-spin"/>
              Verificando pendências...
            </p>
          )}

          {erro && (
            <p role="alert"
              className="rounded-lg bg-red-50
                p-3 text-sm text-red-800">
              {erro}
            </p>
          )}

          {dados && (

            <>

              {modoEncerramento &&
                sessao.status_sessao === 'em_andamento' && (

                  <p className="rounded-lg border
                    border-blue-200 bg-blue-50 p-3
                    text-sm text-blue-900">

                    Acesse a etapa 04 — Revisão para
                    encaminhar a sessão antes do
                    encerramento definitivo.

                  </p>

                )}



              <div className="grid grid-cols-2 gap-3">

                <div className="rounded-lg border p-3">
                  <p className="text-xs text-slate-500">
                    Total de extratos
                  </p>
                  <p className="text-xl font-bold">
                    {indicadores.total_extratos}
                  </p>
                </div>

                <div className="rounded-lg border p-3">
                  <p className="text-xs text-slate-500">
                    Total de títulos
                  </p>
                  <p className="text-xl font-bold">
                    {indicadores.total_titulos}
                  </p>
                </div>

              </div>

              <div className="divide-y rounded-lg border">

                {INDICADORES.map(([chave, nome]) => {

                  const valor = Number(indicadores[chave]);

                  return (

                    <div key={chave}
                      className="flex items-center gap-3 p-3">

                      {valor === 0
                        ? <CheckCircle2 size={18}
                            className="text-green-700"/>
                        : <AlertCircle size={18}
                            className="text-amber-700"/>}

                      <span className="flex-1 text-sm">
                        {nome}
                      </span>

                      <span className={
                        'font-semibold ' +
                        (valor === 0
                          ? 'text-green-700'
                          : 'text-amber-700')
                      }>
                        {valor}
                      </span>

                    </div>

                  );

                })}

              </div>

              <div className="grid gap-3 sm:grid-cols-2">

                {[
                  ['saldo_extratos_pendente',
                   'Saldo de extratos a conciliar'],
                  ['saldo_titulos_pendente',
                   'Saldo de títulos a conciliar'],
                ].map(([chave, nome]) => (

                  <div key={chave}
                    className="rounded-lg border p-3">

                    <p className="text-xs text-slate-500">
                      {nome}
                    </p>

                    <p className="text-xl font-bold">
                      {moeda(indicadores[chave])}
                    </p>

                  </div>

                ))}

              </div>

              {sessao.status_sessao === 'concluida' ? (

                <p className="flex items-center gap-2
                  rounded-lg bg-green-50 p-3
                  text-sm text-green-800">

                  <Lock size={18}/>
                  Sessão concluída. Somente consulta.

                </p>

              ) : podeConcluir ? (

                <p className="rounded-lg bg-green-50
                  p-3 text-sm text-green-800">

                  Nenhuma pendência identificada.
                  Sessão apta ao encerramento.

                </p>

              ) : (

                <div className="space-y-2 rounded-lg
                  bg-amber-50 p-3 text-amber-900">

                  <p className="flex items-center gap-2
                    text-sm font-semibold">

                    <Lock size={18}/>
                    Encerramento indisponível

                  </p>

                  {dados.motivos_bloqueio.map(motivo => (
                    <p key={motivo} className="text-xs">
                      {MOTIVOS[motivo] || motivo}
                    </p>
                  ))}

                  <p className="text-xs">
                    Confira e resolva as pendências aplicáveis
                    antes de concluir.
                  </p>

                </div>

              )}

              {podeEditar && (

                <div className="flex flex-wrap gap-2">

                  {!modoEncerramento &&
                    sessao.status_sessao === 'em_andamento' && (

                    <button type="button"
                      className={botao +
                        ' bg-[#00365e] text-white'}
                      disabled={
                        indisponivel ||
                        Number(indicadores.grupos_pendentes) > 0
                      }
                      onClick={() => preparar('revisar')}
                    >
                      <ClipboardCheck size={17}/>
                      Encaminhar para revisão
                    </button>

                  )}

                  {!modoEncerramento &&
                    sessao.status_sessao === 'em_revisao' && (

                    <button type="button"
                      className={botao}
                      disabled={indisponivel}
                      onClick={() => preparar('reabrir')}
                    >
                      <Undo2 size={17}/>
                      Retornar à operação
                    </button>

                  )}

                  {modoEncerramento &&
                    ['em_andamento', 'em_revisao'].includes(
                    sessao.status_sessao
                  ) && (

                    <button type="button"
                      className={botao +
                        ' bg-green-700 text-white'}
                      disabled={indisponivel || !podeConcluir}
                      onClick={() => preparar('concluir')}
                    >
                      <Lock size={17}/>
                      Encerrar sessão
                    </button>

                  )}

                </div>

              )}

              {acao && !comprovante && (

                <ModalOperacional

                  titulo={{

                    revisar: 'Encaminhar para revisão',

                    reabrir: 'Retornar à operação',

                    concluir: 'Encerramento definitivo',

                  }[acao]}

                  tamanho="medio"

                  ocupado={ocupado}

                  fecharComEscape={false}

                >

                  <div className="space-y-4">

                    <header className="flex items-start
                      gap-3 rounded-xl border bg-white p-4">

                      <div className={

                        'rounded-lg p-3 ' +

                        (acao === 'concluir'

                          ? 'bg-red-100 text-red-800'

                          : 'bg-blue-100 text-blue-900')

                      }>

                        {acao === 'concluir'

                          ? <Lock size={24}/>

                          : acao === 'reabrir'

                            ? <Undo2 size={24}/>

                            : <ClipboardCheck size={24}/>}

                      </div>

                      <div className="min-w-0">

                        <h3 className="text-lg
                          font-bold text-blue-950">

                          {{

                            revisar:
                              'Encaminhar para revisão',

                            reabrir:
                              'Retornar à operação',

                            concluir:
                              'Encerramento definitivo',

                          }[acao]}

                        </h3>

                        <p className="mt-1 text-xs
                          text-slate-500">

                          Conciliação bancária

                        </p>

                      </div>

                    </header>

                    <div className="grid grid-cols-2
                      gap-3 rounded-xl border p-4">

                      <div>

                        <p className="text-xs
                          text-slate-500">

                          Situação atual

                        </p>

                        <p className="text-sm
                          font-semibold">

                          {STATUS[sessao.status_sessao]}

                        </p>

                      </div>

                      <div>

                        <p className="text-xs
                          text-slate-500">

                          Nova situação

                        </p>

                        <p className="text-sm
                          font-semibold text-blue-950">

                          {STATUS[{

                            revisar: 'em_revisao',

                            reabrir: 'em_andamento',

                            concluir: 'concluida',

                          }[acao]]}

                        </p>

                      </div>

                      <div>

                        <p className="text-xs
                          text-slate-500">

                          Início do período

                        </p>

                        <p className="text-sm
                          font-medium">

                          {sessao.periodo_inicio
                            .slice(0, 10)
                            .split('-')
                            .reverse()
                            .join('/')}

                        </p>

                      </div>

                      <div>

                        <p className="text-xs
                          text-slate-500">

                          Final do período

                        </p>

                        <p className="text-sm
                          font-medium">

                          {sessao.periodo_fim
                            .slice(0, 10)
                            .split('-')
                            .reverse()
                            .join('/')}

                        </p>

                      </div>

                      <p className="col-span-2
                        break-all text-xs text-slate-500">

                        Sessão: {sessao.id}

                        {' | Versão: '}

                        {String(sessao.versao)}

                      </p>

                    </div>

                    {acao === 'concluir' && (

                      <section className="space-y-3
                        rounded-xl border bg-white p-4">

                        <h4 className="font-semibold
                          text-blue-950">

                          Critérios de encerramento

                        </h4>

                        <div className="divide-y">

                          {INDICADORES.map(
                            ([chave, nome]) => (

                            <div key={chave}
                              className="flex items-center
                                gap-2 py-2 text-sm">

                              {Number(
                                indicadores[chave]
                              ) === 0

                                ? <CheckCircle2 size={17}
                                    className="text-green-700"/>

                                : <AlertCircle size={17}
                                    className="text-red-700"/>}

                              <span className="flex-1">

                                {nome}

                              </span>

                              <strong>

                                {indicadores[chave]}

                              </strong>

                            </div>

                          ))}

                        </div>

                        <div className="grid
                          grid-cols-2 gap-3 border-t pt-3">

                          <div>

                            <p className="text-xs
                              text-slate-500">

                              Saldo de extratos

                            </p>

                            <p className="font-semibold">

                              {moeda(
                                indicadores
                                  .saldo_extratos_pendente
                              )}

                            </p>

                          </div>

                          <div>

                            <p className="text-xs
                              text-slate-500">

                              Saldo de títulos

                            </p>

                            <p className="font-semibold">

                              {moeda(
                                indicadores
                                  .saldo_titulos_pendente
                              )}

                            </p>

                          </div>

                        </div>

                        {!podeConcluir && (

                          <p role="alert"
                            className="rounded-lg
                              bg-red-50 p-3 text-sm
                              text-red-800">

                            O encerramento não está
                            disponível neste momento.

                          </p>

                        )}

                        <p className="text-xs
                          text-slate-500">

                          Os critérios serão novamente
                          verificados no backend antes
                          da gravação definitiva.

                        </p>

                      </section>

                    )}

                    {acao === 'revisar' && (

                      <p className="rounded-lg
                        bg-blue-50 p-3 text-sm
                        text-blue-900">

                        A sessão será encaminhada para
                        análise dos critérios de
                        encerramento. Esta ação não
                        representa o encerramento definitivo.

                      </p>

                    )}

                    {acao === 'reabrir' && (

                      <p className="rounded-lg
                        bg-amber-50 p-3 text-sm
                        text-amber-900">

                        A sessão retornará à situação
                        Em andamento, permitindo novas
                        operações conforme as permissões
                        e validações vigentes.

                      </p>

                    )}

                    {erro && (

                      <p role="alert"
                        className="rounded-lg
                          bg-red-50 p-3 text-sm
                          text-red-800">

                        {erro}

                      </p>

                    )}

                    <form
                  onSubmit={executar}
                  className="space-y-3 rounded-lg
                    border bg-slate-50 p-4"
                >

                  <h4 className="font-semibold text-sm">

                    {{
                      revisar: 'Confirmar envio para revisão',
                      reabrir: 'Confirmar retorno à operação',
                      concluir: 'Confirmar encerramento definitivo',
                    }[acao]}

                  </h4>

                  {acao === 'concluir' && (

                    <p className="rounded-lg bg-red-50
                      p-3 text-sm text-red-800">

                      O encerramento é definitivo.
                      A sessão não poderá ser reaberta.

                    </p>

                  )}

                  <fieldset
                    disabled={indisponivel}
                    className="space-y-3"
                  >

                    <label className="block space-y-1">

                      <span className="text-sm">
                        Justificativa {
                          acao === 'revisar'
                            ? '(opcional)'
                            : '(obrigatória)'
                        }
                      </span>

                      <textarea
                        className="w-full rounded-lg
                          border bg-white p-3 text-sm"
                        rows={3}
                        required={acao !== 'revisar'}
                        minLength={
                          acao === 'revisar' ? 0 : 10
                        }
                        maxLength={1500}
                        value={justificativa}
                        onChange={e => {
                          setJustificativa(e.target.value);
                          setCiente(false);
                        }}
                      />

                    </label>

                    <label className="flex items-start
                      gap-2 text-sm">

                      <input
                        type="checkbox"
                        checked={ciente}
                        onChange={e =>
                          setCiente(e.target.checked)
                        }
                      />

                      {{
                        revisar:
                          'Confirmo o envio desta sessão para revisão.',

                        reabrir:
                          'Confirmo o retorno desta sessão à operação.',

                        concluir:
                          'Conferi os critérios e estou ciente de que o encerramento é definitivo e não permite reabertura.',

                      }[acao]}

                    </label>

                    <button
                      type="submit"
                      className={botao + (
                        acao === 'concluir'
                          ? ' bg-red-700 text-white'
                          : ' bg-[#00365e] text-white'
                      )}
                      disabled={
                        !ciente ||
                        indisponivel ||
                        (
                          acao !== 'revisar' &&
                          justificativa.trim().length < 10
                        )
                      }
                    >
                      {ocupado
                        ? <Loader2 size={17}
                            className="animate-spin"/>
                        : <CheckCircle2 size={17}/>}

                      {{
                        revisar: 'Encaminhar para revisão',
                        reabrir: 'Retornar à operação',
                        concluir: 'Encerrar definitivamente',
                      }[acao]}
                    </button>

                  </fieldset>

                  <button
                    type="button"
                    className={botao}
                    disabled={ocupado}
                    onClick={() => {

                      if (trava.current) return;

                      setAcao('');
                      setContextoAcao(null);
                      setJustificativa('');
                      setCiente(false);

                    }}
                  >
                    Cancelar
                  </button>

                </form>

                    {ocupado && (

                      <p role="status"
                        className="flex items-center
                          gap-2 rounded-lg bg-blue-50
                          p-3 text-sm text-blue-900">

                        <Loader2 size={18}
                          className="animate-spin"/>

                        Validando e alterando a sessão.
                        Não feche a página.

                      </p>

                    )}

                  </div>

                </ModalOperacional>

              )}

              <p className="text-xs text-slate-500">

                Os indicadores podem representar pendências
                sobrepostas. A decisão final de encerramento
                é validada diretamente pelo banco de dados.

              </p>

            </>

          )}

        </>

      )}

    </section>

  );

}
