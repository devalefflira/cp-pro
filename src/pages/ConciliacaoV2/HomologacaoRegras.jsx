import ModalOperacional from './ModalOperacional';
import { useEffect, useRef, useState } from 'react';

import {
  ShieldCheck,
  Search,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const LIMITE = 20;

const campo = `
  w-full rounded-lg border border-slate-300
  bg-white px-3 py-2 text-sm
  disabled:opacity-50
`;

const botao = `
  rounded-lg border px-3 py-2 text-sm
  font-medium disabled:opacity-40
`;

const moeda = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const status = {
  rascunho: 'Rascunho',
  aprovada: 'Aprovada',
  suspensa: 'Suspensa',
};

const tipos = {
  exata: 'Descrição exata',
  prefixo: 'Começa com',
  contem: 'Contém',
  sufixo: 'Termina com',
};

export default function HomologacaoRegras({
  sessao,
  dados,
  onAlterar,
}) {
  const [aberto, setAberto] = useState(false);
  const [regras, setRegras] = useState([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(0);
  const [filtro, setFiltro] = useState('');
  const [revisao, setRevisao] = useState(0);
  const [regra, setRegra] = useState(null);

  const [acaoPendente, setAcaoPendente] =
    useState(null);

  const [requerAtualizacao, setRequerAtualizacao] =
    useState(false);


  const [previa, setPrevia] = useState(null);
  const [automatico, setAutomatico] = useState(false);
  const [justificativa, setJustificativa] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  const trava = useRef(false);

  const administrador =
    dados?.permissoes?.administrador === true &&
    dados?.permissoes?.editar === true;

  useEffect(() => {
    if (!aberto) return;

    let vigente = true;

    async function carregar() {
      setCarregando(true);
      setErro('');

      try {
        let consulta = supabase
          .from('cb_regras_classificacao')
          .select('*', { count: 'exact' })
          .eq('empresa_id', sessao.empresa_id)
          .eq('instituicao_id', sessao.instituicao_id);

        if (filtro) {
          consulta = consulta.eq('status_regra', filtro);
        }

        const { data, error, count } = await consulta
          .order('prioridade')
          .order('id')
          .range(
            pagina * LIMITE,
            pagina * LIMITE + LIMITE - 1
          );

        if (error) throw error;

        if (vigente) {
          setRegras(data ?? []);
          setTotal(count ?? 0);
          setRequerAtualizacao(false);
        }

      } catch (e) {
        if (vigente) {
          setRegras([]);
          setTotal(0);
          setErro(e.message || 'Erro ao consultar regras.');
        }
      } finally {
        if (vigente) setCarregando(false);
      }
    }

    carregar();

    return () => {
      vigente = false;
    };

  }, [
    aberto,
    sessao.empresa_id,
    sessao.instituicao_id,
    filtro,
    pagina,
    revisao,
  ]);

  const contextoRegra = JSON.stringify([

    sessao.empresa_id,
    sessao.instituicao_id,
    sessao.id,
    sessao.versao,
    sessao.periodo_inicio,
    sessao.periodo_fim,
    regra?.id,
    regra?.versao,
    previa,
    automatico,
    justificativa,
    administrador,

  ]);

  const regraNoEscopo = Boolean(

    regra &&
    regra.empresa_id === sessao.empresa_id &&
    regra.instituicao_id === sessao.instituicao_id

  );

  function prepararHomologacao(acao) {

    if (
      trava.current ||
      ocupado ||
      requerAtualizacao ||
      !administrador ||
      !regraNoEscopo ||
      !justificativa.trim() ||
      !['aprovar', 'suspender', 'revisar']
        .includes(acao)
    ) return;

    setAcaoPendente({
      acao,
      contexto: contextoRegra,
    });

    setErro('');

  }

  function selecionar(item) {
    if (trava.current) return;

    setAcaoPendente(null);
    setRegra(item);
    setPrevia(null);
    setAutomatico(false);
    setJustificativa('');
    setErro('');
    setSucesso('');
  }

  function limpar() {
    setAcaoPendente(null);
    setRegra(null);
    setPrevia(null);
    setAutomatico(false);
    setJustificativa('');
  }

  async function simular() {
    if (
      !regraNoEscopo ||
      acaoPendente ||
      requerAtualizacao ||
      trava.current
    ) return;

    trava.current = true;
    setOcupado(true);
    setPrevia(null);
    setErro('');

    try {
      const { data, error } = await supabase.rpc(
        'cppro_cb_prever_regra',
        {
          p_regra_id: regra.id,
          p_inicio: sessao.periodo_inicio,
          p_fim: sessao.periodo_fim,
        }
      );

      if (error) throw error;

      if (
        data?.regra_id !== regra.id ||
        data?.versao !== regra.versao
      ) {
        throw new Error(
          'Regra alterada. Atualize e selecione novamente.'
        );
      }

      setPrevia(data);

    } catch (e) {
      setErro(e.message || 'Erro ao simular regra.');
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  async function homologar(acao) {
    if (
      !administrador ||
      !regraNoEscopo ||
      requerAtualizacao ||
      trava.current ||
      acaoPendente?.acao !== acao ||
      acaoPendente?.contexto !== contextoRegra ||
      justificativa.trim().length > 2000
    ) return;

    if (!justificativa.trim()) {
      setErro('Informe a justificativa da operação.');
      return;
    }

    if (acao === 'aprovar' && (
      previa?.regra_id !== regra.id ||
      previa?.versao !== regra.versao
    )) {
      setErro('Simule esta versão da regra antes de aprovar.');
      return;
    }

    if (
      acao === 'aprovar' &&
      automatico &&
      (
        Number(previa?.classificacoes_diferentes ?? 0) > 0 ||
        Number(previa?.conflitos ?? 0) > 0
      )
    ) {
      setErro(
        'Revise as divergências antes de autorizar ' +
        'a aplicação automática.'
      );
      return;
    }

    // Confirmacao explicita no modal.
    setAcaoPendente(null);

    trava.current = true;
    setOcupado(true);
    setErro('');
    setSucesso('');

    try {
      const { data, error } = await supabase.rpc(
        'cppro_cb_homologar_regra',
        {
          p_regra_id: regra.id,
          p_versao_esperada: regra.versao,
          p_acao: acao,
          p_automatico:
            acao === 'aprovar' && automatico,
          p_justificativa: justificativa.trim(),
        }
      );

      if (error) throw error;

      const esperado = {
        aprovar: 'aprovada',
        suspender: 'suspensa',
        revisar: 'rascunho',
      }[acao];

      if (
        data?.status !== 'sucesso' ||
        data?.regra_id !== regra.id ||
        data?.status_regra !== esperado
      ) {
        throw new Error(
          'Resposta inesperada. Atualize antes de repetir.'
        );
      }

      limpar();
      setPagina(0);
      setRevisao(v => v + 1);

      setSucesso(
        'Regra atualizada: ' +
        (status[data.status_regra] || data.status_regra)
      );

      onAlterar?.();

    } catch (e) {

      setRequerAtualizacao(true);
      setPrevia(null);
      setAutomatico(false);

      setErro(
        e.code === '40001'
          ? 'Regra alterada. Atualize antes de continuar.'
          : e.message || 'Erro ao homologar regra.'
      );
    } finally {
      trava.current = false;
      setOcupado(false);
    }
  }

  function nomeSubcategoria(id) {
    const sub = (dados.subcategorias ?? [])
      .find(s => s.id === id);

    return sub
      ? `${sub.codigo} — ${sub.nome}`
      : 'Subcategoria cadastrada';
  }

  const divergencias =
    Number(previa?.classificacoes_diferentes ?? 0) > 0 ||
    Number(previa?.conflitos ?? 0) > 0;

  return (
    <section className="rounded-xl border bg-white p-4 space-y-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>
          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">
            <ShieldCheck size={20}/>
            Homologação de regras
          </h3>

          <p className="mt-1 text-xs text-slate-500">
            Regras da instituição bancária selecionada.
          </p>
        </div>

        <button
          type="button"
          disabled={ocupado}
          className={botao}
          onClick={() => setAberto(v => !v)}
        >
          {aberto ? 'Recolher' : 'Gerenciar regras'}
        </button>

      </div>

      {aberto && (
        <>

          {!administrador && (
            <p className="rounded-lg bg-amber-50
              p-3 text-sm text-amber-800">
              Somente o administrador principal pode
              homologar regras.
            </p>
          )}

          <div className="flex flex-wrap gap-2">

            <select
              className={campo + ' max-w-xs'}
              disabled={ocupado}
              value={filtro}
              onChange={e => {
                limpar();
                setPagina(0);
                setFiltro(e.target.value);
              }}
            >
              <option value="">Todos os status</option>
              <option value="rascunho">Rascunhos</option>
              <option value="aprovada">Aprovadas</option>
              <option value="suspensa">Suspensas</option>
            </select>

            <button
              type="button"
              disabled={ocupado}
              className={botao}
              onClick={() => {
                limpar();
                setPagina(0);
                setRevisao(v => v + 1);
              }}
            >
              Atualizar regras
            </button>

          </div>

          {erro && (
            <p role="alert" className="rounded-lg bg-red-50
              p-3 text-sm text-red-700">
              {erro}
            </p>
          )}

          {sucesso && (
            <p role="status" className="rounded-lg
              bg-green-50 p-3 text-sm text-green-800">
              {sucesso}
            </p>
          )}

          {carregando ? (
            <Loader2 className="animate-spin"/>
          ) : (
            <div className="space-y-2">

              <p className="text-xs text-slate-500">
                {total} regra(s) encontrada(s)
              </p>

              {!regras.length && (
                <p className="p-4 text-sm text-slate-500">
                  Nenhuma regra encontrada.
                </p>
              )}

              {regras.map(item => (
                <button
                  key={item.id}
                  type="button"
                  disabled={ocupado}
                  onClick={() => selecionar(item)}
                  className={
                    'w-full rounded-lg border p-3 text-left ' +
                    (regra?.id === item.id
                      ? 'border-blue-600 bg-blue-50'
                      : 'hover:bg-slate-50')
                  }
                >
                  <div className="flex flex-wrap
                    justify-between gap-2">

                    <span className="break-all text-sm
                      font-semibold text-blue-950">
                      {item.padrao}
                    </span>

                    <span className="rounded-full
                      bg-slate-100 px-2 py-1 text-xs">
                      {status[item.status_regra] ||
                        item.status_regra}
                    </span>

                  </div>

                  <p className="mt-1 text-xs text-slate-600">
                    {nomeSubcategoria(item.subcategoria_id)}
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    {tipos[item.tipo_correspondencia] ||
                      item.tipo_correspondencia}
                    {' | Natureza: '}{item.natureza}
                    {' | Prioridade: '}{item.prioridade}
                    {' | Origem: '}{item.origem}
                    {' | Automática: '}
                    {item.aplicacao_automatica ? 'Sim' : 'Não'}
                  </p>
                </button>
              ))}

              <div className="flex items-center
                justify-between gap-2">

                <button
                  type="button"
                  disabled={pagina === 0 || ocupado}
                  className={botao}
                  onClick={() => {
                    limpar();
                    setPagina(v => v - 1);
                  }}
                >
                  <ChevronLeft size={16}/>
                </button>

                <span className="text-xs text-slate-500">
                  Página {pagina + 1} de {
                    Math.max(1, Math.ceil(total / LIMITE))
                  }
                </span>

                <button
                  type="button"
                  disabled={
                    ocupado ||
                    (pagina + 1) * LIMITE >= total
                  }
                  className={botao}
                  onClick={() => {
                    limpar();
                    setPagina(v => v + 1);
                  }}
                >
                  <ChevronRight size={16}/>
                </button>

              </div>
            </div>
          )}


          {regra && regraNoEscopo && (

            <ModalOperacional

              titulo="Revisar regra de classificação"

              tamanho="grande"

              ocupado={ocupado}

              fecharComEscape={false}

              rodape={

                <div className="flex flex-wrap
                  items-center justify-between gap-2">

                  <p className="text-xs text-slate-500">

                    Regra da instituição selecionada.

                  </p>

                  <button type="button"

                    className={botao}

                    disabled={ocupado}

                    onClick={() => {

                      if (trava.current) return;

                      limpar();

                    }}

                  >

                    Fechar regra

                  </button>

                </div>

              }

            >

              <div className="space-y-4 rounded-xl
              border border-blue-200 p-4">

              <h4 className="font-semibold text-blue-950">
                Revisar regra selecionada
              </h4>

              <div className="rounded-lg bg-slate-50 p-3">

                <p className="break-all text-sm font-semibold">
                  {regra.padrao}
                </p>

                <p className="mt-1 text-xs text-slate-600">
                  {nomeSubcategoria(regra.subcategoria_id)}
                  {' | Versão '}{regra.versao}
                </p>

              </div>

              <button
                type="button"
                disabled={
                  ocupado ||
                  !!acaoPendente ||
                  requerAtualizacao
                }
                onClick={simular}
                className={botao + ' flex items-center gap-2'}
              >
                <Search size={16}/>
                Simular alcance no período
              </button>

              {previa && (
                <>

                  <div className="grid grid-cols-2
                    gap-2 lg:grid-cols-4">

                    {[
                      ['Correspondências', previa.total_correspondencias],
                      ['Pendentes', previa.pendentes],
                      ['Sugeridas', previa.sugeridas],
                      ['Conflitos existentes', previa.conflitos],
                      ['Já classificadas', previa.ja_classificadas],
                      ['Classificações diferentes', previa.classificacoes_diferentes],
                      ['Total créditos', moeda(previa.total_creditos)],
                      ['Total débitos', moeda(previa.total_debitos)],
                    ].map(([titulo, valor]) => (
                      <div key={titulo} className="rounded-lg border p-3">
                        <p className="text-xs text-slate-500">
                          {titulo}
                        </p>
                        <p className="mt-1 font-bold text-blue-950">
                          {valor}
                        </p>
                      </div>
                    ))}

                  </div>

                  <p className="rounded-lg bg-amber-50
                    p-3 text-xs text-amber-900">
                    Esta prévia mede o alcance textual.
                    Não resolve prioridades nem prevê
                    todos os conflitos futuros entre regras.
                    Abrange todas as contas da instituição
                    no período selecionado.
                  </p>

                  <div className="max-h-80 overflow-auto">

                    <table className="w-full text-left text-xs">

                      <thead className="bg-slate-100">
                        <tr>
                          <th className="p-2">Data</th>
                          <th className="p-2">Descrição</th>
                          <th className="p-2">Valor</th>
                          <th className="p-2">Status</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y">
                        {(previa.amostra ?? []).map(item => (
                          <tr key={item.id}>
                            <td className="p-2">
                              {item.data_transacao}
                            </td>
                            <td className="p-2">
                              {item.descricao_original}
                            </td>
                            <td className="p-2">
                              {moeda(item.valor)}
                            </td>
                            <td className="p-2">
                              {item.status_classificacao}
                            </td>
                          </tr>
                        ))}
                      </tbody>

                    </table>

                  </div>

                  <p className="text-xs text-slate-500">
                    Amostra de até 20 correspondências.
                  </p>

                </>
              )}

              {administrador && (
                <fieldset
                  disabled={
                    ocupado ||
                    !!acaoPendente ||
                    requerAtualizacao ||
                    !regraNoEscopo
                  }
                  className="space-y-3"
                >

                  <label className="flex items-start gap-2
                    rounded-lg border p-3 text-sm">

                    <input
                      type="checkbox"
                      checked={automatico}
                      disabled={!previa || divergencias}
                      onChange={e =>
                        setAutomatico(e.target.checked)
                      }
                    />

                    <span>
                      Autorizar classificação automática
                      <span className="mt-1 block text-xs
                        text-slate-500">
                        Desmarcado: o motor apenas sugere
                        a classificação correspondente,
                        quando esta regra for vencedora.
                      </span>
                    </span>

                  </label>

                  <label className="block space-y-2">

                    <span className="text-sm font-medium">
                      Justificativa obrigatória
                    </span>

                    <textarea
                      className={campo}
                      rows={3}
                      maxLength={2000}
                      value={justificativa}
                      onChange={e =>
                        setJustificativa(e.target.value)
                      }
                    />

                  </label>

                  <div className="flex flex-wrap gap-2">

                    <button
                      type="button"
                      disabled={
                        !previa ||
                        !justificativa.trim() ||
                        (automatico && divergencias)
                      }
                      onClick={() => prepararHomologacao('aprovar')}
                      className={botao +
                        ' bg-[#00365e] text-white'}
                    >
                      Homologar regra
                    </button>

                    <button
                      type="button"
                      disabled={
                        !justificativa.trim() ||
                        regra.status_regra === 'suspensa'
                      }
                      onClick={() => prepararHomologacao('suspender')}
                      className={botao + ' text-red-700'}
                    >
                      Suspender
                    </button>

                    <button
                      type="button"
                      disabled={
                        !justificativa.trim() ||
                        regra.status_regra === 'rascunho'
                      }
                      onClick={() => prepararHomologacao('revisar')}
                      className={botao}
                    >
                      Retornar para rascunho
                    </button>

                  </div>

                </fieldset>
              )}


              {acaoPendente && (

                <div className="space-y-3 rounded-xl
                  border border-amber-200
                  bg-amber-50 p-4">

                  <h4 className="font-semibold
                    text-amber-950">

                    {{

                      aprovar: 'Confirmar homologação',

                      suspender: 'Confirmar suspensão',

                      revisar: 'Retornar para rascunho',

                    }[acaoPendente.acao]}

                  </h4>

                  <p className="break-words
                    text-sm font-medium">

                    {regra.padrao}

                  </p>

                  <p className="text-sm text-amber-900">

                    A regra possui alcance por
                    instituição bancária, não apenas
                    pela conta ou período desta sessão.

                  </p>

                  {acaoPendente.acao === 'aprovar' && (

                    <p className="text-sm">

                      Classificação automática:

                      {' '}

                      <strong>

                        {automatico
                          ? 'Autorizada'
                          : 'Não autorizada'}

                      </strong>

                    </p>

                  )}

                  <div className="rounded-lg
                    bg-white p-3">

                    <p className="mb-1 text-xs
                      font-medium text-slate-500">

                      Justificativa

                    </p>

                    <p className="whitespace-pre-wrap
                      break-words text-sm">

                      {justificativa}

                    </p>

                  </div>

                  {acaoPendente.contexto !==
                    contextoRegra && (

                    <p role="alert"
                      className="text-sm text-red-800">

                      O contexto foi alterado.
                      Cancele e revise novamente.

                    </p>

                  )}

                  <div className="flex flex-wrap gap-2">

                    <button type="button"

                      className={botao}

                      disabled={ocupado}

                      onClick={() =>
                        setAcaoPendente(null)
                      }

                    >

                      Cancelar confirmação

                    </button>

                    <button type="button"

                      className={botao + (

                        acaoPendente.acao === 'suspender'

                          ? ' bg-red-700 text-white'

                          : ' bg-[#00365e] text-white'

                      )}

                      disabled={

                        ocupado ||
                        requerAtualizacao ||
                        !administrador ||
                        !regraNoEscopo ||
                        acaoPendente.contexto !==
                          contextoRegra

                      }

                      onClick={() =>
                        homologar(acaoPendente.acao)
                      }

                    >

                      Confirmar operação

                    </button>

                  </div>

                </div>

              )}

              {erro && (

                <p role="alert"
                  className="rounded-lg bg-red-50
                    p-3 text-sm text-red-800">

                  {erro}

                </p>

              )}

              {requerAtualizacao && (

                <p className="rounded-lg
                  bg-amber-50 p-3 text-sm">

                  Feche o modal e atualize a lista
                  de regras antes de tentar novamente.

                </p>

              )}

              {ocupado && (
                <p className="flex items-center gap-2 text-sm">
                  <Loader2 size={16} className="animate-spin"/>
                  Processando...
                </p>
              )}

            </div>

            </ModalOperacional>

          )}

        </>

      )}

    </section>

  );
}
