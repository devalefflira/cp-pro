import { useEffect, useRef, useState } from 'react';

import {
  X,
  Save,
  LoaderCircle,
  AlertCircle,
} from 'lucide-react';

export const classeCampo =
  'mt-1 block w-full rounded-lg border border-gray-300 ' +
  'bg-white px-3 py-2.5 text-sm text-gray-800 outline-none ' +
  'focus:border-secondary focus:ring-2 focus:ring-blue-100 ' +
  'disabled:bg-gray-100 disabled:opacity-70';

export function Campo({
  titulo,
  obrigatorio = false,
  children,
}) {
  return (
    <label className="block min-w-0">
      <span className="text-sm font-semibold text-gray-700">
        {titulo}

        {obrigatorio && (
          <span className="ml-1 text-red-500">*</span>
        )}
      </span>

      {children}
    </label>
  );
}

export default function FormularioBancario({
  titulo,
  descricao,
  children,
  onClose,
  onSubmit,
  submitLabel = 'Salvar cadastro',
}) {
  const dialogRef = useRef(null);
  const enviando = useRef(false);

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;

    if (dialog && !dialog.open) {
      dialog.showModal();
    }

    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  async function salvar(evento) {
    evento.preventDefault();

    if (enviando.current) return;

    enviando.current = true;
    setSalvando(true);
    setErro('');

    try {
      await onSubmit();
    } catch (error) {
      setErro(
        error.message ||
        'Não foi possível concluir a operação.'
      );
    } finally {
      enviando.current = false;
      setSalvando(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="titulo-formulario-bancario"
      onCancel={evento => {
        evento.preventDefault();
        if (!salvando) onClose();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-xl bg-white p-0 shadow-2xl backdrop:bg-black/50"
    >
      <header className="flex items-start justify-between gap-4 border-b p-5">
        <div>
          <h3
            id="titulo-formulario-bancario"
            className="text-xl font-bold text-primary"
          >
            {titulo}
          </h3>

          <p className="mt-1 text-sm text-gray-500">
            {descricao}
          </p>
        </div>

        <button
          type="button"
          aria-label="Fechar formulário"
          disabled={salvando}
          onClick={onClose}
          className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
        >
          <X size={20} />
        </button>
      </header>

      <form onSubmit={salvar}>
        <div className="space-y-4 p-5">
          {erro && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle
                size={18}
                className="shrink-0"
              />

              {erro}
            </div>
          )}

          <fieldset
            disabled={salvando}
            className="min-w-0 space-y-4"
          >
            {children}
          </fieldset>
        </div>

        <footer className="flex flex-wrap justify-end gap-2 border-t bg-gray-50 p-4">
          <button
            type="button"
            disabled={salvando}
            onClick={onClose}
            className="rounded-lg border bg-white px-4 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-100"
          >
            Cancelar
          </button>

          <button
            type="submit"
            disabled={salvando}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-secondary disabled:opacity-50"
          >
            {salvando
              ? <LoaderCircle size={17} className="animate-spin" />
              : <Save size={17} />}

            {salvando ? 'Processando...' : submitLabel}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
