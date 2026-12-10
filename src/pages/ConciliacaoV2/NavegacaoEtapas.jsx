import { CheckCircle2, AlertCircle, Clock3, ShieldCheck } from 'lucide-react';
import {
  Tags,
  ArrowLeftRight,
  ClipboardCheck,
  ListChecks,
  Lock,
  FileText,
  Settings2,
  ChevronRight,
} from 'lucide-react';

export const ETAPAS_CONCILIACAO = [

  {
    id: 'classificacao',
    numero: '01',
    nome: 'Classificação',
    icone: Tags,
    descricao:
      'Identifique e classifique as movimentações bancárias.',
  },

  {
    id: 'conciliacao',
    numero: '02',
    nome: 'Conciliação',
    icone: ArrowLeftRight,
    descricao:
      'Relacione os débitos bancários aos títulos pagos.',
  },

  {
    id: 'tratamentos',
    numero: '03',
    nome: 'Tratamentos',
    icone: ClipboardCheck,
    descricao:
      'Valide tarifas, encargos e outras movimentações.',
  },

  {
    id: 'revisao',
    numero: '04',
    nome: 'Revisão',
    icone: ListChecks,
    descricao:
      'Confira os indicadores e as pendências da sessão.',
  },

  {
    id: 'encerramento',
    numero: '05',
    nome: 'Encerramento',
    icone: Lock,
    descricao:
      'Conclua definitivamente o período regularizado.',
  },

  {
    id: 'relatorios',
    numero: '06',
    nome: 'Relatórios',
    icone: FileText,
    descricao:
      'Consulte e exporte os relatórios financeiros.',
  },

];

export default function NavegacaoEtapas({

  etapaAtiva,
  onAlterarEtapa,
  bloqueado = false,
  progresso = null,

}) {

  const etapa = ETAPAS_CONCILIACAO.find(
    item => item.id === etapaAtiva
  );

  function navegar(id) {

    if (!bloqueado) {
      onAlterarEtapa(id);
    }

  }

  function navegarTeclado(evento, indice) {

    if (bloqueado) return;

    const total = ETAPAS_CONCILIACAO.length;

    let destino;

    switch (evento.key) {

      case 'ArrowRight':
        destino = (indice + 1) % total;
        break;

      case 'ArrowLeft':
        destino = (indice - 1 + total) % total;
        break;

      case 'Home':
        destino = 0;
        break;

      case 'End':
        destino = total - 1;
        break;

      default:
        return;

    }

    evento.preventDefault();

    const id = ETAPAS_CONCILIACAO[destino].id;

    navegar(id);

    evento.currentTarget
      .closest('[role="tablist"]')
      ?.querySelector(`[data-etapa="${id}"]`)
      ?.focus();

  }

  return (

    <div className="sticky top-0 z-20 space-y-2
      rounded-xl border border-slate-200
      bg-white p-2 shadow-sm">

      <div className="flex items-center gap-2">

        <nav

          role="tablist"

          aria-label="Etapas da conciliação"

          className="flex min-w-0 flex-1
            items-stretch gap-1 overflow-x-auto
            pb-1"

        >

          {ETAPAS_CONCILIACAO.map((item, indice) => {

            const Icone = item.icone;

            const ativa = etapaAtiva === item.id;

            const situacao =
              progresso?.etapas?.[item.id];

            const IconeStatus = {

              concluida: CheckCircle2,
              pendente: AlertCircle,
              aguardando: Clock3,
              bloqueada: Lock,
              disponivel: ShieldCheck,

            }[situacao?.estado];



            return (

              <button

                key={item.id}

                id={`cb-tab-${item.id}`}

                data-etapa={item.id}

                type="button"

                role="tab"

                aria-selected={ativa}

                aria-controls={
                  item.id === 'encerramento'
                    ? 'cb-etapa-revisao'
                    : `cb-etapa-${item.id}`
                }

                tabIndex={
                  ativa ||
                  etapaAtiva === 'configuracoes' && indice === 0
                    ? 0
                    : -1
                }

                disabled={bloqueado}

                onClick={() => navegar(item.id)}

                onKeyDown={e =>
                  navegarTeclado(e, indice)
                }

                className={

                  'group flex min-w-[155px] flex-1 ' +
                  'items-center justify-center gap-2 ' +
                  'whitespace-nowrap rounded-lg border ' +
                  'px-3 py-3 text-sm font-medium ' +
                  'transition-colors duration-150 ' +
                  'focus-visible:outline-none ' +
                  'focus-visible:ring-2 ' +
                  'focus-visible:ring-blue-500 ' +
                  'disabled:cursor-not-allowed ' +
                  'disabled:opacity-60 ' +

                  (ativa
                    ? 'border-[#00365e] bg-[#00365e] text-white'
                    : 'border-transparent bg-slate-50 ' +
                      'text-slate-600 hover:border-blue-200 ' +
                      'hover:bg-blue-50 hover:text-blue-950')

                }

              >

                <span className={

                  'text-[10px] font-bold ' +

                  (ativa
                    ? 'text-blue-200'
                    : 'text-slate-400')

                }>

                  {item.numero}

                </span>

                <Icone size={17} className="shrink-0"/>

                <div className="min-w-0 text-left">

                  <span className="block">

                    {item.nome}

                  </span>

                  {situacao && (

                    <span className={

                      'mt-1 flex items-center gap-1 ' +
                      'text-[10px] font-normal ' +

                      (ativa

                        ? 'text-blue-100'

                        : situacao.estado === 'concluida'

                          ? 'text-emerald-700'

                          : situacao.estado === 'pendente'

                            ? 'text-amber-700'

                            : 'text-slate-500')

                    }>

                      {IconeStatus && (

                        <IconeStatus

                          size={12}

                          className="shrink-0"

                        />

                      )}

                      {situacao.texto}

                    </span>

                  )}

                </div>

              </button>

            );

          })}

        </nav>

        <button

          type="button"

          disabled={bloqueado}

          onClick={() =>
            navegar(
              etapaAtiva === 'configuracoes'
                ? 'classificacao'
                : 'configuracoes'
            )
          }

          aria-label="Configurações da conciliação"

          aria-pressed={
            etapaAtiva === 'configuracoes'
          }

          title="Configurações"

          className={

            'flex shrink-0 items-center gap-2 ' +
            'rounded-lg border px-3 py-3 text-sm ' +
            'font-medium disabled:opacity-50 ' +

            (etapaAtiva === 'configuracoes'

              ? 'border-[#00365e] bg-[#00365e] text-white'

              : 'border-slate-200 text-slate-600 ' +
                'hover:bg-slate-100')

          }

        >

          <Settings2 size={18}/>

          <span className="hidden 2xl:inline">
            Configurações
          </span>

        </button>

      </div>

      <div className="flex items-center gap-2
        border-t border-slate-100 px-2 pt-2
        text-xs text-slate-500">

        <ChevronRight
          size={15}
          className="shrink-0 text-blue-900"
        />

        <span>

          {bloqueado

            ? 'Aguarde a conclusão da operação em andamento.'

            : etapa?.descricao ||

              'Gerencie as regras e os parâmetros da conciliação.'}

        </span>

      </div>

    </div>

  );

}
