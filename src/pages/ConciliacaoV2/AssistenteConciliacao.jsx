import { useState } from 'react';

import {

  WandSparkles,
  Pause,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Circle,
  CircleDot,
  Lock,
  RefreshCw,
  Loader2,
  ListChecks,
  ChevronDown,
  ChevronUp,
  Target,

} from 'lucide-react';

import {

  ETAPAS_GUIA,
  obterFluxoGuiado,
  obterIndicadoresGuia,

} from './fluxoConciliacao';

const numero = valor =>
  Number(valor).toLocaleString('pt-BR');

const botaoSecundario =
  'flex items-center justify-center gap-1.5 ' +
  'rounded-lg border bg-white px-3 py-2 ' +
  'text-xs font-medium text-slate-700 ' +
  'hover:bg-slate-50 disabled:opacity-40';

const botaoPrincipal =
  'flex items-center justify-center gap-2 ' +
  'rounded-lg bg-[#00365e] px-4 py-2.5 ' +
  'text-sm font-medium text-white ' +
  'hover:bg-blue-950 disabled:opacity-40';

function ProgressoGuia({ dados, etapa }) {

  return (

    <div className="space-y-2">

      <div className="flex items-center
        justify-between gap-2">

        <p className="flex items-center gap-2
          text-xs font-semibold text-slate-700">

          <ListChecks size={15}/>

          Situação das etapas

        </p>

        <p className="text-[11px] text-slate-500">

          Indicadores da sessão

        </p>

      </div>

      <div className="grid grid-cols-3 gap-1.5">

        {ETAPAS_GUIA.map((item, indice) => {

          const situacao =
            dados.etapas?.[item.id];

          const concluida =
            situacao?.estado === 'concluida';

          const bloqueada =
            situacao?.estado === 'bloqueada';

          const atual =
            etapa === item.id;

          const Icone = concluida

            ? CheckCircle2

            : bloqueada

              ? Lock

              : atual

                ? CircleDot

                : Circle;

          return (

            <div

              key={item.id}

              title={situacao?.texto || item.nome}

              aria-current={atual ? 'step' : undefined}

              className={

                'min-w-0 rounded-lg border p-2 ' +

                (atual

                  ? 'border-blue-300 bg-blue-50'

                  : 'border-slate-200 bg-white')

              }

            >

              <div className="flex items-center gap-1">

                <Icone

                  size={14}

                  className={

                    concluida

                      ? 'shrink-0 text-emerald-700'

                      : atual

                        ? 'shrink-0 text-blue-900'

                        : 'shrink-0 text-slate-400'

                  }

                />

                <span className="text-[10px]
                  font-medium text-slate-500">

                  {String(indice + 1).padStart(2, '0')}

                </span>

              </div>

              <p className="mt-1 break-words
                text-[11px] font-medium text-slate-700">

                {item.nome}

              </p>

              <p className="mt-1 break-words
                text-[10px] text-slate-500">

                {situacao?.texto || 'Não consultado'}

              </p>

            </div>

          );

        })}

      </div>

    </div>

  );

}

function OrientacaoAtual({

  fluxo,
  dados,
  etapaAtiva,
  subabaAtiva,
  bloqueado,
  onNavegar,
  onAtualizar,

}) {

  const [indice, setIndice] =
    useState(fluxo.prioridade);

  const tarefas = fluxo.tarefas;

  const posicao = Math.min(
    indice,
    Math.max(0, tarefas.length - 1)
  );

  const tarefa = tarefas[posicao];

  if (!tarefa) return null;

  const indicadores = obterIndicadoresGuia(
    fluxo.etapa,
    dados.indicadores
  );

  const destinoAtual =

    tarefa.etapa === etapaAtiva &&
    (
      !tarefa.subaba ||
      tarefa.subaba === subabaAtiva
    );

  return (

    <div className="space-y-4">

      <ProgressoGuia

        dados={dados}

        etapa={fluxo.etapa}

      />

      <div className="grid grid-cols-1 gap-4">

        <div className="min-w-0 space-y-3">

          <div className="flex items-start gap-3">

            <div className="rounded-lg
              bg-blue-100 p-2 text-blue-900">

              <Target size={21}/>

            </div>

            <div className="min-w-0 flex-1">

              <p className="text-[10px]
                font-semibold uppercase
                tracking-wider text-blue-700">

                Orientação {posicao + 1}
                {' de '}{tarefas.length}

              </p>

              <h4 className="mt-1 text-base
                font-bold text-blue-950">

                {tarefa.titulo}

              </h4>

              <p className="mt-2 text-sm
                leading-relaxed text-slate-600">

                {tarefa.descricao}

              </p>

            </div>

          </div>

          <ol className="space-y-2
            rounded-lg border bg-white p-3">

            {tarefa.instrucoes.map((instrucao, i) => (

              <li key={i}
                className="flex items-start
                  gap-2 text-sm text-slate-700">

                <span className="flex h-6 w-6
                  shrink-0 items-center justify-center
                  rounded-full bg-slate-100
                  text-xs font-semibold text-blue-900">

                  {i + 1}

                </span>

                <span className="pt-0.5">

                  {instrucao}

                </span>

              </li>

            ))}

          </ol>

          {tarefa.etapa && (

            <button

              type="button"

              disabled={bloqueado}

              onClick={() => onNavegar(tarefa)}

              className={botaoPrincipal}

            >

              {destinoAtual

                ? 'Destacar ferramenta'

                : 'Acessar ferramenta recomendada'}

              <ArrowRight size={17}/>

            </button>

          )}

          {!tarefa.etapa && (

            <p className="rounded-lg border
              border-slate-200 bg-white p-3
              text-xs text-slate-600">

              Esta regularização deve ser realizada
              fora do painel operacional da sessão.

            </p>

          )}

        </div>

        <div className="min-w-0 space-y-3">

          {indicadores.length > 0 && (

            <div className="rounded-lg
              border bg-white p-3">

              <h5 className="mb-3 text-xs
                font-semibold text-slate-700">

                Diagnóstico atual

              </h5>

              <div className="space-y-2">

                {indicadores.map(([nome, valor]) => (

                  <div key={nome}
                    className="flex items-center
                      justify-between gap-2 text-xs">

                    <span className="text-slate-500">

                      {nome}

                    </span>

                    <span className="font-bold
                      tabular-nums text-slate-800">

                      {numero(valor)}

                    </span>

                  </div>

                ))}

              </div>

            </div>

          )}

          {tarefas.length > 1 && (

            <div className="space-y-1
              rounded-lg border bg-white p-2">

              <p className="px-2 py-1 text-xs
                font-semibold text-slate-600">

                Orientações desta etapa

              </p>

              {tarefas.map((item, i) => (

                <button

                  key={item.id}

                  type="button"

                  disabled={bloqueado}

                  aria-pressed={posicao === i}

                  onClick={() => setIndice(i)}

                  className={

                    'flex w-full items-start gap-2 ' +
                    'rounded-md p-2 text-left text-xs ' +
                    'disabled:opacity-40 ' +

                    (posicao === i

                      ? 'bg-blue-50 font-medium text-blue-950'

                      : 'text-slate-600 hover:bg-slate-50')

                  }

                >

                  {posicao === i

                    ? <CircleDot size={15}
                        className="shrink-0"/>

                    : <Circle size={15}
                        className="shrink-0"/>}

                  {item.titulo}

                </button>

              ))}

            </div>

          )}

        </div>

      </div>

      <div className="flex flex-wrap
        items-center gap-2 border-t border-blue-100 pt-3">

        {tarefas.length > 1 && (

          <>

            <button

              type="button"

              disabled={bloqueado || posicao === 0}

              onClick={() => setIndice(posicao - 1)}

              className={botaoSecundario}

            >

              <ChevronLeft size={15}/>

              Anterior

            </button>

            <button

              type="button"

              disabled={
                bloqueado ||
                posicao + 1 >= tarefas.length
              }

              onClick={() => setIndice(posicao + 1)}

              className={botaoSecundario}

            >

              Próxima orientação

              <ChevronRight size={15}/>

            </button>

          </>

        )}

        <button

          type="button"

          disabled={bloqueado}

          onClick={onAtualizar}

          className={botaoSecundario + ' sm:ml-auto'}

        >

          <RefreshCw size={15}/>

          Reavaliar próxima etapa

        </button>

      </div>

      <p className="text-[11px] leading-relaxed
        text-slate-500">

        As orientações podem ser consultadas livremente.
        A próxima etapa operacional é determinada pelos
        indicadores reais. Avançar uma orientação não
        regulariza registros nem elimina pendências.

      </p>

    </div>

  );

}

export default function AssistenteConciliacao({

  sessao,
  estado,
  etapaAtiva,
  subabaAtiva,
  bloqueado,
  podeEditar,
  onNavegar,
  onAtualizar,
  onPausar,
  onOcultar,

}) {

  const [recolhido, setRecolhido] =
    useState(false);

  const dados = estado?.dados;

  const fluxo = obterFluxoGuiado(
    sessao,
    dados
  );

  const carregando =
    estado?.carregando || bloqueado;

  return (

    <aside

      id="cb-assistente-guiado"

      aria-label="Assistente de conciliação guiada"

      className="space-y-4 rounded-xl
        border border-blue-200 bg-blue-50/40 p-4"

    >

      <header className="flex flex-wrap
        items-center justify-between gap-3">

        <div className="flex items-center gap-3">

          <div className="rounded-xl
            bg-[#00365e] p-2.5 text-white">

            <WandSparkles size={23}/>

          </div>

          <div>

            <h3 className="font-bold text-blue-950">

              Assistente CP PRO

            </h3>

            <p className="text-xs text-slate-500">

              Conciliação guiada

            </p>

          </div>

        </div>

        <div className="flex items-center gap-2">

          <button

            type="button"

            aria-expanded={!recolhido}

            aria-controls="cb-assistente-conteudo"

            onClick={() => setRecolhido(v => !v)}

            className={botaoSecundario}

          >

            {recolhido

              ? <ChevronDown size={16}/>

              : <ChevronUp size={16}/>}

            {recolhido ? 'Expandir' : 'Recolher'}

          </button>

          <button

            type="button"

            onClick={onOcultar}

            className={botaoSecundario}

            aria-label="Minimizar assistente"

          >

            <ChevronDown size={16}/>

            Minimizar

          </button>

          <button

            type="button"

            disabled={bloqueado}

            onClick={onPausar}

            className={botaoSecundario}

          >

            <Pause size={15}/>

            Pausar guia

          </button>

        </div>

      </header>

      <div

        id="cb-assistente-conteudo"

        hidden={recolhido}

      >

        {carregando ? (

          <div role="status"
            className="flex items-center
              gap-2 py-3 text-sm text-slate-600">

            <Loader2 size={18}
              className="animate-spin text-blue-900"/>

            {bloqueado

              ? 'Aguardando a operação em andamento...'

              : 'Analisando os indicadores da sessão...'}

          </div>

        ) : estado?.erro ? (

          <div role="alert"
            className="space-y-3 rounded-lg
              border border-red-200 bg-white p-3">

            <p className="flex items-center
              gap-2 text-sm text-red-700">

              <AlertCircle size={18}/>

              {estado.erro}

            </p>

            <button

              type="button"

              onClick={onAtualizar}

              className={botaoSecundario}

            >

              <RefreshCw size={15}/>

              Consultar novamente

            </button>

          </div>

        ) : !podeEditar &&
             sessao.status_sessao !== 'concluida' &&
             sessao.status_sessao !== 'cancelada' ? (

          <div className="rounded-lg
            border bg-white p-3 text-sm
            text-slate-600">

            <p className="flex items-center gap-2
              font-medium text-blue-950">

              <Lock size={17}/>

              Modo somente consulta

            </p>

            <p className="mt-2">

              Seu perfil não possui permissão
              de edição para executar as orientações
              financeiras desta sessão.

            </p>

            {dados && (

              <div className="mt-3">

                <ProgressoGuia

                  dados={dados}

                  etapa={etapaAtiva}

                />

              </div>

            )}

          </div>

        ) : fluxo ? (

          <OrientacaoAtual

            key={fluxo.chave}

            fluxo={fluxo}

            dados={dados}

            etapaAtiva={etapaAtiva}

            subabaAtiva={subabaAtiva}

            bloqueado={bloqueado}

            onNavegar={onNavegar}

            onAtualizar={onAtualizar}

          />

        ) : (

          <p className="text-sm text-slate-500">

            Não há indicadores disponíveis
            para recomendar uma operação.

          </p>

        )}

      </div>

    </aside>

  );

}
