import { useCallback, useEffect, useLayoutEffect, useRef, useState }
  from 'react';

import { createPortal } from 'react-dom';

import {
  AlertTriangle,
  ShieldCheck,
  X,
} from 'lucide-react';



// Snapshot do contexto operacional efetivamente
// comprometido pelo React.

export function useContextoConfirmacao(assinatura) {

  const contexto = useRef(null);

  useLayoutEffect(() => {

    const atual = {
      assinatura,
    };

    contexto.current = atual;

    return () => {

      if (contexto.current === atual) {
        contexto.current = null;
      }

    };

  }, [assinatura]);

  return contexto;

}


export function useConfirmacaoOperacional() {

  const pendente = useRef(null);

  const montado = useRef(false);

  const [confirmacao, setConfirmacao] =
    useState(null);

  useLayoutEffect(() => {

    montado.current = true;

    return () => {

      montado.current = false;

      const atual = pendente.current;

      pendente.current = null;

      atual?.resolve(false);

    };

  }, []);

  const resolver = useCallback(valor => {

    const atual = pendente.current;

    if (!atual) return;

    pendente.current = null;

    if (montado.current) {
      setConfirmacao(null);
    }

    atual.resolve(
      valor === true &&
      montado.current
    );

  }, []);

  const solicitar = useCallback(mensagem => {

    if (
      !montado.current ||
      pendente.current
    ) {

      return Promise.resolve(false);

    }

    return new Promise(resolve => {

      pendente.current = {
        resolve,
      };

      setConfirmacao({
        mensagem: String(mensagem),
      });

    });

  }, []);

  return {

    confirmacao,

    solicitar,

    resolver,

  };

}


export default function ConfirmacaoOperacional({

  confirmacao,
  onResolver,

}) {

  const dialogRef = useRef(null);
  const cancelarRef = useRef(null);

  useEffect(() => {

    if (!confirmacao) return;

    const dialog = dialogRef.current;

    if (!dialog) return;

    const focoAnterior = document.activeElement;

    if (!dialog.open) {
      dialog.showModal();
    }

    cancelarRef.current?.focus({
      preventScroll: true,
    });

    return () => {

      if (dialog.open) {
        dialog.close();
      }

      if (
        focoAnterior instanceof HTMLElement &&
        focoAnterior.isConnected &&
        !focoAnterior.matches(':disabled')
      ) {

        focoAnterior.focus({
          preventScroll: true,
        });

      }

    };

  }, [confirmacao]);

  if (!confirmacao) return null;

  return createPortal(

    <dialog

      ref={dialogRef}

      aria-label="Confirmação de operação financeira"

      aria-modal="true"

      onCancel={evento => {

        evento.preventDefault();

        onResolver(false);

      }}

      className="fixed inset-0 m-auto
        max-h-[90dvh] w-[calc(100%_-_1.5rem)]
        max-w-[500px] overflow-y-auto
        rounded-2xl border-0 bg-white p-0
        text-slate-800 shadow-2xl
        backdrop:bg-slate-950/70"

    >

      <div className="space-y-4 p-5">

        <header className="flex items-start
          justify-between gap-3">

          <div className="flex items-center gap-3">

            <div className="rounded-xl
              bg-amber-100 p-3 text-amber-800">

              <AlertTriangle size={24}/>

            </div>

            <div>

              <h3 className="font-bold text-blue-950">

                Confirmar operação

              </h3>

              <p className="mt-1 text-xs
                text-slate-500">

                Conciliação Bancária

              </p>

            </div>

          </div>

          <button

            type="button"

            aria-label="Cancelar confirmação"

            onClick={() => onResolver(false)}

            className="rounded-lg p-2
              text-slate-500 hover:bg-slate-100"

          >

            <X size={19}/>

          </button>

        </header>

        <div className="whitespace-pre-wrap
          break-words rounded-xl border
          border-amber-200 bg-amber-50 p-4
          text-sm leading-relaxed text-slate-700">

          {confirmacao.mensagem}

        </div>

        <div className="flex items-center
          gap-2 text-xs text-slate-500">

          <ShieldCheck
            size={17}
            className="shrink-0"
          />

          A operação está sujeita às validações
          financeiras e às permissões do sistema.

        </div>

        <footer className="flex flex-wrap
          justify-end gap-2 border-t pt-4">

          <button

            ref={cancelarRef}

            type="button"

            onClick={() => onResolver(false)}

            className="rounded-lg border px-4
              py-2.5 text-sm font-medium
              text-slate-700 hover:bg-slate-50"

          >

            Cancelar

          </button>

          <button

            type="button"

            onClick={() => onResolver(true)}

            className="rounded-lg bg-[#00365e]
              px-4 py-2.5 text-sm font-medium
              text-white hover:bg-blue-950"

          >

            Confirmar operação

          </button>

        </footer>

      </div>

    </dialog>,

    document.body

  );

}
