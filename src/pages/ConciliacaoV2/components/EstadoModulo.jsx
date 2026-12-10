import {
  AlertCircle,
  Inbox,
  LoaderCircle,
  Clock3,
  RefreshCw,
} from 'lucide-react';

export default function EstadoModulo({
  tipo = 'vazio',
  titulo,
  descricao,
  onRetry,
}) {
  const Icon =
    tipo === 'carregando'
      ? LoaderCircle
      : tipo === 'erro'
        ? AlertCircle
        : tipo === 'pendente'
          ? Clock3
          : Inbox;

  return (
    <div
      role={tipo === 'erro' ? 'alert' : 'status'}
      className="flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white px-5 py-12 text-center"
    >
      <Icon
        size={36}
        className={`mb-4 ${
          tipo === 'carregando'
            ? 'animate-spin text-secondary'
            : tipo === 'erro'
              ? 'text-red-500'
              : 'text-gray-400'
        }`}
      />

      <h3 className="text-lg font-bold text-primary">
        {titulo}
      </h3>

      {descricao && (
        <p className="mt-2 max-w-lg text-sm text-gray-500">
          {descricao}
        </p>
      )}

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-secondary"
        >
          <RefreshCw size={16} />
          Tentar novamente
        </button>
      )}
    </div>
  );
}
