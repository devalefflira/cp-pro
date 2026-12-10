import {

  Calculator,
  CheckCircle2,
  AlertCircle,
  Eraser,
  ArrowDown,

} from 'lucide-react';

const moeda = centavos =>

  centavos === null

    ? '—'

    : (centavos / 100).toLocaleString(
        'pt-BR',
        {
          style: 'currency',
          currency: 'BRL',
        }
      );

export default function BarraSelecaoFinanceira({

  resumo,
  bloqueado,
  onLimpar,
  onConferir,

}) {

  const temSelecao =

    resumo.quantidadeExtratos > 0 ||
    resumo.quantidadeTitulos > 0;

  return (

    <section className="sticky bottom-0 z-10
      space-y-3 rounded-xl border border-blue-200
      bg-white p-3 shadow-md">

      <div className="flex flex-wrap
        items-center justify-between gap-2">

        <h3 className="flex items-center gap-2
          text-xs font-semibold text-blue-950">

          <Calculator size={16}/>

          Seleção financeira

        </h3>

        <span className="text-[11px]
          text-slate-500">

          {resumo.modalidade}

        </span>

      </div>

      <div className="grid grid-cols-3 gap-2">

        <div className="min-w-0">

          <p className="text-[10px]
            text-slate-500">

            Extratos ({resumo.quantidadeExtratos})

          </p>

          <p className="break-words text-sm
            font-bold tabular-nums text-blue-950">

            {moeda(resumo.totalExtratos)}

          </p>

        </div>

        <div className="min-w-0">

          <p className="text-[10px]
            text-slate-500">

            Títulos ({resumo.quantidadeTitulos})

          </p>

          <p className="break-words text-sm
            font-bold tabular-nums text-blue-950">

            {moeda(resumo.totalTitulos)}

          </p>

        </div>

        <div className="min-w-0">

          <p className="text-[10px]
            text-slate-500">

            Diferença

          </p>

          <p className={

            'break-words text-sm font-bold ' +
            'tabular-nums ' +

            (resumo.equilibrado

              ? 'text-emerald-700'

              : resumo.diferenca !== 0

                ? 'text-red-700'

                : 'text-slate-800')

          }>

            {moeda(resumo.diferenca)}

          </p>

        </div>

      </div>

      <div className="flex flex-wrap
        items-center justify-between gap-2">

        <div role="status"

          className={

            'flex min-w-0 items-center gap-1 ' +
            'text-[11px] ' +

            (resumo.equilibrado

              ? 'text-emerald-700'

              : 'text-slate-500')

          }

        >

          {resumo.equilibrado

            ? <CheckCircle2 size={15}/>

            : <AlertCircle size={15}/>}

          {!resumo.valoresValidos

            ? 'Total fora do limite de precisão.'

            : resumo.equilibrado

              ? 'Valores equilibrados'

              : !resumo.quantidadeExtratos ||
                !resumo.quantidadeTitulos

                ? 'Selecione extratos e títulos'

                : 'Valores divergentes'}

        </div>

        <div className="flex flex-wrap gap-2">

          <button

            type="button"

            disabled={bloqueado || !temSelecao}

            onClick={onLimpar}

            className="flex items-center gap-1
              rounded-lg border px-2.5 py-2
              text-xs text-slate-600
              disabled:opacity-40"

          >

            <Eraser size={14}/>

            Limpar

          </button>

          <button

            type="button"

            disabled={
              bloqueado ||
              !resumo.equilibrado
            }

            onClick={onConferir}

            className="flex items-center gap-1
              rounded-lg bg-[#00365e]
              px-3 py-2 text-xs font-medium
              text-white disabled:opacity-40"

          >

            Conferir conciliação

            <ArrowDown size={14}/>

          </button>

        </div>

      </div>

    </section>

  );

}
