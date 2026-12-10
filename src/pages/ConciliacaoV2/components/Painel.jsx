export default function Painel({
  titulo,
  descricao,
  children,
}) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white shadow-sm min-w-0">
      <header className="border-b border-gray-100 p-4 sm:p-5">
        <h3 className="font-bold text-lg text-primary">
          {titulo}
        </h3>

        {descricao && (
          <p className="mt-1 text-sm text-gray-500">
            {descricao}
          </p>
        )}
      </header>

      <div className="p-4 sm:p-5">
        {children}
      </div>
    </section>
  );
}
