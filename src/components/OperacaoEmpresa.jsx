import { Navigate } from 'react-router-dom';
import { useEmpresa } from '../contexts/empresaContext';
import { identificarEmpresa } from '../services/identificacaoEmpresa';

export default function OperacaoEmpresa({ children, impressao = false, etiquetas = false }) {
  const { status, empresa, empresas, trocarEmpresa } = useEmpresa();

  if (status === 'semSessao') return <Navigate to="/" replace />;
  if (status === 'legado') return children;
  if (status === 'ativo' && empresa) {
    return (
      <>
        {impressao && (
          <p className={`mx-auto mb-2 max-w-5xl px-4 pt-3 text-xs font-semibold text-gray-700 ${etiquetas ? 'print:hidden' : ''}`}>
            {identificarEmpresa(empresa)}
          </p>
        )}
        {children}
      </>
    );
  }

  if (status === 'carregando') return <p role="status" className="p-4">Carregando acesso…</p>;
  if (status === 'erro') {
    return (
      <div role="alert" className="p-4 text-sm text-red-800">
        Não foi possível consultar suas empresas.
        <button type="button" className="ml-2 font-bold underline" onClick={() => window.location.reload()}>
          Tentar novamente
        </button>
      </div>
    );
  }
  if (impressao) {
    return <p role="alert" className="p-4">Abra a impressão pelo módulo da empresa autorizada.</p>;
  }
  if (empresas.length === 0) {
    return <p className="p-4">Seu usuário não tem acesso a nenhuma empresa ativa. Solicite acesso ao administrador.</p>;
  }

  return (
    <section className="rounded-xl border bg-white p-5 shadow-sm">
      <h1 className="mb-3 text-xl font-bold text-primary">Selecione uma empresa</h1>
      <div className="flex flex-wrap gap-2">
        {empresas.map(item => (
          <button type="button" key={item.id} onClick={() => trocarEmpresa(item.id)}
            className="rounded-lg border border-primary px-4 py-2 text-sm font-semibold text-primary hover:bg-blue-50">
            {item.nome_fantasia}
          </button>
        ))}
      </div>
    </section>
  );
}
