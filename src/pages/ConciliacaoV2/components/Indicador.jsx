export default function Indicador({
  titulo,
  valor,
  icon: Icon,
}) {
  return (
    <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-sm text-gray-500">
        {Icon && (
          <Icon
            size={18}
            className="shrink-0 text-secondary"
          />
        )}

        <span>{titulo}</span>
      </div>

      <p className="mt-3 text-2xl font-bold text-primary tabular-nums">
        {valor == null
          ? '—'
          : Number(valor).toLocaleString('pt-BR')}
      </p>
    </div>
  );
}
