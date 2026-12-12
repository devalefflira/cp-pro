import ModalOperacional from './ModalOperacional';
import { useEffect, useRef, useState } from 'react';

import {
  CheckCheck,
  ClipboardCheck,
  RefreshCw,
  Loader2,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const PAGINA = 25;
const LOTE = 50;
const LIMITE_CONSULTA = 250;

const CAMPOS = `
  id,
  data_transacao,
  descricao_original,
  natureza,
  valor,
  categoria_id,
  subcategoria_id,
  regra_classificacao_id,
  regra_classificacao_versao,
  atualizado_em
`;

const campo = `
  w-full rounded-lg border border-slate-300
  bg-white px-3 py-2 text-sm
  disabled:opacity-50
`;

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-3 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

const moeda = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const dataBR = valor =>
  String(valor).slice(0, 10).split('-').reverse().join('/');

function centavos(valor) {
  const partes = String(valor ?? '').match(
    /^(-?)(\d+)(?:\.(\d{1,2}))?$/
  );

  if (!partes) {
    throw new Error('Valor monetário inválido.');
  }

  const total = (
    Number(partes[2]) * 100 +
    Number((partes[3] || '').padEnd(2, '0'))
  ) * (partes[1] === '-' ? -1 : 1);

  if (!Number.isSafeInteger(total)) {
    throw new Error('Valor fora do limite de precisão.');
  }

  return total;
}

function resumir(registros) {
  let creditos = 0;
  let debitos = 0;

  for (const item of registros) {
    const valor = centavos(item.valor);

    if (valor > 0) creditos += valor;
    if (valor < 0) debitos += -valor;
  }

  if (
    !Number.isSafeInteger(creditos) ||
    !Number.isSafeInteger(debitos)
  ) {
    throw new Error('Total fora do limite de precisão.');
  }

  return {
    quantidade: registros.length,
    creditos,
    debitos,
  };
}

export default function AprovacaoSugestoes({
  sessao,
  dados,
  bloqueado,
  onOcupado,
  onAlterar,
}) {
  const [aberto, setAberto] = useState(false);
  const [registros, setRegistros] = useState([]);
  const [regras, setRegras] = useState([]);
  const [selecionados, setSelecionados] = useState({});

  const [busca, setBusca] = useState('');
  const [natureza, setNatureza] = useState('');
  const [regraId, setRegraId] = useState('');

  const [pagina, setPagina] = useState(0);
  const [consultado, setConsultado] = useState(false);

  const [ocupado, setOcupado] = useState(false);
  const [confirmacao, setConfirmacao] = useState(null);
  const [justificativa, setJustificativa] = useState('');

  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState('');

  const trava = useRef(false);
  const montado = useRef(true);

  const podeEditar =
    dados?.permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';

  useEffect(() => {
    montado.current = true;

    return () => {
      montado.current = false;
    };
  }, []);

  function limparConsulta() {
    setRegistros([]);
    setSelecionados({});
    setConsultado(false);
    setPagina(0);
    setConfirmacao(null);
    setErro('');
  }

  function alterarFiltro(setter, valor) {
    if (trava.current) return;

    setter(valor);
    limparConsulta();
    setResultado(null);
  }

  function consultaBase() {
    let query = supabase
      .from('cb_extrato_transacoes')
      .select(CAMPOS)
      .eq('empresa_id', sessao.empresa_id)
      .eq('instituicao_id', sessao.instituicao_id)
      .eq('conta_bancaria_id', sessao.conta_bancaria_id)
      .eq('ativo', true)
      .eq('status_identificacao', 'confirmada')
      .eq('status_classificacao', 'sugerida')
      .gte('data_transacao', sessao.periodo_inicio)
      .lte('data_transacao', sessao.periodo_fim)
      .not('subcategoria_id', 'is', null)
      .not('regra_classificacao_id', 'is', null)
      .not('regra_classificacao_versao', 'is', null);

    if (busca.trim()) {
      query = query.ilike(
        'descricao_original',
        `%${busca.trim()}%`
      );
    }

    if (natureza) {
      query = query.eq('natureza', natureza);
    }

    if (regraId) {
      query = query.eq(
        'regra_classificacao_id',
        regraId
      );
    }

    return query;
  }

  async function consultar() {
    if (trava.current || bloqueado) return;

    trava.current = true;
    setOcupado(true);
    onOcupado?.(true);
    limparConsulta();
    setResultado(null);

    try {
      const acumulado = [];
      let cursor = null;

      while (montado.current) {
        let query = consultaBase();

        if (cursor) {
          query = query.gt('id', cursor);
        }

        const { data, error } = await query
          .order('id')
          .limit(LIMITE_CONSULTA);

        if (error) throw error;

        const itens = data ?? [];

        acumulado.push(...itens);

        if (itens.length < LIMITE_CONSULTA) {
          break;
        }

        const proximo = itens[itens.length - 1]?.id;

        if (!proximo || (cursor && proximo <= cursor)) {
          throw new Error('Cursor de consulta inválido.');
        }

        cursor = proximo;
      }

      if (!montado.current) return;

      // Carrega regras da instituicao para os filtros.
      const regrasEncontradas = [];
      let cursorRegra = null;

      while (montado.current) {
        let query = supabase
          .from('cb_regras_classificacao')
          .select(`
            id, nome, padrao, tipo_correspondencia,
            status_regra, versao, subcategoria_id
          `)
          .eq('empresa_id', sessao.empresa_id)
          .eq('instituicao_id', sessao.instituicao_id);

        if (cursorRegra) {
          query = query.gt('id', cursorRegra);
        }

        const { data, error } = await query
          .order('id')
          .limit(LIMITE_CONSULTA);

        if (error) throw error;

        const itens = data ?? [];

        regrasEncontradas.push(...itens);

        if (itens.length < LIMITE_CONSULTA) {
          break;
        }

        const proximo = itens[itens.length - 1]?.id;

        if (
          !proximo ||
          (cursorRegra && proximo <= cursorRegra)
        ) {
          throw new Error('Cursor de regras inválido.');
        }

        cursorRegra = proximo;
      }

      if (!montado.current) return;

      acumulado.sort((a, b) =>
        a.data_transacao.localeCompare(b.data_transacao) ||
        a.id.localeCompare(b.id)
      );

      setRegistros(acumulado);
      setRegras(regrasEncontradas);
      setConsultado(true);

    } catch (e) {
      if (montado.current) {
        setErro(e.message || 'Erro ao consultar sugestões.');
      }
    } finally {
      trava.current = false;

      if (montado.current) {
        setOcupado(false);
        onOcupado?.(false);
      }
    }
  }

  function alternar(item) {
    if (ocupado || confirmacao || bloqueado) return;

    setSelecionados(anterior => {
      const proximo = { ...anterior };

      if (proximo[item.id]) {
        delete proximo[item.id];
      } else {
        proximo[item.id] = item;
      }

      return proximo;
    });
  }

  const itensPagina = registros.slice(
    pagina * PAGINA,
    pagina * PAGINA + PAGINA
  );

  const todosPagina =
    itensPagina.length > 0 &&
    itensPagina.every(item => selecionados[item.id]);

  function alternarPagina() {
    if (ocupado || confirmacao || bloqueado) return;

    setSelecionados(anterior => {
      const proximo = { ...anterior };

      for (const item of itensPagina) {
        if (todosPagina) {
          delete proximo[item.id];
        } else {
          proximo[item.id] = item;
        }
      }

      return proximo;
    });
  }

  function preparar(todos = false) {
    if (!podeEditar || ocupado || bloqueado) return;

    const itens = todos
      ? [...registros]
      : Object.values(selecionados);

    if (!itens.length) return;

    try {
      setConfirmacao({
        itens,
        resumo: resumir(itens),
      });

      setJustificativa('');
      setErro('');
      setResultado(null);

    } catch (e) {
      setErro(e.message);
    }
  }

  async function aprovar(evento) {
    evento.preventDefault();

    if (
      !podeEditar ||
      !confirmacao ||
      trava.current ||
      bloqueado ||
      !justificativa.trim()
    ) {
      return;
    }

    if (sessao.versao == null) {
      setErro('Versão da sessão indisponível. Atualize.');
      return;
    }

    trava.current = true;
    setOcupado(true);
    onOcupado?.(true);
    setErro('');

    const itens = [...confirmacao.itens];

    let aprovados = 0;
    let lotes = 0;
    let erroExecucao = null;

    setResultado({
      total: itens.length,
      aprovados: 0,
      lotes: 0,
      estado: 'executando',
    });

    try {
      for (let i = 0; i < itens.length; i += LOTE) {

        if (!montado.current) break;

        const bloco = itens.slice(i, i + LOTE);

        const payload = bloco.map(item => ({
          extrato_id: item.id,
          subcategoria_id: item.subcategoria_id,
          regra_id: item.regra_classificacao_id,
          regra_versao: item.regra_classificacao_versao,
          atualizado_em: item.atualizado_em,
        }));

        const { data, error } = await supabase.rpc(
          'cppro_cb_aprovar_classificacoes_lote',
          {
            p_sessao_id: sessao.id,
            p_versao_sessao: sessao.versao,
            p_registros: payload,
            p_justificativa: justificativa.trim(),
          }
        );

        if (error) throw error;

        if (
          data?.status !== 'sucesso' ||
          data?.empresa_id !== sessao.empresa_id ||
          data?.sessao_id !== sessao.id ||
          data?.quantidade_aprovada !== bloco.length ||
          data?.quantidade_rejeitada !== 0 ||
          data?.conciliacao_confirmada !== false
        ) {
          throw new Error(
            'Resposta inesperada. Consulte os dados antes de repetir.'
          );
        }

        const ids = new Set(
          (data.resultados ?? [])
            .filter(r => r.status_atual === 'classificada')
            .map(r => r.extrato_id)
        );

        if (
          ids.size !== bloco.length ||
          bloco.some(item => !ids.has(item.id))
        ) {
          throw new Error(
            'Comprovante de aprovação inconsistente.'
          );
        }

        aprovados += bloco.length;
        lotes += 1;

        if (montado.current) {
          setResultado({
            total: itens.length,
            aprovados,
            lotes,
            estado: 'executando',
          });
        }
      }

    } catch (e) {
      erroExecucao = e;
    } finally {
      trava.current = false;

      if (montado.current) {
        setConfirmacao(null);
        setJustificativa('');
        setSelecionados({});
        setRegistros([]);
        setConsultado(false);
        setPagina(0);

        setResultado({
          total: itens.length,
          aprovados,
          lotes,
          estado: erroExecucao
            ? 'erro'
            : aprovados === itens.length
              ? 'concluido'
              : 'interrompido',
        });

        if (erroExecucao) {
          setErro(
            (erroExecucao.message || 'Erro na aprovação.') +
            ' Consulte novamente as sugestões antes de repetir. ' +
            'Lotes anteriores confirmados permanecem gravados.'
          );
        }

        setOcupado(false);
        onOcupado?.(false);
        onAlterar?.();
      }
    }
  }

  function nomeSubcategoria(id) {
    const sub = (dados.subcategorias ?? [])
      .find(item => item.id === id);

    return sub
      ? `${sub.codigo} — ${sub.nome}`
      : 'Subcategoria não localizada';
  }

  function nomeRegra(id) {
    return regras.find(r => r.id === id)?.padrao ||
      'Regra não localizada';
  }

  const quantidadeSelecionada =
    Object.keys(selecionados).length;

  return (
    <section className="space-y-4 rounded-xl
      border border-blue-200 bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">
            <ClipboardCheck size={20}/>
            Aprovação de classificações sugeridas
          </h3>

          <p className="mt-1 text-xs text-slate-500">
            Confirme sugestões individualmente ou em massa.
          </p>

        </div>

        <button
          type="button"
          disabled={ocupado || bloqueado}
          className={botao}
          onClick={() => setAberto(v => !v)}
        >
          {aberto ? 'Recolher' : 'Revisar sugestões'}
        </button>

      </div>

      {aberto && (
        <>

          <p className="rounded-lg bg-blue-50
            p-3 text-xs text-blue-900">
            Escopo: conta bancária e período da sessão.
            Esta operação não concilia títulos pagos.
          </p>

          {!podeEditar && (
            <p className="rounded-lg bg-amber-50
              p-3 text-sm text-amber-800">
              A aprovação exige sessão em andamento
              e permissão de edição.
            </p>
          )}

          <fieldset
            disabled={ocupado || bloqueado || !!confirmacao}
            className="space-y-3"
          >

            <div className="grid gap-3 md:grid-cols-3">

              <label className="block space-y-1">
                <span className="text-xs font-medium">
                  Descrição bancária
                </span>

                <input
                  className={campo}
                  value={busca}
                  placeholder="Ex.: pagamento de boleto"
                  onChange={e =>
                    alterarFiltro(setBusca, e.target.value)
                  }
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium">
                  Natureza
                </span>

                <select
                  className={campo}
                  value={natureza}
                  onChange={e =>
                    alterarFiltro(setNatureza, e.target.value)
                  }
                >
                  <option value="">Todas</option>
                  <option value="entrada">Créditos</option>
                  <option value="saida">Débitos</option>
                  <option value="informativo">Informativos</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium">
                  Regra de classificação
                </span>

                <select
                  className={campo}
                  value={regraId}
                  onChange={e =>
                    alterarFiltro(setRegraId, e.target.value)
                  }
                >
                  <option value="">Todas as regras</option>

                  {regras.map(regra => (
                    <option key={regra.id} value={regra.id}>
                      {regra.padrao}
                    </option>
                  ))}
                </select>

              </label>

            </div>

            <button
              type="button"
              className={botao}
              onClick={consultar}
            >
              <RefreshCw size={16}/>
              Consultar sugestões
            </button>

          </fieldset>

          {erro && (
            <div role="alert" className="flex gap-2
              rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle size={18}/>
              {erro}
            </div>
          )}

          {consultado && (
            <>

              <div className="grid grid-cols-2 gap-3">

                <div className="rounded-lg border p-3">
                  <p className="text-xs text-slate-500">
                    Sugestões encontradas
                  </p>
                  <p className="mt-1 text-2xl
                    font-bold text-blue-900">
                    {registros.length}
                  </p>
                </div>

                <div className="rounded-lg border p-3">
                  <p className="text-xs text-slate-500">
                    Selecionadas
                  </p>
                  <p className="mt-1 text-2xl
                    font-bold text-blue-900">
                    {quantidadeSelecionada}
                  </p>
                </div>

              </div>

              <fieldset
                disabled={
                  !podeEditar || ocupado ||
                  bloqueado || !!confirmacao
                }
                className="space-y-3"
              >

                <label className="flex items-center
                  gap-2 text-sm">

                  <input
                    type="checkbox"
                    checked={todosPagina}
                    disabled={!itensPagina.length}
                    onChange={alternarPagina}
                  />

                  Selecionar registros desta página

                </label>

                <div className="max-h-[55vh] overflow-auto
                  rounded-lg border">

                  <table className="w-full text-left text-sm">

                    <thead className="sticky top-0
                      bg-slate-100 text-xs">

                      <tr>
                        <th className="p-3">Sel.</th>
                        <th className="p-3">Movimentação</th>
                        <th className="p-3 text-right">Valor</th>
                      </tr>

                    </thead>

                    <tbody className="divide-y">

                      {itensPagina.map(item => (
                        <tr
                          key={item.id}
                          className={
                            selecionados[item.id]
                              ? 'bg-blue-50'
                              : 'hover:bg-slate-50'
                          }
                        >

                          <td className="p-3 align-top">
                            <input
                              type="checkbox"
                              checked={
                                !!selecionados[item.id]
                              }
                              aria-label={
                                'Selecionar ' +
                                item.descricao_original
                              }
                              onChange={() => alternar(item)}
                            />
                          </td>

                          <td className="space-y-1 p-3">

                            <p className="text-xs text-slate-500">
                              {dataBR(item.data_transacao)}
                            </p>

                            <p className="font-medium">
                              {item.descricao_original}
                            </p>

                            <p className="text-xs text-blue-800">
                              {nomeSubcategoria(
                                item.subcategoria_id
                              )}
                            </p>

                            <p className="text-xs text-slate-500">
                              Regra: {
                                nomeRegra(
                                  item.regra_classificacao_id
                                )
                              }
                            </p>

                          </td>

                          <td className={
                            'whitespace-nowrap p-3 ' +
                            'text-right align-top font-medium ' +
                            (Number(item.valor) < 0
                              ? 'text-red-700'
                              : 'text-emerald-700')
                          }>
                            {moeda(item.valor)}
                          </td>

                        </tr>
                      ))}

                    </tbody>

                  </table>

                  {!registros.length && (
                    <p className="p-6 text-center
                      text-sm text-slate-500">
                      Nenhuma sugestão elegível encontrada.
                    </p>
                  )}

                </div>

                <div className="flex items-center
                  justify-between gap-2">

                  <button
                    type="button"
                    className={botao}
                    disabled={pagina === 0}
                    onClick={() => setPagina(p => p - 1)}
                  >
                    <ChevronLeft size={16}/>
                    Anterior
                  </button>

                  <span className="text-xs text-slate-500">
                    Página {pagina + 1} de {
                      Math.max(
                        1,
                        Math.ceil(registros.length / PAGINA)
                      )
                    }
                  </span>

                  <button
                    type="button"
                    className={botao}
                    disabled={
                      (pagina + 1) * PAGINA >= registros.length
                    }
                    onClick={() => setPagina(p => p + 1)}
                  >
                    Próxima
                    <ChevronRight size={16}/>
                  </button>

                </div>

                <div className="flex flex-wrap gap-2">

                  <button
                    type="button"
                    disabled={!quantidadeSelecionada}
                    onClick={() => preparar(false)}
                    className={botao +
                      ' bg-[#00365e] text-white'}
                  >
                    <CheckCheck size={17}/>
                    Aprovar selecionadas
                    ({quantidadeSelecionada})
                  </button>

                  <button
                    type="button"
                    disabled={!registros.length}
                    onClick={() => preparar(true)}
                    className={botao +
                      ' border-green-200 text-green-800'}
                  >
                    Aprovar todas da consulta
                    ({registros.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelecionados({})}
                    className={botao}
                  >
                    Limpar seleção
                  </button>

                </div>

              </fieldset>

            </>
          )}

          {confirmacao && (
  <ModalOperacional
    titulo="Aprovar classificações sugeridas"
    tamanho="medio"
    ocupado={ocupado}
    fecharComEscape={false}
  >
    <div className="space-y-3">

<form
              onSubmit={aprovar}
              className="space-y-4 rounded-xl
                border border-amber-200 bg-amber-50 p-4"
            >

              <h4 className="font-semibold text-amber-950">
                Confirmar aprovação coletiva
              </h4>

              <div className="grid grid-cols-1
                gap-3 sm:grid-cols-3">

                {[
                  [
                    'Movimentações',
                    confirmacao.resumo.quantidade
                  ],
                  [
                    'Créditos',
                    moeda(confirmacao.resumo.creditos / 100)
                  ],
                  [
                    'Débitos',
                    moeda(confirmacao.resumo.debitos / 100)
                  ],
                ].map(([titulo, valor]) => (
                  <div key={titulo}
                    className="rounded-lg bg-white p-3">

                    <p className="text-xs text-slate-500">
                      {titulo}
                    </p>

                    <p className="mt-1 font-bold">
                      {valor}
                    </p>

                  </div>
                ))}

              </div>

              <p className="text-sm text-amber-900">
                Confirme somente se todas as classificações
                selecionadas estiverem corretas.
                Nenhuma conciliação será gravada.
              </p>

              <label className="block space-y-1">

                <span className="text-sm font-medium">
                  Justificativa coletiva obrigatória
                </span>

                <textarea
                  required
                  rows={3}
                  maxLength={2000}
                  disabled={ocupado || bloqueado}
                  className={campo}
                  value={justificativa}
                  onChange={e =>
                    setJustificativa(e.target.value)
                  }
                  placeholder="Informe o motivo da aprovação..."
                />

              </label>

              <div className="flex flex-wrap gap-2">

                <button
                  type="submit"
                  disabled={
                    ocupado || bloqueado ||
                    !justificativa.trim()
                  }
                  className={botao +
                    ' bg-[#00365e] text-white'}
                >
                  Confirmar aprovação
                </button>

                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => setConfirmacao(null)}
                  className={botao}
                >
                  Voltar
                </button>

              </div>

            </form>

      {erro && (

        <p role="alert" className="rounded-lg
          bg-red-50 p-3 text-sm text-red-800">

          {erro}

        </p>

      )}

      {ocupado && (

        <div role="status"
          className="space-y-2 rounded-xl
            border bg-blue-50 p-4">

          <p className="flex items-center gap-2
            text-sm font-medium text-blue-950">

            <Loader2 size={18}
              className="animate-spin"/>

            Processando aprovações...

          </p>

          {resultado && (

            <>

              <p className="text-lg font-bold">

                {resultado.aprovados}
                {' / '}
                {resultado.total}

              </p>

              <div className="h-3 overflow-hidden
                rounded-full bg-slate-200">

                <div className="h-full rounded-full
                  bg-emerald-700 transition-all"

                  style={{

                    width: `${
                      resultado.total

                        ? resultado.aprovados /
                          resultado.total * 100

                        : 0

                    }%`,

                  }}

                />

              </div>

              <p className="text-xs">

                {resultado.lotes} lote(s) confirmado(s).

              </p>

            </>

          )}

          <p className="text-xs text-blue-900">

            Não feche a página durante a execução.

          </p>

        </div>

      )}


    </div>
  </ModalOperacional>
)}

          {ocupado && (
            <p className="flex items-center gap-2
              text-sm text-blue-900">
              <Loader2 size={18} className="animate-spin"/>
              Processando. Não feche a página.
            </p>
          )}

          {resultado && (
            <div role="status" className={
              'space-y-3 rounded-xl border p-4 ' +
              (resultado.estado === 'concluido'
                ? 'border-green-200 bg-green-50'
                : resultado.estado === 'erro'
                  ? 'border-red-200 bg-red-50'
                  : 'bg-slate-50')
            }>

              <p className="font-semibold">
                {resultado.estado === 'concluido'
                  ? 'Aprovação coletiva concluída'
                  : resultado.estado === 'erro'
                    ? 'Processamento encerrado com erro'
                    : 'Processamento de aprovações'}
              </p>

              <p className="text-2xl font-bold">
                {resultado.aprovados} / {resultado.total}
              </p>

              <div className="h-3 overflow-hidden
                rounded-full bg-slate-200">

                <div
                  className="h-full rounded-full
                    bg-emerald-700 transition-all"
                  style={{
                    width: `${
                      resultado.total
                        ? resultado.aprovados /
                          resultado.total * 100
                        : 0
                    }%`
                  }}
                />

              </div>

              <p className="text-xs">
                {resultado.lotes} lote(s) confirmado(s).
                Nenhuma conciliação financeira executada.
              </p>

            </div>
          )}

        </>
      )}

    </section>
  );
}
