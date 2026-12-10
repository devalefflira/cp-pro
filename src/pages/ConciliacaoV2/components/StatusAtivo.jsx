export default function StatusAtivo({ ativo }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
        ativo
          ? 'bg-green-100 text-green-700'
          : 'bg-gray-100 text-gray-600'
      }`}
    >
      {ativo ? 'Ativo' : 'Inativo'}
    </span>
  );
}
