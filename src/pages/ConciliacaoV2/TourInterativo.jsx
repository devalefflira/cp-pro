import {
  useEffect,
  useRef,
  useState,
} from 'react';

import { createPortal } from 'react-dom';

import {
  WandSparkles,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';


function medirAlvo(id) {

  const elemento = document.getElementById(id);

  if (
    !elemento ||
    elemento.getClientRects().length === 0
  ) {
    return null;
  }

  const r = elemento.getBoundingClientRect();

  const larguraTela = window.innerWidth;
  const alturaTela = window.innerHeight;

  const esquerda = Math.max(4, r.left - 5);
  const direita = Math.min(
    larguraTela - 4,
    r.right + 5
  );

  const topo = Math.max(4, r.top - 5);

  // Destacar a regiao inicial da ferramenta,
  // sem tentar iluminar tabelas inteiras.

  const alturaDestaque = Math.min(
    r.height + 10,
    160,
    alturaTela * 0.35
  );

  const inferior = Math.min(
    alturaTela - 4,
    r.top + alturaDestaque
  );

  if (
    direita <= esquerda ||
    inferior <= topo
  ) {
    return null;
  }

  return {
    left: esquerda,
    top: topo,
    width: direita - esquerda,
    height: inferior - topo,
    inferior,
    alturaTela,
  };

}


export default function TourInterativo({

  tarefa,
  onFechar,

}) {

  const dialogRef = useRef(null);
  const botaoRef = useRef(null);

  const [posicao, setPosicao] =
    useState(null);

  const [medido, setMedido] =
    useState(false);

  useEffect(() => {

    if (!tarefa?.alvo) return;

    let vigente = true;
    let frame = 0;

    const dialog = dialogRef.current;

    const focoAnterior =
      document.activeElement;

    const elemento =
      document.getElementById(tarefa.alvo);

    function atualizar() {

      if (!vigente) return;

      setPosicao(
        medirAlvo(tarefa.alvo)
      );

      setMedido(true);

    }

    function agendar() {

      cancelAnimationFrame(frame);

      frame = requestAnimationFrame(
        atualizar
      );

    }

    // A rolagem deve acontecer antes da abertura
    // do dialogo modal.

    if (
      elemento &&
      elemento.getClientRects().length > 0
    ) {

      elemento.scrollIntoView({
        behavior: 'instant',
        block: 'start',
      });

    }

    atualizar();

    if (dialog && !dialog.open) {

      dialog.showModal();

      botaoRef.current?.focus({
        preventScroll: true,
      });

    }

    window.addEventListener(
      'resize',
      agendar
    );

    window.addEventListener(
      'scroll',
      agendar,
      true
    );

    const viewport = window.visualViewport;

    viewport?.addEventListener(
      'resize',
      agendar
    );

    viewport?.addEventListener(
      'scroll',
      agendar
    );

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(agendar)
        : null;

    if (elemento) {
      observer?.observe(elemento);
    }

    agendar();

    return () => {

      vigente = false;

      cancelAnimationFrame(frame);

      observer?.disconnect();

      window.removeEventListener(
        'resize',
        agendar
      );

      window.removeEventListener(
        'scroll',
        agendar,
        true
      );

      viewport?.removeEventListener(
        'resize',
        agendar
      );

      viewport?.removeEventListener(
        'scroll',
        agendar
      );

      if (dialog?.open) {
        dialog.close();
      }

      if (
        focoAnterior instanceof HTMLElement &&
        focoAnterior.isConnected &&
        focoAnterior.getClientRects().length > 0
      ) {

        focoAnterior.focus({
          preventScroll: true,
        });

      }

    };

  }, [tarefa?.alvo, tarefa?.id]);

  if (!tarefa) return null;

  const painelNoTopo =

    posicao &&
    posicao.inferior >
      posicao.alturaTela * 0.62;

  return createPortal(

    <dialog

      ref={dialogRef}

      aria-labelledby="cb-tour-titulo"

      aria-describedby="cb-tour-descricao"

      onCancel={e => {

        e.preventDefault();

        onFechar();

      }}

      className="fixed inset-0 m-0
        h-[100dvh] max-h-none w-screen
        max-w-none overflow-hidden
        border-0 bg-transparent p-0
        backdrop:bg-transparent"

    >

      {posicao ? (

        <div

          aria-hidden="true"

          className="pointer-events-none
            fixed rounded-xl border-2
            border-blue-400"

          style={{

            left: posicao.left,
            top: posicao.top,
            width: posicao.width,
            height: posicao.height,

            boxShadow:
              '0 0 0 9999px rgba(15,23,42,0.76)',

          }}

        />

      ) : (

        <div

          aria-hidden="true"

          className="fixed inset-0
            bg-slate-950/75"

        />

      )}

      <section

        className={

          'fixed left-3 right-3 z-10 ' +
          'mx-auto max-h-[55dvh] max-w-lg ' +
          'overflow-y-auto rounded-2xl ' +
          'border border-blue-100 bg-white ' +
          'p-4 shadow-2xl sm:p-5 ' +

          (painelNoTopo

            ? 'top-3'

            : 'bottom-3 sm:bottom-6')

        }

      >

        <header className="mb-4 flex
          items-center justify-between gap-3">

          <div className="flex items-center gap-2">

            <div className="rounded-lg
              bg-[#00365e] p-2 text-white">

              <WandSparkles size={20}/>

            </div>

            <div>

              <p className="text-xs
                font-semibold text-blue-900">

                Assistente CP PRO

              </p>

              <p className="text-[10px]
                text-slate-500">

                Tutorial interativo

              </p>

            </div>

          </div>

          <button

            type="button"

            aria-label="Fechar tutorial"

            onClick={onFechar}

            className="rounded-lg border
              p-2 text-slate-500
              hover:bg-slate-100"

          >

            <X size={18}/>

          </button>

        </header>

        <h3

          id="cb-tour-titulo"

          className="text-base font-bold
            text-blue-950"

        >

          {tarefa.titulo}

        </h3>

        <p

          id="cb-tour-descricao"

          className="mt-2 text-sm
            leading-relaxed text-slate-600"

        >

          {tarefa.descricao}

        </p>

        {medido && !posicao && (

          <p className="mt-3 flex items-center
            gap-2 rounded-lg bg-amber-50
            p-3 text-xs text-amber-800">

            <AlertCircle
              size={17}
              className="shrink-0"
            />

            O destaque visual não está disponível
            nesta posição. Siga as instruções abaixo.

          </p>

        )}

        <ol className="mt-4 space-y-2">

          {tarefa.instrucoes?.map(
            (instrucao, indice) => (

              <li

                key={indice}

                className="flex items-start
                  gap-2 text-xs text-slate-700
                  sm:text-sm"

              >

                <span className="flex h-6 w-6
                  shrink-0 items-center
                  justify-center rounded-full
                  bg-blue-50 font-semibold
                  text-blue-900">

                  {indice + 1}

                </span>

                <span className="pt-0.5">

                  {instrucao}

                </span>

              </li>

            )
          )}

        </ol>

        <button

          ref={botaoRef}

          type="button"

          onClick={onFechar}

          className="mt-4 flex w-full
            items-center justify-center
            gap-2 rounded-lg bg-[#00365e]
            px-4 py-3 text-sm font-medium
            text-white hover:bg-blue-950
            focus-visible:ring-2
            focus-visible:ring-blue-500"

        >

          <CheckCircle2 size={18}/>

          Entendi, começar a trabalhar

        </button>

        <p className="mt-2 text-center
          text-[11px] text-slate-500">

          Pressione Esc para fechar.
          Nenhuma operação financeira será executada.

        </p>

      </section>

    </dialog>,

    document.body

  );

}
