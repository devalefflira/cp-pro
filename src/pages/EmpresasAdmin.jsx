import { useEffect, useState } from 'react';
import { Building2, Pencil, Plus } from 'lucide-react';
import { supabase } from '../services/supabase';
import { formatarCnpj } from '../services/identificacaoEmpresa';

const novaEmpresa = {
  id: null,
  razao_social: '',
  nome_fantasia: '',
  cnpj: '',
  ativa: true,
  matriz_id: null,
  consolidar_com_matriz: false,
};

const campo = 'w-full rounded-lg border bg-white px-3 py-2 text-sm';

export default function EmpresasAdmin() {
  const [empresas, setEmpresas] = useState(null);
  const [form, setForm] = useState(null);
  const [filial, setFilial] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let ativo = true;
    async function carregar() {
      const { data, error } = await supabase.rpc('cppro_admin_empresas');
      if (!ativo) return;
      if (error) setErro(error.message);
      else setEmpresas(data);
    }
    carregar();
    return () => { ativo = false; };
  }, []);

  function abrir(empresa) {
    setErro('');
    setAviso('');
    setForm(empresa);
    setFilial(Boolean(empresa.matriz_id));
  }

  function alterar(campoAlterado, valor) {
    setForm(atual => ({ ...atual, [campoAlterado]: valor }));
  }

  async function salvar(event) {
    event.preventDefault();
    setSalvando(true);
    setErro('');
    setAviso('');
    const { error } = await supabase.rpc('cppro_admin_salvar_empresa', {
      p_id: form.id,
      p_razao_social: form.razao_social,
      p_nome_fantasia: form.nome_fantasia,
      p_cnpj: form.cnpj,
      p_ativa: form.ativa,
      p_matriz_id: filial ? form.matriz_id : null,
      p_consolidar_com_matriz: filial && form.consolidar_com_matriz,
    });

    if (error) {
      const mensagens = {
        23503: 'Selecione uma matriz com a mesma raiz de CNPJ. Confira também se a empresa já possui filiais.',
        23505: 'Já existe uma empresa cadastrada com esse CNPJ.',
      };
      setErro(mensagens[error.code] || error.message);
    } else {
      setForm(null);
      const resultado = await supabase.rpc('cppro_admin_empresas');
      if (resultado.error) setErro('Empresa salva. Recarregue a página para atualizar a lista.');
      else {
        setEmpresas(resultado.data);
        setAviso('Empresa salva.');
      }
    }
    setSalvando(false);
  }

  const matrizes = empresas?.filter(e => !e.matriz_id && e.id !== form?.id);

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-primary">
          <Building2 size={24} /> Cadastro de Empresas
        </h1>
        {empresas && !form && (
          <button type="button" disabled={salvando} onClick={() => abrir(novaEmpresa)}
            className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white">
            <Plus size={16} /> Nova empresa
          </button>
        )}
      </header>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      {aviso && <p role="status" className="text-sm text-emerald-800">{aviso}</p>}
      {!empresas && !erro && <p role="status">Carregando empresas…</p>}

      {form && (
        <form onSubmit={salvar} className="space-y-4 rounded-xl border bg-white p-4 shadow-sm">
          <h2 className="font-bold text-primary">{form.id ? 'Editar empresa' : 'Nova empresa'}</h2>
          <fieldset disabled={salvando} className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-semibold">
              Razão social
              <input required className={campo} value={form.razao_social}
                onChange={e => alterar('razao_social', e.target.value)} />
            </label>
            <label className="space-y-1 text-sm font-semibold">
              Nome fantasia
              <input required className={campo} value={form.nome_fantasia}
                onChange={e => alterar('nome_fantasia', e.target.value)} />
            </label>
            <label className="space-y-1 text-sm font-semibold">
              CNPJ
              <input required className={campo} value={form.cnpj}
                onChange={e => alterar('cnpj', e.target.value)} />
            </label>
            <div className="flex flex-wrap items-center gap-4 text-sm font-semibold">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.ativa} onChange={e => alterar('ativa', e.target.checked)} />
                Empresa ativa
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={filial} onChange={e => setFilial(e.target.checked)} />
                Filial
              </label>
            </div>
            {filial && (
              <>
                <label className="space-y-1 text-sm font-semibold">
                  Matriz
                  <select required className={campo} value={form.matriz_id ?? ''}
                    onChange={e => alterar('matriz_id', e.target.value || null)}>
                    <option value="">Selecione a matriz</option>
                    {matrizes.map(e => <option key={e.id} value={e.id}>{e.nome_fantasia}</option>)}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" checked={form.consolidar_com_matriz}
                    onChange={e => alterar('consolidar_com_matriz', e.target.checked)} />
                  Consolidar nos relatórios da matriz
                </label>
                <p className="text-xs text-gray-600 sm:col-span-2">A configuração será usada quando os relatórios consolidados estiverem disponíveis.</p>
              </>
            )}
          </fieldset>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={salvando} onClick={() => { setForm(null); setErro(''); }}
              className="rounded-lg border px-4 py-2 text-sm font-semibold">Cancelar</button>
            <button type="submit" disabled={salvando}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {salvando ? 'Salvando…' : 'Salvar empresa'}
            </button>
          </div>
        </form>
      )}

      {empresas && (
        <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-gray-50 text-gray-600">
              <tr>
                <th className="p-3">Empresa</th><th className="p-3">CNPJ</th>
                <th className="p-3">Matriz</th><th className="p-3">Status</th><th className="p-3">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {empresas.map(e => (
                <tr key={e.id}>
                  <td className="p-3"><strong>{e.nome_fantasia}</strong><div className="text-xs text-gray-600">{e.razao_social}</div></td>
                  <td className="whitespace-nowrap p-3">{formatarCnpj(e.cnpj)}</td>
                  <td className="p-3">{empresas.find(m => m.id === e.matriz_id)?.nome_fantasia ?? '—'}</td>
                  <td className="p-3">{e.ativa ? 'Ativa' : 'Inativa'}</td>
                  <td className="p-3">
                    <button type="button" disabled={salvando || Boolean(form)} onClick={() => abrir(e)}
                      className="inline-flex items-center gap-1 font-semibold text-primary disabled:opacity-40">
                      <Pencil size={14} /> Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
