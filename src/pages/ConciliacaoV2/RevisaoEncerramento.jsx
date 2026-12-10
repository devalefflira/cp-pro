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

  const trava = useRef(false);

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

    if (!window.confirm(
      acao === 'concluir'
        ? 'Encerrar definitivamente esta sessão? ' +
          'Não será possível reabri-la após a conclusão.'
        : 'Confirmar a alteração da situação da sessão?'
    )) return;

    trava.current = true;
    setOcupado(true);
    setErro('');
    onOcupado?.(true);

    try {

      const atual = await consultar(sessao);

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

      window.alert(
        'Sessão atualizada com sucesso: ' +
        STATUS[destino] +
        '. A página será recarregada.'
      );

      window.location.reload();

    } catch (e) {

      setErro(
        (e.message || 'Falha na operação.') +
        ' Consulte novamente a situação da sessão ' +
        'antes de repetir.'
      );

      setRequerAtualizacao(true);
      setCiente(false);

    } finally {

      trava.current = false;
      setOcupado(false);
      onOcupado?.(false);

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

              {acao && (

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

                      Confirmo a alteração da situação da sessão.

                    </label>

                    <button
                      type="submit"
                      className={botao +
                        ' bg-green-700 text-white'}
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

                      Confirmar operação
                    </button>

                  </fieldset>

                  <button
                    type="button"
                    className={botao}
                    disabled={ocupado}
                    onClick={() => setAcao('')}
                  >
                    Cancelar
                  </button>

                </form>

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
