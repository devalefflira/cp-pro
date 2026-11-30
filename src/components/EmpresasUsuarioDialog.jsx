import { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';

export default function EmpresasUsuarioDialog({ usuario, fechar }) {
  const [empresas, setEmpresas] = useState(null);
  const [selecionadas, setSelecionadas] = useState([]);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      const { data, error } = await supabase.rpc('cppro_admin_empresas', { p_usuario_id: usuario.id });
      if (!ativo) return;
      if (error) setErro(error.message);
      else {
        setEmpresas(data);
        setSelecionadas(data.filter(e => e.vinculada).map(e => e.id));
      }
    }
    carregar();
    return () => { ativo = false; };
  }, [usuario.id]);

  async function salvar(event) {
    event.preventDefault();
    setSalvando(true);
    setErro('');
    const { error } = await supabase.rpc('cppro_admin_salvar_empresas_usuario', {
      p_usuario_id: usuario.id,
      p_empresas: selecionadas,
    });
    if (error) {
      setErro(error.message);
      setSalvando(false);
    } else fechar(true);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <form role="dialog" aria-modal="true" aria-labelledby="empresas-usuario-titulo" onSubmit={salvar}
        className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border bg-white p-6 shadow-2xl">
        <h2 id="empresas-usuario-titulo" className="font-bold text-primary">
          Empresas de {usuario.nome || usuario.email}
        </h2>
        <p className="text-xs text-gray-600">Os vínculos serão usados quando o isolamento por empresa for implantado.</p>
        {erro && <p role="alert" className="text-sm text-red-800">{erro}</p>}
        {!empresas && !erro && <p role="status" className="text-sm">Carregando empresas…</p>}
        {empresas && (
          <fieldset className="space-y-2 text-sm" disabled={salvando}>
            <legend className="font-semibold">Empresas autorizadas</legend>
            <div className="flex flex-wrap gap-4">
              <button type="button" className="font-semibold text-primary"
                onClick={() => setSelecionadas(empresas.filter(e => e.ativa || selecionadas.includes(e.id)).map(e => e.id))}>
                Selecionar todas as ativas
              </button>
              <button type="button" className="font-semibold text-primary" onClick={() => setSelecionadas([])}>
                Limpar seleção
              </button>
            </div>
            {empresas.map(e => (
              <label key={e.id} className="flex items-center gap-2 rounded-lg border p-2">
                <input type="checkbox" checked={selecionadas.includes(e.id)} disabled={!e.ativa && !selecionadas.includes(e.id)}
                  onChange={event => {
                    const marcado = event.target.checked;
                    setSelecionadas(ids => marcado ? [...ids, e.id] : ids.filter(id => id !== e.id));
                  }} />
                {e.nome_fantasia}{!e.ativa && ' (inativa)'}
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex justify-end gap-2 border-t pt-4 text-sm">
          <button type="button" disabled={salvando} onClick={() => fechar(false)}
            className="rounded-lg border px-4 py-2 font-semibold">Fechar</button>
          <button type="submit" disabled={!empresas || salvando}
            className="rounded-lg bg-primary px-4 py-2 font-bold text-white disabled:opacity-50">
            {salvando ? 'Salvando…' : 'Salvar acesso'}
          </button>
        </div>
      </form>
    </div>
  );
}
