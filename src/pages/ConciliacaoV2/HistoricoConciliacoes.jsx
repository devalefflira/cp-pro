import ModalOperacional from './ModalOperacional';
import {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  History,
  Search,
  RefreshCw,
  Loader2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Landmark,
  FileText,
  Clock,
  X,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';
import AcoesGrupoConciliacao from './AcoesGrupoConciliacao';

const LIMITE = 20;
const LIMITE_EVENTOS = 30;

const FILTROS_INICIAIS = {
  status: '',
  metodo: '',
  modalidade: '',
  identificador: '',
  minimo: '',
  maximo: '',
};

const STATUS = {
  confirmado: 'Confirmado',
  sugerido: 'Sugerido',
  rascunho: 'Rascunho',
  revertido: 'Revertido',
  descartado: 'Descartado',
};

const METODOS = {
  manual: 'Manual',
  assistido: 'Assistido',
  automatico: 'Automático',
};

const moeda = valor =>
  valor === null || valor === undefined
    ? '—'
    : Number(valor).toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      });

const dataBR = valor =>
  valor
    ? String(valor).slice(0, 10)
        .split('-').reverse().join('/')
    : '—';

function dataHora(valor) {

  if (!valor) return '—';

  const data = new Date(valor);

  if (Number.isNaN(data.getTime())) return '—';

  return data.toLocaleString('pt-BR');

}

const campo = `
  w-full rounded-lg border border-slate-300
  bg-white px-3 py-2.5 text-sm
`;

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-4 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

function validarValor(valor) {

  const bruto = String(valor ?? '').trim();

  if (!bruto) return null;

  if (!/^\d+([.,]\d{1,2})?$/.test(bruto)) {
    throw new Error('Informe um valor monetário válido.');
  }

  const normalizado = bruto.replace(',', '.');
  const [inteiro, decimal = ''] = normalizado.split('.');

  const centavos =
    Number(inteiro) * 100 +
    Number(decimal.padEnd(2, '0'));

  if (!Number.isSafeInteger(centavos)) {
    throw new Error('Valor fora do limite de precisão.');
  }

  return normalizado;

}


function validarFiltros(filtros) {

  const minimo = validarValor(filtros.minimo);
  const maximo = validarValor(filtros.maximo);

  if (
    minimo !== null &&
    maximo !== null &&
    Number(minimo) > Number(maximo)
  ) {
    throw new Error(
      'O valor mínimo não pode superar o máximo.'
    );
  }

  const identificador = filtros.identificador.trim();

  if (
    identificador &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(identificador)
  ) {
    throw new Error(
      'Informe o identificador completo do grupo.'
    );
  }

  return {
    ...filtros,
    minimo,
    maximo,
    identificador,
  };

}


async function consultarTodos(
  tabela,
  campos,
  aplicarFiltros
) {

  const registros = [];
  const tamanho = 100;

  for (let inicio = 0; ; inicio += tamanho) {

    const consulta = aplicarFiltros(
      supabase.from(tabela).select(campos)
    );

    const { data, error } = await consulta
      .order('id', { ascending: true })
      .range(inicio, inicio + tamanho - 1);

    if (error) throw error;

    registros.push(...(data ?? []));

    if ((data ?? []).length < tamanho) break;

  }

  return registros;

}


async function carregarGrupo(sessao, grupoId) {

  const { data: grupo, error } = await supabase
    .from('cb_grupos_conciliacao')
    .select('*')
    .eq('empresa_id', sessao.empresa_id)
    .eq('sessao_id', sessao.id)
    .eq('instituicao_id', sessao.instituicao_id)
    .eq('conta_bancaria_id', sessao.conta_bancaria_id)
    .eq('id', grupoId)
    .single();

  if (error) throw error;

  const filtrarVinculos = query => query
    .eq('empresa_id', sessao.empresa_id)
    .eq('grupo_id', grupoId);

  const [vinculosExtratos, vinculosTitulos] =
    await Promise.all([

      consultarTodos(
        'cb_grupos_extratos',
        'id,extrato_transacao_id,valor_alocado',
        filtrarVinculos
      ),

      consultarTodos(
        'cb_grupos_titulos',
        'id,titulo_pago_id,valor_alocado',
        filtrarVinculos
      ),

    ]);

  const idsExtratos = [
    ...new Set(
      vinculosExtratos.map(
        item => item.extrato_transacao_id
      )
    ),
  ];

  const idsTitulos = [
    ...new Set(
      vinculosTitulos.map(
        item => item.titulo_pago_id
      )
    ),
  ];

  async function consultarRegistros(
    tabela,
    campos,
    ids
  ) {

    const resultado = {};

    for (let i = 0; i < ids.length; i += 100) {

      const { data, error } = await supabase
        .from(tabela)
        .select(campos)
        .eq('empresa_id', sessao.empresa_id)
        .eq('instituicao_id', sessao.instituicao_id)
        .in('id', ids.slice(i, i + 100));

      if (error) throw error;

      for (const item of data ?? []) {
        resultado[item.id] = item;
      }

    }

    return resultado;

  }

  const [extratos, titulos] = await Promise.all([

    consultarRegistros(
      'cb_extrato_transacoes',
      'id,data_transacao,descricao_original,valor,ativo',
      idsExtratos
    ),

    consultarRegistros(
      'cb_titulos_pagos',
      'id,data_pagamento,fornecedor_nome,nota_fiscal,parcela,valor_pago,ativo',
      idsTitulos
    ),

  ]);

  return {
    grupo,

    extratos: vinculosExtratos.map(item => ({
      ...item,
      registro:
        extratos[item.extrato_transacao_id] ?? null,
    })),

    titulos: vinculosTitulos.map(item => ({
      ...item,
      registro:
        titulos[item.titulo_pago_id] ?? null,
    })),

  };

}


function Situacao({ status }) {

  const cor =
    status === 'confirmado'
      ? 'bg-green-50 text-green-800'
      : status === 'revertido'
        ? 'bg-amber-50 text-amber-800'
        : status === 'descartado'
          ? 'bg-red-50 text-red-800'
          : 'bg-slate-100 text-slate-700';

  return (
    <span className={
      'rounded-md px-2 py-1 text-xs font-medium ' + cor
    }>
      {STATUS[status] || status || '—'}
    </span>
  );

}


function Eventos({ sessao, grupoId }) {

  const [pagina, setPagina] = useState(0);
  const [eventos, setEventos] = useState([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {

    let vigente = true;

    async function carregar() {

      setCarregando(true);
      setErro('');
      setEventos([]);
      setTotal(0);

      try {

        const { data, count, error } = await supabase
          .from('cb_conciliacao_eventos')
          .select(
            'id,tipo_evento,justificativa,usuario_id,criado_em,estado_anterior,estado_posterior',
            { count: 'exact' }
          )
          .eq('empresa_id', sessao.empresa_id)
          .eq('sessao_id', sessao.id)
          .eq('grupo_id', grupoId)
          .order('criado_em', { ascending: true })
          .order('id', { ascending: true })
          .range(
            pagina * LIMITE_EVENTOS,
            (pagina + 1) * LIMITE_EVENTOS - 1
          );

        if (error) throw error;

        if (vigente) {
          setEventos(data ?? []);
          setTotal(count ?? 0);
        }

      } catch (e) {

        if (vigente) {
          setErro(e.message);
        }

      } finally {

        if (vigente) {
          setCarregando(false);
        }

      }

    }

    carregar();

    return () => {
      vigente = false;
    };

  }, [
    sessao.empresa_id,
    sessao.id,
    grupoId,
    pagina,
  ]);

  return (
    <section className="space-y-3 rounded-xl border p-4">

      <h4 className="flex items-center gap-2
        font-semibold text-blue-950">

        <Clock size={18}/>
        Trilha de auditoria

      </h4>

      {carregando && (
        <Loader2 className="animate-spin"/>
      )}

      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}

      {!carregando && !erro && !eventos.length && (
        <p className="text-sm text-slate-500">
          Nenhum evento encontrado.
        </p>
      )}

      {eventos.map(evento => (

        <div key={evento.id}
          className="space-y-2 border-l-2
            border-blue-200 pl-3">

          <p className="text-sm font-semibold">
            {String(evento.tipo_evento ?? '')
              .replaceAll('_', ' ')}
          </p>

          <p className="text-xs text-slate-500">
            {dataHora(evento.criado_em)}
          </p>

          <p className="break-all text-xs text-slate-500">
            Usuário: {evento.usuario_id || '—'}
          </p>

          <p className="whitespace-pre-wrap
            break-words text-sm">

            {evento.justificativa || 'Sem justificativa.'}

          </p>

          <details className="text-xs">

            <summary className="cursor-pointer
              font-medium text-blue-900">

              Consultar evidências do evento

            </summary>

            <p className="mt-2 font-medium">
              Estado anterior
            </p>

            <pre className="max-h-56 overflow-auto
              rounded-lg bg-slate-50 p-2">

              {JSON.stringify(
                evento.estado_anterior,
                null,
                2
              )}

            </pre>

            <p className="mt-2 font-medium">
              Estado posterior
            </p>

            <pre className="max-h-56 overflow-auto
              rounded-lg bg-slate-50 p-2">

              {JSON.stringify(
                evento.estado_posterior,
                null,
                2
              )}

            </pre>

          </details>

        </div>

      ))}

      {total > LIMITE_EVENTOS && (

        <div className="flex items-center
          justify-between gap-2">

          <button
            type="button"
            className={botao}
            disabled={carregando || pagina === 0}
            onClick={() => setPagina(v => v - 1)}
          >
            Anterior
          </button>

          <span className="text-xs">
            Página {pagina + 1} de {
              Math.ceil(total / LIMITE_EVENTOS)
            }
          </span>

          <button
            type="button"
            className={botao}
            disabled={
              carregando ||
              (pagina + 1) * LIMITE_EVENTOS >= total
            }
            onClick={() => setPagina(v => v + 1)}
          >
            Próxima
          </button>

        </div>

      )}

    </section>
  );

}


function DetalhesGrupo({
  sessao,
  grupoId,
  onFechar,
  permissoes,
  bloqueado,
  onOcupado,
  onConcluir,
}) {

  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {

    let vigente = true;

    setDados(null);
    setErro('');
    setCarregando(true);

    carregarGrupo(sessao, grupoId)

      .then(resultado => {
        if (vigente) setDados(resultado);
      })

      .catch(e => {
        if (vigente) setErro(e.message);
      })

      .finally(() => {
        if (vigente) setCarregando(false);
      });

    return () => {
      vigente = false;
    };

  }, [
    sessao.empresa_id,
    sessao.id,
    sessao.instituicao_id,
    sessao.conta_bancaria_id,
    grupoId,
  ]);

  const grupo = dados?.grupo;

  return (
    <section className="space-y-4 rounded-xl
      border border-blue-200 bg-slate-50 p-4">

      <div className="flex items-center
        justify-between gap-3">

        <h4 className="font-semibold text-blue-950">
          Detalhamento da conciliação
        </h4>

        <button
          type="button"
          className={botao}
          disabled={bloqueado}
          onClick={onFechar}
        >
          <X size={16}/>
          Fechar
        </button>

      </div>

      {carregando && (
        <Loader2 className="animate-spin"/>
      )}

      {erro && (
        <p role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}

      {grupo && (

        <>

          <div className="space-y-2
            rounded-lg border bg-white p-3">

            <Situacao status={grupo.status_grupo}/>

            <p className="break-all text-xs">
              Grupo: {grupo.id}
            </p>

            <p className="text-sm">
              Método: {METODOS[grupo.metodo] || grupo.metodo}
            </p>

            <p className="text-sm">
              Versão: {grupo.versao}
            </p>

            <p className="text-xs text-slate-500">
              Criado em: {dataHora(grupo.criado_em)}
            </p>

            <p className="text-xs text-slate-500">
              Confirmado em: {dataHora(grupo.confirmado_em)}
            </p>

            <p className="break-all text-xs text-slate-500">
              Confirmado por: {grupo.confirmado_por || '—'}
            </p>

            {grupo.revertido_em && (

              <p className="text-xs text-amber-800">
                Revertido em: {dataHora(grupo.revertido_em)}
              </p>

            )}

            {grupo.descartado_em && (

              <p className="text-xs text-red-800">
                Descartado em: {dataHora(grupo.descartado_em)}
              </p>

            )}

          </div>

          <div className="grid gap-3 lg:grid-cols-2">

            <div className="space-y-3
              rounded-lg border bg-white p-3">

              <h5 className="flex items-center gap-2
                font-semibold text-blue-950">

                <Landmark size={17}/>
                Movimentações bancárias

              </h5>

              {dados.extratos.map(item => (

                <div key={item.id}
                  className="space-y-1 border-b pb-3">

                  <p className="text-xs text-slate-500">
                    {dataBR(item.registro?.data_transacao)}
                  </p>

                  <p className="break-words text-sm">

                    {item.registro?.descricao_original ||
                      'Registro indisponível'}

                  </p>

                  <p className="text-xs">
                    Valor original: {
                      moeda(item.registro?.valor)
                    }
                  </p>

                  <p className="font-semibold text-red-700">

                    Alocado: {
                      moeda(-Number(item.valor_alocado))
                    }

                  </p>

                  <p className="break-all text-xs text-slate-500">
                    {item.extrato_transacao_id}
                  </p>

                </div>

              ))}

            </div>

            <div className="space-y-3
              rounded-lg border bg-white p-3">

              <h5 className="flex items-center gap-2
                font-semibold text-blue-950">

                <FileText size={17}/>
                Títulos pagos

              </h5>

              {dados.titulos.map(item => (

                <div key={item.id}
                  className="space-y-1 border-b pb-3">

                  <p className="text-xs text-slate-500">
                    {dataBR(item.registro?.data_pagamento)}
                  </p>

                  <p className="break-words text-sm">

                    {item.registro?.fornecedor_nome ||
                      'Registro indisponível'}

                  </p>

                  <p className="text-xs text-slate-500">
                    NF: {item.registro?.nota_fiscal || '—'}
                    {' | Parcela: '}
                    {item.registro?.parcela || '—'}
                  </p>

                  <p className="text-xs">
                    Valor pago: {
                      moeda(item.registro?.valor_pago)
                    }
                  </p>

                  <p className="font-semibold text-blue-950">
                    Alocado: {moeda(item.valor_alocado)}
                  </p>

                  <p className="break-all text-xs text-slate-500">
                    {item.titulo_pago_id}
                  </p>

                </div>

              ))}

            </div>

          </div>

          <div className="space-y-2
            rounded-lg border bg-white p-3">

            <h5 className="font-semibold text-blue-950">
              Justificativa registrada
            </h5>

            <p className="whitespace-pre-wrap
              break-words text-sm">

              {grupo.justificativa || 'Não informada.'}

            </p>

            {grupo.motivo_reversao && (

              <>
                <h5 className="font-semibold text-amber-800">
                  Motivo da reversão
                </h5>
                <p className="whitespace-pre-wrap text-sm">
                  {grupo.motivo_reversao}
                </p>
              </>

            )}

            {grupo.motivo_descarte && (

              <>
                <h5 className="font-semibold text-red-800">
                  Motivo do descarte
                </h5>
                <p className="whitespace-pre-wrap text-sm">
                  {grupo.motivo_descarte}
                </p>
              </>

            )}

            <details className="text-xs">

              <summary className="cursor-pointer
                font-medium text-blue-900">

                Evidências estruturadas do grupo

              </summary>

              <pre className="mt-2 max-h-56
                overflow-auto rounded-lg bg-slate-50 p-3">

                {JSON.stringify(
                  grupo.evidencias ?? {},
                  null,
                  2
                )}

              </pre>

            </details>

          </div>

          <AcoesGrupoConciliacao
            key={`acoes-${grupo.id}-${grupo.versao}`}
            sessao={sessao}
            permissoes={permissoes}
            grupo={grupo}
            extratos={dados.extratos}
            titulos={dados.titulos}
            bloqueado={bloqueado}
            onOcupado={onOcupado}
            onConcluir={onConcluir}
          />

          <Eventos
            key={`eventos-${grupoId}`}
            sessao={sessao}
            grupoId={grupoId}
          />

        </>

      )}

    </section>
  );

}


export default function HistoricoConciliacoes({
  sessao,
  atualizacao,
  bloqueado,
  dados,
  onOcupado,
  onAlterar,
}) {

  const [aberto, setAberto] = useState(false);
  const [filtros, setFiltros] =
    useState({ ...FILTROS_INICIAIS });

  const [aplicados, setAplicados] =
    useState({ ...FILTROS_INICIAIS });

  const [pagina, setPagina] = useState(0);
  const [registros, setRegistros] = useState([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [erroFiltro, setErroFiltro] = useState('');
  const [detalhe, setDetalhe] = useState(null);

  const [operacaoAtiva, setOperacaoAtiva] =
    useState(false);

  const [comprovanteAcao, setComprovanteAcao] =
    useState(null);
  const [revisao, setRevisao] = useState(0);

  const geracao = useRef(0);

  useEffect(() => {

    const token = ++geracao.current;

    if (!aberto || bloqueado) {

      setCarregando(false);
      setRegistros([]);
      setTotal(0);
      setDetalhe(null);

      return;

    }

    const vigente = () =>
      geracao.current === token;

    async function consultar() {

      setCarregando(true);
      setErro('');
      setRegistros([]);
      setTotal(0);
      setDetalhe(null);

      try {

        let query = supabase
          .from('cb_vw_resumo_grupos')
          .select('*', { count: 'exact' })
          .eq('empresa_id', sessao.empresa_id)
          .eq('sessao_id', sessao.id);

        if (aplicados.status) {

          query = query.eq(
            'status_grupo',
            aplicados.status
          );

        }

        if (aplicados.metodo) {

          query = query.eq(
            'metodo',
            aplicados.metodo
          );

        }

        if (aplicados.modalidade) {

          query = query.eq(
            'modalidade',
            aplicados.modalidade
          );

        }

        if (aplicados.identificador) {

          query = query.eq(
            'grupo_id',
            aplicados.identificador
          );

        }

        if (
          aplicados.minimo !== null &&
          aplicados.minimo !== ''
        ) {

          query = query.gte(
            'total_extratos',
            aplicados.minimo
          );

        }

        if (
          aplicados.maximo !== null &&
          aplicados.maximo !== ''
        ) {

          query = query.lte(
            'total_extratos',
            aplicados.maximo
          );

        }

        const { data, count, error } = await query
          .order('grupo_id', { ascending: false })
          .range(
            pagina * LIMITE,
            (pagina + 1) * LIMITE - 1
          );

        if (error) throw error;

        if (!vigente()) return;

        const quantidade = count ?? 0;

        const ultimaPagina = Math.max(
          0,
          Math.ceil(quantidade / LIMITE) - 1
        );

        if (pagina > ultimaPagina) {

          setPagina(ultimaPagina);
          return;

        }

        setRegistros(data ?? []);
        setTotal(quantidade);

      } catch (e) {

        if (vigente()) {
          setErro(e.message || 'Falha na consulta.');
        }

      } finally {

        if (vigente()) {
          setCarregando(false);
        }

      }

    }

    consultar();

    return () => {
      geracao.current += 1;
    };

  }, [
    aberto,
    bloqueado,
    sessao.empresa_id,
    sessao.id,
    sessao.versao,
    atualizacao,
    aplicados,
    pagina,
    revisao,
  ]);

  function controlarOperacao(ativa) {

    setOperacaoAtiva(ativa);
    onOcupado?.(ativa);

  }

  function concluirOperacao(resultado) {

    setComprovanteAcao(resultado);
    setDetalhe(null);
    setRevisao(v => v + 1);

    onAlterar?.();

  }

  function pesquisar(evento) {

    evento.preventDefault();

    try {

      const validados = validarFiltros(filtros);

      setErroFiltro('');
      setPagina(0);
      setDetalhe(null);
      setAplicados(validados);

    } catch (e) {

      setErroFiltro(e.message);

    }

  }

  function limpar() {

    setFiltros({ ...FILTROS_INICIAIS });
    setAplicados({ ...FILTROS_INICIAIS });
    setErroFiltro('');
    setPagina(0);
    setDetalhe(null);

  }

  function alterar(campo, valor) {

    setFiltros(anteriores => ({
      ...anteriores,
      [campo]: valor,
    }));

  }

  const confirmadosPagina = registros.filter(
    item => item.status_grupo === 'confirmado'
  );

  const totalPaginas = Math.max(
    1,
    Math.ceil(total / LIMITE)
  );

  return (

    <section className="space-y-4 rounded-xl
      border bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">

            <History size={20}/>
            Histórico de conciliações

          </h3>

          <p className="mt-1 text-xs text-slate-500">

            Consulta de grupos financeiros e eventos
            registrados na sessão atual.

          </p>

        </div>

        <button
          type="button"
          className={botao}
          disabled={bloqueado || operacaoAtiva}
          onClick={() => setAberto(v => !v)}
        >
          {aberto ? 'Recolher' : 'Consultar histórico'}
        </button>

      </div>

      {aberto && (

        <>

          <p className="rounded-lg bg-blue-50
            p-3 text-xs text-blue-900">

            Período da sessão:
            {' '}{dataBR(sessao.periodo_inicio)}
            {' a '}{dataBR(sessao.periodo_fim)}.
            Consulta exclusivamente de leitura.

          </p>

          <form
            onSubmit={pesquisar}
            className="space-y-3"
          >

            <fieldset
              disabled={bloqueado || carregando || operacaoAtiva}
              className="grid gap-3
                sm:grid-cols-2 lg:grid-cols-3"
            >

              {[
                ['status', 'Situação', STATUS],
                ['metodo', 'Método', METODOS],
                [
                  'modalidade',
                  'Modalidade',
                  {
                    '1:1': '1:1',
                    '1:N': '1:N',
                    'N:1': 'N:1',
                    'N:M': 'N:M',
                  },
                ],
              ].map(([chave, titulo, opcoes]) => (

                <label key={chave}
                  className="block space-y-1">

                  <span className="text-xs font-medium">
                    {titulo}
                  </span>

                  <select
                    className={campo}
                    value={filtros[chave]}
                    onChange={e =>
                      alterar(chave, e.target.value)
                    }
                  >

                    <option value="">Todos</option>

                    {Object.entries(opcoes)
                      .map(([id, nome]) => (

                        <option key={id} value={id}>
                          {nome}
                        </option>

                      ))}

                  </select>

                </label>

              ))}

              {[
                ['minimo', 'Valor mínimo'],
                ['maximo', 'Valor máximo'],
              ].map(([chave, titulo]) => (

                <label key={chave}
                  className="block space-y-1">

                  <span className="text-xs font-medium">
                    {titulo}
                  </span>

                  <input
                    className={campo}
                    inputMode="decimal"
                    value={filtros[chave]}
                    placeholder="0,00"
                    onChange={e =>
                      alterar(chave, e.target.value)
                    }
                  />

                </label>

              ))}

              <label className="block space-y-1">

                <span className="text-xs font-medium">
                  Identificador do grupo
                </span>

                <input
                  className={campo}
                  value={filtros.identificador}
                  placeholder="UUID completo"
                  onChange={e =>
                    alterar(
                      'identificador',
                      e.target.value
                    )
                  }
                />

              </label>

            </fieldset>

            <div className="flex flex-wrap gap-2">

              <button
                type="submit"
                className={botao +
                  ' bg-[#00365e] text-white'}
                disabled={bloqueado || carregando || operacaoAtiva}
              >
                <Search size={16}/>
                Pesquisar
              </button>

              <button
                type="button"
                className={botao}
                disabled={bloqueado || carregando || operacaoAtiva}
                onClick={limpar}
              >
                Limpar filtros
              </button>

              <button
                type="button"
                className={botao}
                disabled={bloqueado || carregando || operacaoAtiva}
                onClick={() => setRevisao(v => v + 1)}
              >
                <RefreshCw size={16}/>
                Atualizar
              </button>

            </div>

          </form>

          {comprovanteAcao && (

            <div role="status"
              className="space-y-2 rounded-xl
                border border-green-200
                bg-green-50 p-4 text-green-900">

              <div className="flex items-center
                justify-between gap-3">

                <h4 className="font-semibold">

                  {comprovanteAcao.acao === 'reverter'

                    ? 'Conciliação revertida com sucesso'

                    : 'Agrupamento descartado com sucesso'}

                </h4>

                <button
                  type="button"
                  disabled={operacaoAtiva}
                  onClick={() => setComprovanteAcao(null)}
                  aria-label="Fechar comprovante"
                >

                  <X size={18}/>

                </button>

              </div>

              <p className="text-xl font-bold">

                {moeda(comprovanteAcao.valorHistorico)}

              </p>

              <p className="text-sm">

                {comprovanteAcao.quantidadeExtratos}
                {' extrato(s) | '}
                {comprovanteAcao.quantidadeTitulos}
                {' título(s)'}

              </p>

              <p className="break-all text-xs">

                Grupo: {comprovanteAcao.id}

              </p>

              <p className="text-xs">

                Status: {comprovanteAcao.status}
                {' | Versão: '}
                {comprovanteAcao.versao}

              </p>

              <p className="text-xs">

                Histórico preservado.
                Os registros financeiros serão atualizados.

              </p>

            </div>

          )}

          {(erro || erroFiltro) && (

            <p role="alert"
              className="flex items-start gap-2
                rounded-lg bg-red-50 p-3 text-sm text-red-800">

              <AlertCircle size={18}/>
              {erroFiltro || erro}

            </p>

          )}

          {bloqueado ? (

            <p className="text-sm text-slate-500">
              Outra operação financeira está em andamento.
            </p>

          ) : carregando ? (

            <p className="flex items-center gap-2 text-sm">

              <Loader2
                size={18}
                className="animate-spin"
              />

              Consultando histórico...

            </p>

          ) : !erro && (

            <>

              <div className="grid grid-cols-2 gap-3">

                <div className="rounded-lg border p-3">

                  <p className="text-xs text-slate-500">
                    Grupos encontrados na consulta
                  </p>

                  <p className="text-xl
                    font-bold text-blue-950">

                    {total}

                  </p>

                </div>

                <div className="rounded-lg border p-3">

                  <p className="text-xs text-slate-500">
                    Grupos confirmados nesta página
                  </p>

                  <p className="text-xl
                    font-bold text-green-800">

                    {confirmadosPagina.length}

                  </p>

                </div>

              </div>

              {!registros.length && (

                <p className="rounded-lg bg-slate-50
                  p-6 text-center text-sm text-slate-500">

                  Nenhuma conciliação encontrada
                  para os filtros aplicados.

                </p>

              )}

              <div className="space-y-3">

                {registros.map(item => (

                  <article key={item.grupo_id}
                    className="space-y-3 rounded-xl
                      border bg-white p-4">

                    <div className="flex flex-wrap
                      items-center justify-between gap-2">

                      <div>

                        <p className="text-xl
                          font-bold text-blue-950">

                          {moeda(item.total_extratos)}

                        </p>

                        <p className="text-xs text-slate-500">

                          {METODOS[item.metodo] || item.metodo}
                          {' | Modalidade '}
                          {item.modalidade}

                        </p>

                      </div>

                      <Situacao status={item.status_grupo}/>

                    </div>

                    <div className="grid grid-cols-2
                      gap-3 lg:grid-cols-4">

                      <div>

                        <p className="text-xs text-slate-500">
                          Extratos
                        </p>

                        <p className="font-medium">
                          {item.quantidade_extratos}
                        </p>

                      </div>

                      <div>

                        <p className="text-xs text-slate-500">
                          Títulos
                        </p>

                        <p className="font-medium">
                          {item.quantidade_titulos}
                        </p>

                      </div>

                      <div>

                        <p className="text-xs text-slate-500">
                          Total dos títulos
                        </p>

                        <p className="font-medium">
                          {moeda(item.total_titulos)}
                        </p>

                      </div>

                      <div>

                        <p className="text-xs text-slate-500">
                          Diferença monetária
                        </p>

                        <p className={
                          'font-medium ' +
                          (
                            item.valores_equilibrados
                              ? 'text-green-700'
                              : 'text-red-700'
                          )
                        }>

                          {moeda(item.diferenca)}

                        </p>

                      </div>

                    </div>

                    <p className="break-all
                      text-xs text-slate-500">

                      Grupo: {item.grupo_id}

                    </p>

                    <button
                      type="button"
                      className={botao}
                      disabled={bloqueado || operacaoAtiva}
                      onClick={() =>
                        setDetalhe(
                          detalhe === item.grupo_id
                            ? null
                            : item.grupo_id
                        )
                      }
                    >

                      Consultar detalhes

                    </button>

                    {detalhe === item.grupo_id && (

                      <ModalOperacional

                        titulo="Detalhes da conciliação"

                        tamanho="grande"

                        ocupado={operacaoAtiva || bloqueado}

                        fecharComEscape={false}

                      >

                        <DetalhesGrupo

                        key={`detalhe-${item.grupo_id}`}

                        sessao={sessao}
                        grupoId={item.grupo_id}

                        permissoes={dados?.permissoes}
                        bloqueado={operacaoAtiva || bloqueado}
                        onOcupado={controlarOperacao}
                        onConcluir={concluirOperacao}
                        onFechar={() => {
                          if (!operacaoAtiva) {
                            setDetalhe(null);
                          }
                        }}

                      />

                      </ModalOperacional>

                    )}

                  </article>

                ))}

              </div>

              <div className="flex items-center
                justify-between gap-2">

                <button
                  type="button"
                  className={botao}
                  disabled={pagina === 0 || operacaoAtiva}
                  onClick={() => setPagina(v => v - 1)}
                >
                  <ChevronLeft size={16}/>
                  Anterior
                </button>

                <span className="text-xs text-slate-500">

                  Página {pagina + 1} de {totalPaginas}

                </span>

                <button
                  type="button"
                  className={botao}
                  disabled={pagina + 1 >= totalPaginas || operacaoAtiva}
                  onClick={() => setPagina(v => v + 1)}
                >
                  Próxima
                  <ChevronRight size={16}/>
                </button>

              </div>

              <p className="text-xs text-slate-500">

                Os valores de grupos revertidos ou
                descartados representam o histórico das
                alocações, não valores atualmente conciliados.

              </p>

            </>

          )}

        </>

      )}

    </section>

  );

}
