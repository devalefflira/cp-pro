import {
  useEffect,
  useRef,
  useId,
} from 'react';

import { createPortal } from 'react-dom';

const LARGURAS = {
  pequeno: 'sm:max-w-[440px]',
  medio: 'sm:max-w-[760px]',
  grande: 'sm:max-w-[1100px]',
  completo: 'sm:max-w-[95vw]',
};

export default function ModalOperacional({

  titulo,
  tamanho = 'medio',
  children,
  rodape = null,
  onSolicitarFechamento,
  fecharComEscape = false,
  ocupado = false,

}) {

  const dialogRef = useRef(null);
  const tituloRef = useRef(null);
  const tituloId = useId();

  useEffect(() => {

    const dialog = dialogRef.current;

    if (!dialog) return;

    const focoAnterior = document.activeElement;

    const overflowAnterior =
      document.body.style.overflow;

    const scrollX = window.scrollX;
    const scrollY = window.scrollY;

    document.body.style.overflow = 'hidden';

    if (!dialog.open) {
      dialog.showModal();
    }

    tituloRef.current?.focus({
      preventScroll: true,
    });

    return () => {

      if (dialog.open) {
        dialog.close();
      }

      document.body.style.overflow =
        overflowAnterior;

      requestAnimationFrame(() => {

        const dialogosAbertos = Array.from(
          document.querySelectorAll('dialog[open]')
        );

        if (
          dialogosAbertos.length > 0 &&
          !dialogosAbertos.some(
            elemento =>
              elemento.contains(focoAnterior)
          )
        ) return;

        if (
          focoAnterior instanceof HTMLElement &&
          focoAnterior.isConnected &&
          focoAnterior.getClientRects().length > 0 &&
          !focoAnterior.matches(':disabled')
        ) {

          focoAnterior.focus({
            preventScroll: true,
          });

        }

        window.scrollTo({
          left: scrollX,
          top: scrollY,
          behavior: 'instant',
        });

      });

    };

  }, []);

  function solicitarFechamento(evento) {

    evento.preventDefault();

    if (
      ocupado ||
      !fecharComEscape ||
      typeof onSolicitarFechamento !== 'function'
    ) {
      return;
    }

    onSolicitarFechamento();

  }

  return createPortal(

    <dialog

      ref={dialogRef}

      aria-labelledby={tituloId}

      aria-modal="true"

      onCancel={solicitarFechamento}

      className={

        'fixed inset-0 m-auto ' +
        'h-[100dvh] max-h-[100dvh] ' +
        'w-full max-w-full ' +
        'overflow-hidden border-0 ' +
        'bg-white p-0 text-slate-800 ' +
        'shadow-2xl backdrop:bg-slate-950/65 ' +
        'sm:h-auto sm:max-h-[90dvh] ' +
        'sm:w-[calc(100%_-_2rem)] ' +
        'sm:rounded-2xl ' +

        (LARGURAS[tamanho] || LARGURAS.medio)

      }

    >

      <div className="flex h-[100dvh]
        max-h-[100dvh] min-h-0 flex-col
        sm:h-auto sm:max-h-[90dvh]">

        <h2

          id={tituloId}

          ref={tituloRef}

          tabIndex={-1}

          className="sr-only"

        >

          {titulo}

        </h2>

        <div className="min-h-0 flex-1
          overflow-y-auto overscroll-contain
          p-2 sm:p-3">

          {children}

        </div>

        {rodape && (

          <footer className="shrink-0
            border-t border-slate-200
            bg-white p-3 sm:p-4">

            {rodape}

          </footer>

        )}

      </div>

    </dialog>,

    document.body

  );

}
