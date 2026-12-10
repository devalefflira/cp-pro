import {

  Layers,
  ClipboardCheck,
  Tags,
  Cpu,
  ArrowLeftRight,
  History,
  ShieldCheck,
  SlidersHorizontal,

} from 'lucide-react';

export const SUBABAS_CONCILIACAO = {

  classificacao: [

    {
      id: 'lote',
      nome: 'Classificação em lote',
      icone: Layers,
    },

    {
      id: 'sugestoes',
      nome: 'Revisar sugestões',
      icone: ClipboardCheck,
    },

    {
      id: 'manual',
      nome: 'Classificação manual',
      icone: Tags,
    },

  ],

  conciliacao: [

    {
      id: 'motor',
      nome: 'Motor inteligente',
      icone: Cpu,
    },

    {
      id: 'manual',
      nome: 'Conciliação manual',
      icone: ArrowLeftRight,
    },

    {
      id: 'historico',
      nome: 'Histórico',
      icone: History,
    },

  ],

  configuracoes: [

    {
      id: 'regras',
      nome: 'Regras de classificação',
      icone: ShieldCheck,
    },

    {
      id: 'motor',
      nome: 'Configuração do motor',
      icone: SlidersHorizontal,
    },

  ],

};

export default function NavegacaoSecundaria({

  etapa,
  ativa,
  onAlterar,
  bloqueado = false,

}) {

  const opcoes = SUBABAS_CONCILIACAO[etapa];

  if (!opcoes) return null;

  function navegarTeclado(evento, indice) {

    if (bloqueado) return;

    let destino;

    switch (evento.key) {

      case 'ArrowRight':
        destino = (indice + 1) % opcoes.length;
        break;

      case 'ArrowLeft':
        destino =
          (indice - 1 + opcoes.length) %
          opcoes.length;
        break;

      case 'Home':
        destino = 0;
        break;

      case 'End':
        destino = opcoes.length - 1;
        break;

      default:
        return;

    }

    evento.preventDefault();

    const id = opcoes[destino].id;

    onAlterar(id);

    evento.currentTarget
      .closest('nav')
      ?.querySelector(`[data-subaba="${id}"]`)
      ?.focus();

  }

  return (

    <nav

      aria-label={`Ferramentas de ${etapa}`}

      className="flex items-center gap-1
        overflow-x-auto rounded-xl
        border bg-white p-1.5"

    >

      {opcoes.map((item, indice) => {

        const Icone = item.icone;
        const selecionada = ativa === item.id;

        return (

          <button

            key={item.id}

            type="button"

            data-subaba={item.id}

            aria-pressed={selecionada}

            disabled={bloqueado}

            onClick={() => onAlterar(item.id)}

            onKeyDown={e =>
              navegarTeclado(e, indice)
            }

            className={

              'flex shrink-0 items-center gap-2 ' +
              'whitespace-nowrap rounded-lg ' +
              'px-3 py-2.5 text-sm font-medium ' +
              'transition-colors ' +
              'focus-visible:outline-none ' +
              'focus-visible:ring-2 ' +
              'focus-visible:ring-blue-500 ' +
              'disabled:opacity-50 ' +

              (selecionada

                ? 'bg-blue-100 text-blue-950'

                : 'text-slate-600 hover:bg-slate-100')

            }

          >

            <Icone size={16}/>

            {item.nome}

          </button>

        );

      })}

    </nav>

  );

}
