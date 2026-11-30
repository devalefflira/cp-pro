import { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';
import { definirEmpresaOperacional } from '../services/empresaOperacional';
import { EmpresaContext } from './empresaContext';

export default function EmpresaProvider({ children }) {
  const [usuarioId, setUsuarioId] = useState(undefined);
  const [estado, setEstado] = useState(null);

  useEffect(() => {
    let usuarioDoDocumento;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_evento, sessao) => {
      const id = sessao?.user?.id ?? null;
      if (id !== usuarioDoDocumento) definirEmpresaOperacional(null);
      if (id && usuarioDoDocumento && usuarioDoDocumento !== id) {
        window.location.reload();
        return;
      }
      if (id) usuarioDoDocumento = id;
      else setEstado(null);
      setUsuarioId(id);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let ativo = true;
    definirEmpresaOperacional(null);
    if (!usuarioId) return undefined;

    async function carregar() {
      const versao = await supabase.rpc('cppro_multiempresa_ativa');
      if (!ativo) return;
      if (versao.error) {
        const anterior = ['PGRST202', '42883'].includes(versao.error.code);
        setEstado({ usuarioId, status: anterior ? 'legado' : 'erro' });
        return;
      }
      if (versao.data !== true) {
        setEstado({ usuarioId, status: 'erro' });
        return;
      }

      const { data, error } = await supabase.from('empresas')
        .select('id, nome_fantasia, razao_social, cnpj')
        .eq('ativa', true)
        .order('nome_fantasia')
        .order('id');

      if (!ativo) return;
      if (error) {
        setEstado({ usuarioId, status: 'erro' });
        return;
      }

      const impressao = window.location.pathname.startsWith('/print/');
      const chave = `cppro:empresa:${usuarioId}`;
      const selecionada = impressao
        ? new URLSearchParams(window.location.search).get('empresa')
        : window.sessionStorage.getItem(chave);
      const empresa = data.find(item => item.id === selecionada) ?? (!impressao && data.length === 1 ? data[0] : null);

      definirEmpresaOperacional(empresa?.id ?? null);
      setEstado({ usuarioId, status: 'ativo', empresas: data, empresa, impressao });
    }

    carregar();
    return () => {
      ativo = false;
    };
  }, [usuarioId]);

  const atual = !usuarioId
    ? { status: usuarioId === null ? 'semSessao' : 'carregando' }
    : estado?.usuarioId === usuarioId ? estado : { status: 'carregando' };

  function trocarEmpresa(id) {
    if (id === atual.empresa?.id || !atual.empresas?.some(empresa => empresa.id === id)) return;
    window.sessionStorage.setItem(`cppro:empresa:${usuarioId}`, id);
    // Operações em andamento continuam na empresa desta página até a navegação.
    window.location.reload();
  }

  return (
    <EmpresaContext.Provider value={{ ...atual, trocarEmpresa }}>
      {children}
    </EmpresaContext.Provider>
  );
}
