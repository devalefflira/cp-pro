import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { useEmpresa } from '../../contexts/empresaContext';
import { supabase } from '../../services/supabase';
import { baixarModelo, lerPlanilha, tiposImportacao } from '../../services/planilhaContasPagar';

export default function ImportacaoTab({ importarCadastros, importarLancamentos }) {
  const { empresa } = useEmpresa();
  const [tipo, setTipo] = useState(importarCadastros ? 'fornecedores' : 'lancamentos');
  const [arquivo, setArquivo] = useState(null);
  const [planilha, setPlanilha] = useState(null);
  const [previa, setPrevia] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const [erro, setErro] = useState('');
  const [concluido, setConcluido] = useState(false);
  const inputRef = useRef(null);

  const opcoes = Object.entries(tiposImportacao)
    .filter(([chave]) => chave === 'lancamentos' ? importarLancamentos : importarCadastros);
  const quantidadeErros = (previa?.erros ?? 0) + (planilha?.erros.length ?? 0);
  const linhas = previa ? [...previa.linhas, ...planilha.erros].sort((a, b) => a.linha - b.linha) : [];

  function limparPrevia() {
    setPlanilha(null);
    setPrevia(null);
    setErro('');
    setConcluido(false);
  }

  async function solicitar(registros, confirmar) {
    if (!registros.length) return { linhas: [], erros: 0, duplicadas: 0, prontas: 0, gravadas: 0 };
    const { data, error } = await supabase.rpc('cppro_importar_contas_pagar', {
      p_tipo: tipo,
      p_linhas: registros,
      p_confirmar: confirmar,
    });
    if (error) {
      if (['PGRST202', '42883'].includes(error.code)) {
        throw new Error('A importação ainda precisa ser habilitada no banco de dados.');
      }
      throw new Error(error.message || 'Não foi possível processar o lote.');
    }
    return data;
  }

  async function analisar(event) {
    event.preventDefault();
    if (!arquivo || ocupado) return;
    limparPrevia();
    setOcupado('analisar');
    try {
      const conteudo = await lerPlanilha(arquivo, tipo);
      const resultado = await solicitar(conteudo.registros, false);
      setPlanilha(conteudo);
      setPrevia(resultado);
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setOcupado('');
    }
  }

  async function importar() {
    if (!planilha || ocupado || concluido || quantidadeErros || !previa?.prontas) return;
    setOcupado('importar');
    setErro('');
    try {
      const resultado = await solicitar(planilha.registros, true);
      setPrevia(resultado);
      setConcluido(resultado.erros === 0);
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setOcupado('');
    }
  }

  function modelo() {
    setErro('');
    try {
      baixarModelo(tipo);
    } catch {
      setErro('Não foi possível baixar o modelo. Tente novamente.');
    }
  }

  return (
    <section className="space-y-5 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
      <header className="space-y-1">
        <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Upload size={18} className="text-primary" /> Importação de Dados
        </h3>
        <p className="text-sm text-slate-600">Empresa de destino <strong>{empresa.nome_fantasia}</strong></p>
      </header>

      <form onSubmit={analisar} className="space-y-4">
        <fieldset disabled={Boolean(ocupado)} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_2fr_auto]">
          <label className="block text-sm font-semibold text-slate-700">
            Tipo de importação
            <select value={tipo} onChange={e => {
              setTipo(e.target.value);
              setArquivo(null);
              if (inputRef.current) inputRef.current.value = '';
              limparPrevia();
            }} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
              {opcoes.map(([chave, dados]) => <option key={chave} value={chave}>{dados.rotulo}</option>)}
            </select>
          </label>
          <label className="block min-w-0 text-sm font-semibold text-slate-700">
            Planilha
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" required
              onChange={e => { setArquivo(e.target.files?.[0] ?? null); limparPrevia(); }}
              className="mt-1 block w-full rounded-lg border border-slate-300 p-1.5 text-sm file:mr-2 file:rounded-md file:border-0 file:bg-blue-50 file:px-2 file:py-1 file:font-semibold file:text-primary" />
          </label>
          <button type="button" onClick={modelo}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold text-primary disabled:opacity-50">
            <Download size={16} /> Baixar modelo
          </button>
        </fieldset>
        <p className="text-xs text-slate-600">
          Use a primeira aba de um XLSX ou XLS, ou um CSV em UTF-8. Até 1.000 linhas e 5 MB por arquivo.
        </p>
        {tipo === 'lancamentos' && (
          <p className="rounded-lg bg-blue-50 p-3 text-sm text-slate-700">
            Importe os cadastros auxiliares primeiro. Use os nomes cadastrados ou o CPF/CNPJ para localizar o fornecedor.
            Para títulos com status <strong>Pago</strong>, preencha a data de pagamento e o valor pago.
            Mantenha os números de documentos como texto se tiverem zeros à esquerda.
          </p>
        )}
        <button type="submit" disabled={!arquivo || Boolean(ocupado)}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {ocupado === 'analisar' ? 'Validando…' : 'Validar e conferir prévia'}
        </button>
      </form>

      {erro && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{erro}</p>}

      {previa && (
        <div className="space-y-3 border-t pt-4">
          <h4 className="font-bold text-slate-900">Resultado do lote</h4>
          <p role="status" className="text-sm text-slate-700">
            {concluido ? `${previa.gravadas} importadas` : `${previa.prontas} prontas`} · {previa.duplicadas} duplicadas · {quantidadeErros} com erro
          </p>
          {quantidadeErros > 0 && (
            <p className="text-sm text-red-800">Corrija as linhas com erro na planilha e valide novamente.</p>
          )}
          <div className="max-h-96 overflow-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-slate-600">
                <tr><th className="p-2">Linha</th><th className="p-2">Registro</th><th className="p-2">Resultado</th></tr>
              </thead>
              <tbody className="divide-y">
                {linhas.map(linha => (
                  <tr key={linha.linha}>
                    <td className="p-2 align-top">{linha.linha}</td>
                    <td className="min-w-28 break-words p-2 align-top">{planilha.resumos[linha.linha] || '—'}</td>
                    <td className={`p-2 align-top ${linha.status === 'erro' ? 'text-red-800' : 'text-slate-700'}`}>
                      {linha.mensagem ?? (concluido ? 'Importada' : 'Pronta')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!concluido && (
            <button type="button" onClick={importar} disabled={Boolean(ocupado) || quantidadeErros > 0 || previa.prontas === 0}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {ocupado === 'importar' ? 'Importando…' : 'Confirmar importação'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
