import {

  Landmark,
  ReceiptText,
  CircleCheck,
  Clock,
  RefreshCw,
  Loader2,
  AlertCircle,
  Lightbulb,
  ArrowRight,
  ChevronDown,
  ChevronUp,

} from 'lucide-react';

import { useState } from 'react';

const numero = valor =>
  Number(valor).toLocaleString('pt-BR');

const moeda = valor =>
  Number(valor).toLocaleString(
    'pt-BR',
    {
      style: 'currency',
      currency: 'BRL',
    }
  );

const porcentagem = valor =>
  valor === null
    ? '—'
    : valor.toLocaleString(
        'pt-BR',
        {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }
      ) + '%';

function Cartao({

  titulo,
  valor,
  descricao,
  icone: Icone,
  cor = 'text-blue-900',

}) {

  return (

    <div className="min-w-0 rounded-xl
      border border-slate-200 bg-white p-3
      sm:p-4">

      <div className="flex items-center gap-2">

        <Icone
          size={17}
          className={`shrink-0 ${cor}`}
        />

        <p className="text-xs text-slate-500">

          {titulo}

        </p>

      </div>

      <p className={`mt-2 break-words
        text-lg font-bold tabular-nums
        sm:text-xl ${cor}`}>

        {valor}

      </p>

      <p className="mt-1 text-xs text-slate-500">

        {descricao}

      </p>

    </div>

  );

}

function Barra({

  titulo,
  valor,
  descricao,
  cor,

}) {

  return (

    <div className="min-w-0 space-y-2">

      <div className="flex flex-wrap
        items-center justify-between gap-2">

        <span className="text-xs
          font-medium text-slate-600">

          {titulo}

        </span>

        <span className="text-sm font-bold
          tabular-nums text-slate-800">

          {porcentagem(valor)}

        </span>

      </div>

      <div

        role={valor === null
          ? undefined
          : 'progressbar'}

        aria-label={titulo}

        aria-valuemin={0}

        aria-valuemax={100}

        aria-valuenow={
          valor === null
            ? undefined
            : Number(valor.toFixed(2))
        }

        className="h-2 overflow-hidden
          rounded-full bg-slate-100"

      >

        <div

          className={`h-full rounded-full
            transition-all duration-300 ${cor}`}

          style={{
            width: `${valor ?? 0}%`,
          }}

        />

      </div>

      <p className="text-xs text-slate-500">

        {descricao}

      </p>

    </div>

  );

}

export default function IndicadoresSessao({

  estado,
  bloqueado,
  onAtualizar,
  onNavegar,

}) {

  const [expandido, setExpandido] =
    useState(true);

  const {

    dados,
    carregando,
    erro,

  } = estado;

  if (carregando) {

    return (

      <div role="status"
        className="flex items-center gap-2
          rounded-xl border bg-white p-4
          text-sm text-slate-500">

        <Loader2 size={18}
          className="animate-spin text-blue-900"/>

        {bloqueado

          ? 'Aguardando conclusão da operação...'

          : 'Atualizando indicadores financeiros...'}

      </div>

    );

  }

  if (erro || !dados) {

    return (

      <div role="alert"
        className="flex flex-wrap items-center
          gap-3 rounded-xl border border-red-200
          bg-red-50 p-4 text-sm text-red-800">

        <AlertCircle size={20}/>

        <span className="flex-1">

          {erro || 'Indicadores indisponíveis.'}

        </span>

        <button
          type="button"
          disabled={bloqueado}
          onClick={onAtualizar}
          className="rounded-lg border bg-white
            px-3 py-2 text-xs">

          Tentar novamente

        </button>

      </div>

    );

  }

  const i = dados.indicadores;
  const p = dados.progresso;
  const recomendacao = dados.recomendacao;

  return (

    <section className="space-y-3">

      <div className="flex flex-wrap
        items-center justify-between gap-2">

        <div>

          <h3 className="text-sm font-semibold
            text-blue-950">

            Visão geral da sessão

          </h3>

          <p className="text-[11px] text-slate-500">

            Atualizado às {

              new Date(
                dados.consultadoEm
              ).toLocaleTimeString('pt-BR')

            }

          </p>

        </div>

        <div className="flex items-center gap-2">

          <button

            type="button"

            disabled={bloqueado}

            onClick={onAtualizar}

            aria-label="Atualizar indicadores"

            title="Atualizar indicadores"

            className="rounded-lg border bg-white
              p-2 text-slate-600
              hover:bg-slate-50"

          >

            <RefreshCw size={15}/>

          </button>

          <button

            type="button"

            aria-expanded={expandido}

            aria-controls="cb-indicadores-detalhes"

            onClick={() =>
              setExpandido(v => !v)
            }

            className="flex items-center gap-1
              rounded-lg border bg-white
              px-3 py-2 text-xs text-slate-600"

          >

            {expandido

              ? <ChevronUp size={15}/>

              : <ChevronDown size={15}/>}

            {expandido ? 'Recolher' : 'Expandir'}

          </button>

        </div>

      </div>

      <div className="grid grid-cols-2
        gap-3 xl:grid-cols-4">

        <Cartao

          titulo="Movimentações bancárias"

          valor={numero(i.total_extratos)}

          descricao={
            numero(i.classificacao_pendente) +
            ' classificações pendentes'
          }

          icone={Landmark}

        />

        <Cartao

          titulo="Títulos pagos"

          valor={numero(i.total_titulos)}

          descricao={
            numero(i.titulos_pendentes) +
            ' títulos pendentes'
          }

          icone={ReceiptText}

        />

        <Cartao

          titulo="Valor conciliado"

          valor={moeda(dados.valorConciliado)}

          descricao="Grupos confirmados na sessão"

          icone={CircleCheck}

          cor="text-emerald-700"

        />

        <Cartao

          titulo="Saldo de títulos pendentes"

          valor={moeda(i.saldo_titulos_pendente)}

          descricao="Valor ainda não alocado"

          icone={Clock}

          cor="text-amber-700"

        />

      </div>

      <div

        id="cb-indicadores-detalhes"

        hidden={!expandido}

        className="space-y-3"

      >

        <div className="grid grid-cols-1 gap-5
          rounded-xl border bg-white p-4
          md:grid-cols-3">

          <Barra

            titulo="Classificação financeira"

            valor={p.classificacao}

            descricao={
              numero(dados.extratosSemPendencia) +
              ' de ' + numero(i.total_extratos) +
              ' sem pendência de classificação'
            }

            cor="bg-blue-600"

          />

          <Barra

            titulo="Progresso financeiro"

            valor={p.financeiro}

            descricao={
              moeda(dados.valorConciliado) +
              ' conciliados'
            }

            cor="bg-emerald-600"

          />

          <Barra

            titulo="Regularização dos títulos"

            valor={p.titulos}

            descricao={
              numero(dados.titulosSemPendencia) +
              ' de ' + numero(i.total_titulos) +
              ' sem pendências'
            }

            cor="bg-teal-600"

          />

        </div>

        <div className="flex flex-wrap
          items-center gap-3 rounded-xl
          border border-blue-100 bg-blue-50/50 p-3">

          <div className="rounded-lg
            bg-blue-100 p-2 text-blue-900">

            <Lightbulb size={20}/>

          </div>

          <div className="min-w-0 flex-1">

            <p className="text-[10px]
              font-semibold uppercase
              tracking-wider text-blue-700">

              Próxima ação recomendada

            </p>

            <h4 className="mt-1 text-sm
              font-semibold text-blue-950">

              {recomendacao.titulo}

            </h4>

            <p className="mt-1 text-xs
              text-slate-600">

              {recomendacao.descricao}

            </p>

          </div>

          {recomendacao.etapa && (

            <button

              type="button"

              disabled={bloqueado}

              onClick={() =>
                onNavegar(recomendacao.etapa)
              }

              className="flex items-center gap-2
                rounded-lg bg-[#00365e]
                px-3 py-2 text-xs font-medium
                text-white disabled:opacity-40"

            >

              Acessar etapa

              <ArrowRight size={15}/>

            </button>

          )}

        </div>

        <p className="px-1 text-[11px]
          text-slate-400">

          Os indicadores representam critérios distintos.
          As pendências podem se sobrepor.
          A regularização depende das validações do sistema.

        </p>

      </div>

    </section>

  );

}
