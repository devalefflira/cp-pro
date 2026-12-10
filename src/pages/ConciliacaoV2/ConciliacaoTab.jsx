import { useMemo, useRef, useState } from 'react';

import {
  ArrowLeftRight,
  CalendarDays,
  Plus,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Loader2,
  Play,
  Pause,
  RotateCcw,
  ClipboardCheck,
  XCircle,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

import PainelOperacional from './PainelOperacional';

const campo = `
  w-full rounded-lg border border-slate-300
  bg-white px-3 py-2.5 text-sm text-slate-800
  outline-none focus:border-blue-600
  focus:ring-2 focus:ring-blue-100
  disabled:bg-slate-100 disabled:opacity-60
`;

const STATUS = {
  aberta: 'Aberta',
  em_andamento: 'Em andamento',
  pausada: 'Pausada',
  em_revisao: 'Em revisão',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

const CORES = {
  aberta: 'bg-blue-100 text-blue-800',
  em_andamento: 'bg-amber-100 text-amber-800',
  pausada: 'bg-slate-100 text-slate-700',
  em_revisao: 'bg-violet-100 text-violet-800',
  concluida: 'bg-emerald-100 text-emerald-800',
  cancelada: 'bg-red-100 text-red-800',
};

const ACOES_SESSAO = {
  aberta: ['iniciar', 'cancelar'],
  em_andamento: ['pausar', 'revisar', 'cancelar'],
  pausada: ['retomar', 'cancelar'],
  em_revisao: ['reabrir', 'cancelar'],
  concluida: [],
  cancelada: [],
};

const CONFIG_ACOES = {
  iniciar: {
    titulo: 'Iniciar sessão',
    icone: Play,
  },
  pausar: {
    titulo: 'Pausar',
    icone: Pause,
  },
  retomar: {
    titulo: 'Retomar sessão',
    icone: Play,
  },
  revisar: {
    titulo: 'Encaminhar para revisão',
    icone: ClipboardCheck,
  },
  reabrir: {
    titulo: 'Reabrir sessão',
    icone: RotateCcw,
  },
  cancelar: {
    titulo: 'Cancelar sessão',
    icone: XCircle,
    destrutiva: true,
  },
};

function formatarData(data) {
  if (!data) return '—';

  return String(data)
    .slice(0, 10)
    .split('-')
    .reverse()
    .join('/');
}

function Campo({ titulo, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700">
        {titulo}
      </span>
      {children}
    </label>
  );
}

function Indicador({ titulo, quantidade }) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <p className="text-sm text-slate-500">
        {titulo}
      </p>

      <p className="mt-2 text-2xl font-bold text-slate-800">
        {quantidade.toLocaleString('pt-BR')}
      </p>
    </div>
  );
}

export default function ConciliacaoTab({
  dados,
  recarregar,
}) {
  const [sessaoSelecionada, setSessaoSelecionada] =
    useState(null);

  const [bancoId, setBancoId] = useState('');
  const [contaId, setContaId] = useState('');

  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');

  const [salvando, setSalvando] = useState(false);

  const [sessaoEmAcao, setSessaoEmAcao] = useState(null);
  const [erroSessao, setErroSessao] = useState('');
  const [confirmacao, setConfirmacao] = useState(null);
  const [justificativa, setJustificativa] = useState('');
  const bloqueioAcao = useRef(false);

  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  const [filtroBanco, setFiltroBanco] = useState('');
  const [filtroStatus, setFiltroStatus] = useState('');

  const podeEditar =
    dados?.permissoes?.editar === true;

  const bancos = useMemo(
    () => (dados?.instituicoes ?? [])
      .filter(item => item.ativo),
    [dados]
  );

  const contas = useMemo(
    () => (dados?.contas_bancarias ?? [])
      .filter(item =>
        item.ativo &&
        item.instituicao_id === bancoId
      ),
    [dados, bancoId]
  );

  const sessoes = dados?.sessoes_recentes ?? [];

  const sessoesFiltradas = sessoes.filter(item =>
    (!filtroBanco ||
      item.instituicao_id === filtroBanco) &&
    (!filtroStatus ||
      item.status_sessao === filtroStatus)
  );

  function nomeBanco(id) {
    return (dados?.instituicoes ?? [])
      .find(item => item.id === id)?.nome ?? '—';
  }

  function nomeConta(id) {
    const conta = (dados?.contas_bancarias ?? [])
      .find(item => item.id === id);

    if (!conta) return '—';

    return conta.identificacao ||
      `Ag. ${conta.agencia ?? '—'} / ${
        conta.numero_conta ?? '—'
      }`;
  }

  function solicitarAcao(sessao, acao) {
    if (!podeEditar || bloqueioAcao.current || salvando) {
      return;
    }

    if (!(ACOES_SESSAO[sessao.status_sessao] ?? [])
      .includes(acao)) {
      return;
    }

    setErroSessao('');
    setJustificativa('');
    setConfirmacao({ sessao, acao });
  }

  async function executarAcao(evento) {
    evento.preventDefault();

    if (!confirmacao || !podeEditar ||
        bloqueioAcao.current || salvando) {
      return;
    }

    const { sessao, acao } = confirmacao;

    if (acao === 'cancelar' &&
        justificativa.trim().length < 10) {
      setErroSessao(
        'Informe uma justificativa com pelo menos 10 caracteres.'
      );
      return;
    }

    if (sessao.versao == null) {
      setErroSessao(
        'Versão da sessão indisponível. Atualize o módulo.'
      );
      return;
    }

    bloqueioAcao.current = true;
    setSessaoEmAcao(sessao.id);
    setErroSessao('');

    try {
      const { error } = await supabase.rpc(
        'cppro_cb_alterar_sessao',
        {
          p_sessao_id: sessao.id,
          p_versao_esperada: sessao.versao,
          p_acao: acao,
          p_justificativa:
            justificativa.trim() || null,
        }
      );

      if (error) throw error;

      setConfirmacao(null);
      setJustificativa('');

      recarregar?.(
        'Sessão de conciliação atualizada com sucesso.'
      );

    } catch (e) {
      setErroSessao(
        e?.message ||
        'Não foi possível atualizar a sessão.'
      );

    } finally {
      bloqueioAcao.current = false;
      setSessaoEmAcao(null);
    }
  }

  async function abrirSessao(evento) {
    evento.preventDefault();

    if (salvando || !podeEditar ||
        bloqueioAcao.current || confirmacao) return;

    setErro('');
    setSucesso('');

    if (!contaId || !inicio || !fim) {
      setErro(
        'Informe a conta e o período da conciliação.'
      );
      return;
    }

    if (!contas.some(c => c.id === contaId)) {
      setErro('Conta bancária inválida.');
      return;
    }

    if (inicio > fim) {
      setErro('O período informado é inválido.');
      return;
    }

    const dias =
      (Date.parse(fim) - Date.parse(inicio)) / 86400000;

    if (dias > 366) {
      setErro('O período máximo é de 366 dias de diferença.');
      return;
    }

    setSalvando(true);

    try {
      const { data, error } = await supabase.rpc(
        'cppro_cb_abrir_sessao',
        {
          p_conta_bancaria_id: contaId,
          p_inicio: inicio,
          p_fim: fim,
        }
      );

      if (error) throw error;

      if (!data?.sessao?.id) {
        throw new Error(
          'O servidor não confirmou a sessão.'
        );
      }

      const mensagem = data.criada === false
        ? 'A sessão desse período já existe.'
        : 'Sessão de conciliação aberta com sucesso.';

      setSucesso(mensagem);

      if (typeof recarregar === 'function') {
        recarregar(mensagem);
      }

    } catch (e) {
      setErro(
        e?.message ||
        'Não foi possível abrir a sessão.'
      );

    } finally {
      setSalvando(false);
    }
  }

  if (sessaoSelecionada) {
    return (
      <PainelOperacional
        key={sessaoSelecionada.id}
        sessao={sessaoSelecionada}
        dados={dados}
        onVoltar={() => setSessaoSelecionada(null)}
      />
    );
  }

  return (
    <div className="space-y-6">

      <section className="rounded-xl border bg-white p-5">

        <div className="flex flex-wrap items-center
          justify-between gap-3">

          <div className="flex items-center gap-3">

            <ArrowLeftRight
              className="h-6 w-6 text-blue-900"
            />

            <div>
              <h2 className="text-lg font-bold text-blue-950">
                Sessões de conciliação
              </h2>

              <p className="text-sm text-slate-500">
                Gerencie as conciliações por conta e período.
              </p>
            </div>

          </div>

          <button
            type="button"
            disabled={salvando}
            onClick={() => recarregar?.()}
            className="flex items-center gap-2 rounded-lg
              border px-3 py-2 text-sm text-slate-700"
          >
            <RefreshCw size={15}/>
            Atualizar
          </button>

        </div>

      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

        {[
          ['Abertas', 'aberta'],
          ['Em andamento', 'em_andamento'],
          ['Em revisão', 'em_revisao'],
          ['Concluídas', 'concluida'],
        ].map(([titulo, status]) => (
          <Indicador
            key={status}
            titulo={titulo}
            quantidade={sessoes.filter(
              item => item.status_sessao === status
            ).length}
          />
        ))}

      </div>

      <p className="text-xs text-slate-500">
        Indicadores referentes às sessões recentes carregadas.
      </p>

      <section className="rounded-xl border bg-white p-5">

        <h3 className="mb-4 flex items-center gap-2
          font-semibold text-blue-950">
          <CalendarDays size={19}/>
          Nova sessão de conciliação
        </h3>

        {!podeEditar && (
          <p className="mb-4 rounded-lg bg-amber-50
            p-3 text-sm text-amber-800">
            Seu perfil possui acesso somente para consulta.
          </p>
        )}

        <form onSubmit={abrirSessao}>

          <fieldset
            disabled={salvando || !podeEditar}
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >

            <Campo titulo="Instituição bancária">

              <select
                required
                className={campo}
                value={bancoId}
                onChange={e => {
                  setBancoId(e.target.value);
                  setContaId('');
                }}
              >
                <option value="">Selecione o banco</option>

                {bancos.map(banco => (
                  <option key={banco.id} value={banco.id}>
                    {banco.codigo_compe} — {banco.nome}
                  </option>
                ))}

              </select>

            </Campo>

            <Campo titulo="Conta bancária">

              <select
                required
                disabled={!bancoId}
                className={campo}
                value={contaId}
                onChange={e => setContaId(e.target.value)}
              >
                <option value="">Selecione a conta</option>

                {contas.map(conta => (
                  <option key={conta.id} value={conta.id}>
                    {nomeConta(conta.id)}
                  </option>
                ))}

              </select>

            </Campo>

            <Campo titulo="Data inicial">
              <input
                type="date"
                required
                className={campo}
                value={inicio}
                onChange={e => setInicio(e.target.value)}
              />
            </Campo>

            <Campo titulo="Data final">
              <input
                type="date"
                required
                className={campo}
                value={fim}
                min={inicio || undefined}
                onChange={e => setFim(e.target.value)}
              />
            </Campo>

            <div className="md:col-span-2">

              <button
                type="submit"
                disabled={
                  salvando || !podeEditar ||
                  !contaId || !inicio || !fim
                }
                className="flex w-full items-center
                  justify-center gap-2 rounded-lg
                  bg-[#00365e] px-5 py-3 text-sm
                  font-medium text-white
                  disabled:opacity-50 sm:w-auto"
              >
                {salvando
                  ? <Loader2 size={17} className="animate-spin"/>
                  : <Plus size={17}/>
                }

                {salvando
                  ? 'Abrindo sessão...'
                  : 'Abrir sessão de conciliação'
                }
              </button>

            </div>

          </fieldset>

        </form>

        {erro && (
          <div role="alert" className="mt-4 flex gap-2
            rounded-lg border border-red-200
            bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle size={18}/>
            {erro}
          </div>
        )}

        {sucesso && (
          <div role="status" className="mt-4 flex gap-2
            rounded-lg border border-green-200
            bg-green-50 p-3 text-sm text-green-700">
            <CheckCircle2 size={18}/>
            {sucesso}
          </div>
        )}

      </section>

      <section className="rounded-xl border bg-white p-5">

        <h3 className="mb-4 font-semibold text-blue-950">
          Sessões recentes
        </h3>

        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">

          <select
            aria-label="Filtrar por banco"
            className={campo}
            value={filtroBanco}
            onChange={e => setFiltroBanco(e.target.value)}
          >
            <option value="">Todos os bancos</option>

            {(dados?.instituicoes ?? []).map(banco => (
              <option key={banco.id} value={banco.id}>
                {banco.nome}
              </option>
            ))}

          </select>

          <select
            aria-label="Filtrar por status"
            className={campo}
            value={filtroStatus}
            onChange={e => setFiltroStatus(e.target.value)}
          >
            <option value="">Todos os status</option>

            {Object.entries(STATUS).map(([id, nome]) => (
              <option key={id} value={id}>{nome}</option>
            ))}

          </select>

        </div>

        {sessoesFiltradas.length === 0 ? (

          <div className="flex flex-col items-center
            gap-3 rounded-lg bg-slate-50 p-10
            text-sm text-slate-500">

            <FolderOpen size={32}/>

            Nenhuma sessão encontrada.

          </div>

        ) : (

          <div className="space-y-3">

            {sessoesFiltradas.map(sessao => (

              <article
                key={sessao.id}
                className="rounded-lg border p-4"
              >

                <div className="flex flex-wrap
                  items-start justify-between gap-3">

                  <div>

                    <h4 className="font-semibold text-blue-950">
                      {nomeBanco(sessao.instituicao_id)}
                    </h4>

                    <p className="text-sm text-slate-600">
                      {nomeConta(sessao.conta_bancaria_id)}
                    </p>

                    <p className="mt-2 text-sm text-slate-500">
                      {formatarData(sessao.periodo_inicio)}
                      {' a '}
                      {formatarData(sessao.periodo_fim)}
                    </p>

                  </div>

                  <span className={
                    'rounded-full px-3 py-1 text-xs font-medium ' +
                    (CORES[sessao.status_sessao] ??
                      'bg-slate-100 text-slate-700')
                  }>
                    {STATUS[sessao.status_sessao] ??
                      sessao.status_sessao}
                  </span>

                </div>

                <button
                  type="button"
                  disabled={salvando || sessaoEmAcao !== null ||
                    confirmacao !== null}
                  onClick={() => setSessaoSelecionada(sessao)}
                  className="mt-4 flex items-center gap-2
                    rounded-lg bg-[#00365e] px-4 py-2.5
                    text-sm font-medium text-white
                    disabled:opacity-50"
                >
                  <ArrowLeftRight size={16}/>
                  Acessar painel de conciliação
                </button>

                {podeEditar && (
                  <div className="mt-4 flex flex-wrap gap-2
                    border-t pt-3">

                    {(ACOES_SESSAO[sessao.status_sessao] ?? [])
                      .map(acao => {

                        const config = CONFIG_ACOES[acao];
                        const Icone = config.icone;

                        return (
                          <button
                            key={acao}
                            type="button"
                            disabled={
                              salvando ||
                              sessaoEmAcao !== null ||
                              confirmacao !== null
                            }
                            onClick={() =>
                              solicitarAcao(sessao, acao)
                            }
                            className={
                              'flex items-center gap-2 ' +
                              'rounded-lg border px-3 py-2 ' +
                              'text-sm font-medium ' +
                              'disabled:opacity-50 ' +
                              (config.destrutiva
                                ? 'border-red-200 text-red-700 hover:bg-red-50'
                                : 'border-blue-200 text-blue-900 hover:bg-blue-50')
                            }
                          >
                            <Icone size={16}/>
                            {config.titulo}
                          </button>
                        );
                      })}

                  </div>
                )}

              </article>

            ))}

          </div>

        )}

      </section>


      {confirmacao && (

        <div className="fixed inset-0 z-50 flex
          items-center justify-center bg-black/50 p-4">

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-acao-sessao"
            className="w-full max-w-lg rounded-xl
              bg-white p-5 shadow-xl"
          >

            <h3
              id="titulo-acao-sessao"
              className="text-lg font-bold text-blue-950"
            >
              {CONFIG_ACOES[confirmacao.acao].titulo}
            </h3>

            <div className="my-4 rounded-lg
              bg-slate-50 p-3 text-sm">

              <p className="font-semibold">
                {nomeBanco(
                  confirmacao.sessao.instituicao_id
                )}
              </p>

              <p className="text-slate-600">
                {nomeConta(
                  confirmacao.sessao.conta_bancaria_id
                )}
              </p>

              <p className="mt-1 text-slate-500">
                {formatarData(
                  confirmacao.sessao.periodo_inicio
                )}
                {' a '}
                {formatarData(
                  confirmacao.sessao.periodo_fim
                )}
              </p>

            </div>

            {confirmacao.acao === 'cancelar' && (
              <p className="mb-4 rounded-lg
                border border-red-200 bg-red-50
                p-3 text-sm text-red-700">
                Esta ação cancelará a sessão.
                Os extratos e títulos importados
                não serão excluídos.
                O servidor verificará se o
                cancelamento é permitido.
              </p>
            )}

            <form onSubmit={executarAcao}>

              <Campo titulo={
                confirmacao.acao === 'cancelar'
                  ? 'Justificativa obrigatória'
                  : 'Justificativa (opcional)'
              }>

                <textarea
                  autoFocus
                  rows={3}
                  required={
                    confirmacao.acao === 'cancelar'
                  }
                  minLength={
                    confirmacao.acao === 'cancelar'
                      ? 10 : undefined
                  }
                  maxLength={2000}
                  disabled={sessaoEmAcao !== null}
                  className={campo}
                  value={justificativa}
                  onChange={e =>
                    setJustificativa(e.target.value)
                  }
                  placeholder="Informe o motivo da operação..."
                />

              </Campo>

              {erroSessao && (
                <p role="alert" className="mt-3
                  rounded-lg bg-red-50 p-3
                  text-sm text-red-700">
                  {erroSessao}
                </p>
              )}

              <div className="mt-5 flex flex-wrap
                justify-end gap-2">

                <button
                  type="button"
                  disabled={sessaoEmAcao !== null}
                  onClick={() => {
                    setConfirmacao(null);
                    setErroSessao('');
                  }}
                  className="rounded-lg border
                    px-4 py-2 text-sm"
                >
                  Voltar
                </button>

                <button
                  type="submit"
                  disabled={sessaoEmAcao !== null}
                  className={
                    'flex items-center gap-2 rounded-lg ' +
                    'px-4 py-2 text-sm text-white ' +
                    'disabled:opacity-50 ' +
                    (confirmacao.acao === 'cancelar'
                      ? 'bg-red-700'
                      : 'bg-[#00365e]')
                  }
                >

                  {sessaoEmAcao !== null && (
                    <Loader2
                      size={16}
                      className="animate-spin"
                    />
                  )}

                  {sessaoEmAcao !== null
                    ? 'Processando...'
                    : 'Confirmar operação'
                  }

                </button>

              </div>

            </form>

          </section>

        </div>

      )}

    </div>
  );
}
