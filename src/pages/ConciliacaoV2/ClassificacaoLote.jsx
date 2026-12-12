import ModalOperacional from './ModalOperacional';
import { useEffect, useRef, useState } from 'react';

import {
  Layers,
  Play,
  Square,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const LIMITE_LOTE = 50;

const INICIAL = {
  processados: 0,
  alterados: 0,
  classificados: 0,
  sugeridos: 0,
  conflitos: 0,
  pendentes: 0,
  lotes: 0,
};

const numero = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR');

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-4 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

function Indicador({ titulo, valor, cor = 'text-blue-950' }) {
  return (
    <div className="rounded-lg border bg-white p-3">
      <p className="text-xs text-slate-500">
        {titulo}
      </p>
      <p className={'mt-2 text-xl font-bold ' + cor}>
        {numero(valor)}
      </p>
    </div>
  );
}

export default function ClassificacaoLote({
  sessao,
  dados,
  onAlterar,
  bloqueado,
  onOcupado,
}) {
  const [aberto, setAberto] = useState(false);

  const [confirmarExecucao, setConfirmarExecucao] =
    useState(false);


  const [consultando, setConsultando] = useState(false);
  const [executando, setExecutando] = useState(false);
  const [total, setTotal] = useState(null);
  const [regras, setRegras] = useState(null);
  const [resumo, setResumo] = useState(INICIAL);
  const [estado, setEstado] = useState('pronto');
  const [erro, setErro] = useState('');

  const trava = useRef(false);
  const interrupcao = useRef(false);
  const montado = useRef(true);
  const callback = useRef(onAlterar);
  const callbackOcupado = useRef(onOcupado);

  useEffect(() => {
    callback.current = onAlterar;
    callbackOcupado.current = onOcupado;
  }, [onAlterar, onOcupado]);

  useEffect(() => {
    montado.current = true;
    interrupcao.current = false;

    return () => {
      montado.current = false;
      interrupcao.current = true;
    };
  }, []);

  const podeEditar =
    dados?.permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';

  const banco = (dados.instituicoes ?? [])
    .find(b => b.id === sessao.instituicao_id);

  async function consultar() {
    if (trava.current || bloqueado) return;

    trava.current = true;
    setConsultando(true);
    setErro('');
    setTotal(null);
    setRegras(null);

    try {
      const [movimentacoes, regrasAtivas] = await Promise.all([

        supabase
          .from('cb_extrato_transacoes')
          .select('id', {
            count: 'exact',
            head: true,
          })
          .eq('empresa_id', sessao.empresa_id)
          .eq('instituicao_id', sessao.instituicao_id)
          .eq('ativo', true)
          .gte('data_transacao', sessao.periodo_inicio)
          .lte('data_transacao', sessao.periodo_fim)
          .in('status_classificacao', [
            'pendente',
            'sugerida',
            'conflito',
          ]),

        supabase
          .from('cb_regras_classificacao')
          .select('id', {
            count: 'exact',
            head: true,
          })
          .eq('empresa_id', sessao.empresa_id)
          .eq('instituicao_id', sessao.instituicao_id)
          .eq('ativo', true)
          .eq('status_regra', 'aprovada'),

      ]);

      if (movimentacoes.error) {
        throw movimentacoes.error;
      }

      if (regrasAtivas.error) {
        throw regrasAtivas.error;
      }

      if (montado.current) {
        setTotal(movimentacoes.count ?? 0);
        setRegras(regrasAtivas.count ?? 0);
      }

    } catch (e) {
      if (montado.current) {
        setErro(
          e.message || 'Erro ao consultar o universo.'
        );
      }
    } finally {
      trava.current = false;

      if (montado.current) {
        setConsultando(false);
      }
    }
  }

  useEffect(() => {

    setConfirmarExecucao(false);

  }, [

    sessao.empresa_id,

    sessao.id,

    sessao.versao,

    sessao.status_sessao,

    sessao.instituicao_id,

    sessao.periodo_inicio,

    sessao.periodo_fim,

    total,

    regras,

    bloqueado,

    podeEditar,

    aberto,

  ]);

  async function executar() {
    if (
      !podeEditar ||
      trava.current ||
      bloqueado ||
      total === null ||
      total <= 0 ||
      regras === null ||
      regras <= 0
    ) {
      return;
    }

    if (!confirmarExecucao) return;

    setConfirmarExecucao(false);

    trava.current = true;
    interrupcao.current = false;

    setExecutando(true);
    callbackOcupado.current?.(true);
    setEstado('executando');
    setErro('');
    setResumo({ ...INICIAL });

    let cursor = null;
    let acumulado = { ...INICIAL };
    let houveRequisicao = false;

    try {
      while (
        montado.current &&
        !interrupcao.current
      ) {
        houveRequisicao = true;

        const { data, error } = await supabase.rpc(
          'cppro_cb_classificar_lote',
          {
            p_instituicao_id: sessao.instituicao_id,
            p_inicio: sessao.periodo_inicio,
            p_fim: sessao.periodo_fim,
            p_limite: LIMITE_LOTE,
            p_cursor: cursor,
          }
        );

        if (error) throw error;

        if (data?.status !== 'sucesso') {
          throw new Error(
            'O servidor não confirmou o lote.'
          );
        }

        const campos = [
          'processados',
          'alterados',
          'classificados',
          'sugeridos',
          'conflitos',
          'pendentes',
        ];

        const valores = {};

        for (const campo of campos) {
          const valor = data[campo];

          if (
            !Number.isSafeInteger(valor) ||
            valor < 0 ||
            valor > LIMITE_LOTE
          ) {
            throw new Error(
              'Retorno inválido no campo ' + campo
            );
          }

          valores[campo] = valor;
        }

        if (
          valores.classificados +
          valores.sugeridos +
          valores.conflitos +
          valores.pendentes !== valores.processados ||
          valores.alterados > valores.processados
        ) {
          throw new Error(
            'Os indicadores do lote estão inconsistentes.'
          );
        }

        for (const campo of campos) {
          acumulado[campo] += valores[campo];
        }

        acumulado.lotes += 1;

        if (montado.current) {
          setResumo({ ...acumulado });
        }

        if (valores.processados === 0) {
          break;
        }

        if (data.possui_proximo_lote === false) {
          break;
        }

        if (
          data.possui_proximo_lote !== true ||
          valores.processados !== LIMITE_LOTE ||
          typeof data.proximo_cursor !== 'string' ||
          !/^[0-9a-f-]{36}$/i.test(
            data.proximo_cursor
          ) ||
          (
            cursor !== null &&
            data.proximo_cursor <= cursor
          )
        ) {
          throw new Error(
            'Cursor de processamento inválido.'
          );
        }

        cursor = data.proximo_cursor;

        // Permite atualizar a interface entre lotes.
        await new Promise(resolve =>
          setTimeout(resolve, 120)
        );
      }

      if (montado.current) {
        setEstado(
          interrupcao.current
            ? 'interrompido'
            : 'concluido'
        );
      }

    } catch (e) {
      if (montado.current) {
        setEstado('erro');

        setErro(
          (e.message || 'Erro no processamento.') +
          ' Os lotes anteriores já confirmados ' +
          'foram preservados. Consulte novamente ' +
          'antes de reiniciar.'
        );
      }
    } finally {
      trava.current = false;

      if (montado.current) {
        setExecutando(false);
        setTotal(null);
        setRegras(null);

        callbackOcupado.current?.(false);

        if (houveRequisicao) {
          callback.current?.();
        }
      }
    }
  }

  function interromper() {
    interrupcao.current = true;
    setEstado('interrompendo');
  }

  const progresso = total > 0
    ? Math.min(100, resumo.processados / total * 100)
    : null;

  const mensagens = {
    pronto: 'Aguardando processamento.',
    executando: 'Processamento em andamento.',
    interrompendo:
      'Aguardando a conclusão do lote atual.',
    interrompido:
      'Processamento interrompido pelo usuário.',
    concluido:
      'Varredura de classificação concluída.',
    erro:
      'Processamento encerrado com erro.',
  };

  return (
    <section className="space-y-4 rounded-xl
      border bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>
          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">
            <Layers size={20}/>
            Classificação em lote
          </h3>

          <p className="mt-1 text-xs text-slate-500">
            Processamento sequencial das regras homologadas.
          </p>
        </div>

        <button
          type="button"
          disabled={executando || consultando || bloqueado}
          className={botao}
          onClick={() => setAberto(v => !v)}
        >
          Classificar em lote
        </button>

      </div>


      {aberto && (

        <ModalOperacional

          titulo="Classificação em lote"

          tamanho="grande"

          ocupado={executando || consultando}

          fecharComEscape={false}

          rodape={

            <div className="flex flex-wrap
              items-center justify-between gap-3">

              <p className="text-xs text-slate-500">
                Processamento sequencial: até 50 registros por lote.
              </p>

              <button

                type="button"

                disabled={executando || consultando}

                className={botao}

                onClick={() => {

                  if (
                    trava.current ||
                    (executando || consultando)
                  ) return;

                  setAberto(false);

                }}

              >

                Fechar

              </button>

            </div>

          }

        >

          <div className="space-y-4">

            <h3 className="text-lg font-bold
              text-blue-950">

              Classificação em lote

            </h3>

            <div className="rounded-lg bg-slate-50 p-3
            text-sm text-slate-700">

            <p className="font-semibold">
              {banco?.nome || 'Instituição selecionada'}
            </p>

            <p className="mt-1">
              {sessao.periodo_inicio}
              {' a '}
              {sessao.periodo_fim}
            </p>

            <p className="mt-2 text-xs">
              Escopo: todas as contas da instituição
              neste período, dentro da empresa atual.
            </p>

          </div>

          {!podeEditar && (
            <p className="rounded-lg bg-amber-50
              p-3 text-sm text-amber-800">
              A execução exige uma sessão em andamento
              e permissão de edição.
            </p>
          )}

          <button
            type="button"
            className={botao}
            disabled={
              executando || consultando || bloqueado
            }
            onClick={consultar}
          >
            {consultando
              ? <Loader2 size={16} className="animate-spin"/>
              : <RefreshCw size={16}/>}

            Consultar universo de classificação
          </button>

          {total !== null && (
            <div className="grid grid-cols-2 gap-3">

              <Indicador
                titulo="Registros potencialmente elegíveis"
                valor={total}
              />

              <Indicador
                titulo="Regras aprovadas e ativas"
                valor={regras}
              />

            </div>
          )}

          {regras === 0 && (
            <p className="rounded-lg bg-amber-50
              p-3 text-sm text-amber-800">
              Nenhuma regra aprovada nesta instituição.
              Homologue regras antes de executar.
            </p>
          )}

          <div className="flex flex-wrap gap-2">

            <button
              type="button"
              disabled={
                !podeEditar ||
                executando ||
                consultando ||
                bloqueado ||
                total === null ||
                total <= 0 ||
                regras === null ||
                regras <= 0
              }
              onClick={() =>
                setConfirmarExecucao(true)
              }
              className={botao +
                ' bg-[#00365e] text-white'}
            >
              <Play size={16}/>
              Revisar processamento
            </button>

            {executando && (
              <button
                type="button"
                disabled={estado === 'interrompendo'}
                onClick={interromper}
                className={botao +
                  ' border-red-200 text-red-700'}
              >
                <Square size={16}/>
                Interromper
              </button>
            )}

          </div>


          {confirmarExecucao && !executando && (

            <section className="space-y-3 rounded-xl
              border border-amber-200 bg-amber-50 p-4">

              <h4 className="font-semibold
                text-amber-950">

                Confirmar classificação em lote

              </h4>

              <p className="text-sm text-amber-900">

                Instituição:
                {' '}{banco?.nome || 'Selecionada'}

              </p>

              <p className="text-sm">

                Período:
                {' '}{sessao.periodo_inicio}
                {' a '}{sessao.periodo_fim}

              </p>

              <p className="text-sm">

                Universo estimado:
                {' '}{numero(total)} registro(s).

              </p>

              <p className="text-sm text-amber-900">

                A operação abrange todas as contas
                desta instituição no período,
                dentro da empresa atual.

                Classificações confirmadas
                serão preservadas.

              </p>

              <div className="flex flex-wrap gap-2">

                <button

                  type="button"

                  className={botao}

                  onClick={() =>
                    setConfirmarExecucao(false)
                  }

                >

                  Cancelar

                </button>

                <button

                  type="button"

                  className={botao +
                    ' bg-[#00365e] text-white'}

                  disabled={

                    !podeEditar ||
                    bloqueado ||
                    executando ||
                    consultando ||
                    !(total > 0) ||
                    !(regras > 0)

                  }

                  onClick={executar}

                >

                  Confirmar processamento

                </button>

              </div>

            </section>

          )}

          {executando && (
            <p className="rounded-lg bg-blue-50
              p-3 text-xs text-blue-900">
              Não feche a página durante o processamento.
              A interrupção ocorre entre lotes.
            </p>
          )}

          {erro && (
            <p role="alert" className="rounded-lg
              bg-red-50 p-3 text-sm text-red-700">
              {erro}
            </p>
          )}

          <div className="space-y-3 rounded-xl
            border bg-slate-50 p-4">

            <div className="flex flex-wrap items-center
              justify-between gap-2">

              <p className="flex items-center gap-2
                text-sm font-semibold">

                {executando
                  ? <Loader2 size={18}
                      className="animate-spin"/>
                  : estado === 'concluido'
                    ? <CheckCircle2 size={18}
                        className="text-emerald-700"/>
                    : <AlertCircle size={18}/>}

                {mensagens[estado]}
              </p>

              <span className="text-xs text-slate-500">
                {numero(resumo.lotes)} lote(s)
                {' confirmado(s)'}
              </span>

            </div>

            {executando && progresso !== null && (
              <div>
                <div className="mb-1 flex justify-between
                  text-xs text-slate-600">

                  <span>
                    {numero(resumo.processados)}
                    {' / '}
                    {numero(total)}
                  </span>

                  <span>
                    {progresso.toFixed(2)}%
                  </span>

                </div>

                <div className="h-3 overflow-hidden
                  rounded-full bg-slate-200">

                  <div
                    className="h-full rounded-full
                      bg-blue-800 transition-all"
                    style={{ width: `${progresso}%` }}
                  />

                </div>

                <p className="mt-1 text-xs text-slate-500">
                  Progresso estimado pelo universo inicial.
                </p>

              </div>
            )}

            <div className="grid grid-cols-2
              gap-3 lg:grid-cols-3">

              <Indicador
                titulo="Processados"
                valor={resumo.processados}
              />

              <Indicador
                titulo="Alterados"
                valor={resumo.alterados}
              />

              <Indicador
                titulo="Classificados"
                valor={resumo.classificados}
                cor="text-emerald-700"
              />

              <Indicador
                titulo="Sugeridos"
                valor={resumo.sugeridos}
                cor="text-blue-700"
              />

              <Indicador
                titulo="Conflitos"
                valor={resumo.conflitos}
                cor="text-red-700"
              />

              <Indicador
                titulo="Pendentes"
                valor={resumo.pendentes}
                cor="text-amber-700"
              />

            </div>

          </div>

          <p className="text-xs text-slate-500">
            Cada lote possui até 50 registros.
            Os resultados refletem esta execução,
            não o total histórico da instituição.
            Nenhuma conciliação financeira será
            confirmada por esta operação.
          </p>



          </div>

        </ModalOperacional>

      )}

    </section>

  );
}
