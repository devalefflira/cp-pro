import ModalOperacional from './ModalOperacional';
import ConfirmacaoOperacional, { useConfirmacaoOperacional } from './ConfirmacaoOperacional';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ListChecks,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ShieldCheck,
  Landmark,
  FileText,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const LIMITE = 20;
const PAGINA = 10;

const moeda = valor =>
  Number(valor).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const dataBR = valor =>
  valor
    ? String(valor).slice(0, 10)
        .split('-').reverse().join('/')
    : '—';

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-4 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

function centavos(valor) {

  const bruto = String(valor ?? '');

  if (!/^\d+(\.\d{1,2})?$/.test(bruto)) {
    throw new Error('Valor monetário inválido.');
  }

  const [inteiro, decimal = ''] =
    bruto.split('.');

  const total =
    Number(inteiro) * 100 +
    Number(decimal.padEnd(2, '0'));

  if (
    !Number.isSafeInteger(total) ||
    total <= 0
  ) {
    throw new Error(
      'Valor fora do limite de precisão.'
    );
  }

  return total;
}


function elegivel(
  item,
  pontuacaoMinima,
  extratos,
  titulos
) {

  try {

    if (
      !item?.id ||
      item.modalidade !== '1:1' ||
      item.status_sugestao !== 'alta_pontuacao' ||
      item.possui_conflito !== false ||
      item.busca_completa !== true ||
      item.todos_titulos_com_conta !== true ||
      item.isolado_no_universo_pesquisado !== true ||
      item.confirmacao_automatica_permitida !== false ||
      !Number.isFinite(Number(item.pontuacao)) ||
      Number(item.pontuacao) < pontuacaoMinima
    ) return false;

    if (
      !Array.isArray(item.extratos) ||
      !Array.isArray(item.titulos) ||
      !Array.isArray(item.alocacoes_extratos) ||
      !Array.isArray(item.alocacoes_titulos) ||
      item.extratos.length !== 1 ||
      item.titulos.length !== 1 ||
      item.alocacoes_extratos.length !== 1 ||
      item.alocacoes_titulos.length !== 1
    ) return false;

    const e = item.alocacoes_extratos[0];
    const t = item.alocacoes_titulos[0];

    if (
      e.id !== item.extratos[0] ||
      t.id !== item.titulos[0] ||
      !extratos[e.id] ||
      !titulos[t.id] ||
      typeof e.valor !== 'number' ||
      typeof t.valor !== 'number'
    ) return false;

    return (
      centavos(e.valor) === centavos(t.valor) &&
      centavos(e.valor) === centavos(item.valor_total)
    );

  } catch {

    return false;

  }
}


function validarLote(itens) {

  if (
    itens.length < 1 ||
    itens.length > LIMITE
  ) {
    throw new Error(
      'Selecione entre 1 e 20 sugestões.'
    );
  }

  const ids = new Set();
  const extratos = new Set();
  const titulos = new Set();

  let total = 0;

  for (const item of itens) {

    if (
      ids.has(item.id) ||
      extratos.has(item.extratos[0]) ||
      titulos.has(item.titulos[0])
    ) {
      throw new Error(
        'Existem registros compartilhados no lote.'
      );
    }

    ids.add(item.id);
    extratos.add(item.extratos[0]);
    titulos.add(item.titulos[0]);

    total += centavos(item.valor_total);

    if (!Number.isSafeInteger(total)) {

      throw new Error(
        'Total fora do limite de precisão.'
      );

    }
  }

  return total;
}


export default function AprovacaoConciliacoes({

  sessao,
  dados,
  resultado,
  extratos,
  titulos,
  bloqueado,
  onOcupado,
  onConcluir,

}) {

  const confirmacaoUI =
    useConfirmacaoOperacional();



  const [aberto, setAberto] = useState(false);
  const [config, setConfig] = useState(null);
  const [consultando, setConsultando] = useState(false);

  const [selecionados, setSelecionados] =
    useState([]);

  const [conferidos, setConferidos] =
    useState([]);

  const [pagina, setPagina] = useState(0);
  const [justificativa, setJustificativa] = useState('');
  const [autorizado, setAutorizado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const [resultadoIncerto, setResultadoIncerto] =
    useState(false);

  const trava = useRef(false);
  const montado = useRef(true);
  const chaveLote = useRef(null);

  useEffect(() => {

    montado.current = true;

    return () => {
      montado.current = false;
    };

  }, []);

  useEffect(() => {

    setConfig(null);
    setAberto(false);
    setSelecionados([]);
    setConferidos([]);
    setJustificativa('');
    setAutorizado(false);
    setPagina(0);
    setErro('');
    setResultadoIncerto(false);

    chaveLote.current = null;

  }, [
    resultado,
    sessao.empresa_id,
    sessao.id,
    sessao.versao,
    sessao.status_sessao,
  ]);

  const podeEditar =
    dados?.permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';

  const coberturaCompleta =
    resultado?.cobertura_modalidades_habilitadas_na_sessao
      === true;

  const pontuacaoMinima = config
    ? Math.max(
        98,
        Number(config.pontuacao_minima_confirmacao)
      )
    : 101;

  const elegiveis = useMemo(() => {

    if (
      !config ||
      !coberturaCompleta ||
      !Number.isFinite(pontuacaoMinima) ||
      config.versao !== resultado?.versao_configuracao ||
      config.motor_habilitado !== true ||
      config.gerar_sugestoes !== true ||
      config.habilitar_1_1 !== true ||
      config.confirmar_automaticamente !== false ||
      Number(config.tolerancia_monetaria) !== 0
    ) return [];

    return (resultado?.resultados ?? [])
      .filter(item =>
        elegivel(
          item,
          pontuacaoMinima,
          extratos,
          titulos
        )
      )
      .sort((a, b) =>
        Number(b.pontuacao) - Number(a.pontuacao) ||
        Number(b.valor_total) - Number(a.valor_total) ||
        a.id.localeCompare(b.id)
      );

  }, [
    config,
    coberturaCompleta,
    pontuacaoMinima,
    resultado,
    extratos,
    titulos,
  ]);

  const itensSelecionados = elegiveis.filter(
    item => selecionados.includes(item.id)
  );

  let total = 0;
  let loteValido = false;

  try {

    if (itensSelecionados.length) {

      total = validarLote(itensSelecionados);

      loteValido =
        itensSelecionados.length ===
        selecionados.length;
    }

  } catch {

    loteValido = false;

  }

  const totalPaginas = Math.max(
    1,
    Math.ceil(elegiveis.length / PAGINA)
  );

  const itensPagina = elegiveis.slice(
    pagina * PAGINA,
    (pagina + 1) * PAGINA
  );

  const todosConferidos =
    itensSelecionados.length > 0 &&
    itensSelecionados.every(item =>
      conferidos.includes(item.id)
    );


  async function abrirPainel() {

    if (
      bloqueado ||
      ocupado ||
      consultando ||
      trava.current ||
      !podeEditar
    ) return;

    if (aberto) {

      setAberto(false);
      return;

    }

    setErro('');
    setAberto(true);
    setConsultando(true);

    try {

      const { data, error } = await supabase
        .from('cb_config_motor')
        .select(`
          empresa_id,
          versao,
          motor_habilitado,
          gerar_sugestoes,
          habilitar_1_1,
          confirmar_automaticamente,
          tolerancia_monetaria,
          pontuacao_minima_confirmacao
        `)
        .eq('empresa_id', sessao.empresa_id)
        .single();

      if (error) throw error;

      if (
        data?.empresa_id !== sessao.empresa_id ||
        data.versao !== resultado?.versao_configuracao
      ) {
        throw new Error(
          'Configuração desatualizada. ' +
          'Execute uma nova pesquisa.'
        );
      }

      if (montado.current) {
        setConfig(data);
      }

    } catch (e) {

      if (montado.current) {

        setConfig(null);
        setErro(e.message);

      }

    } finally {

      if (montado.current) {
        setConsultando(false);
      }

    }

  }


  function alterarSelecao(ids) {

    if (
      trava.current ||
      bloqueado ||
      resultadoIncerto
    ) return;

    setErro('');

    const unicos = [...new Set(ids)];

    if (unicos.length > LIMITE) {

      setErro(
        'O limite é de 20 sugestões por lote.'
      );

      return;
    }

    try {

      if (unicos.length) {

        validarLote(
          elegiveis.filter(
            item => unicos.includes(item.id)
          )
        );
      }

      setSelecionados(unicos);

      setConferidos(anteriores =>
        anteriores.filter(id => unicos.includes(id))
      );

      setAutorizado(false);
      chaveLote.current = null;

    } catch (e) {

      setErro(e.message);

    }

  }


  function selecionar(item) {

    alterarSelecao(
      selecionados.includes(item.id)
        ? selecionados.filter(id => id !== item.id)
        : [...selecionados, item.id]
    );

  }


  function conferir(item) {

    if (
      trava.current ||
      bloqueado ||
      !selecionados.includes(item.id)
    ) return;

    setConferidos(anteriores =>
      anteriores.includes(item.id)

        ? anteriores.filter(id => id !== item.id)

        : [...anteriores, item.id]
    );

    setAutorizado(false);

  }


  const assinaturaConfirmacao = JSON.stringify({

    empresa: sessao.empresa_id,

    aberto,

    consultando,

    instituicao: sessao.instituicao_id,

    conta: sessao.conta_bancaria_id,

    inicio: sessao.periodo_inicio,

    fim: sessao.periodo_fim,

    moeda: sessao.moeda,

    sessao: sessao.id,

    versao: sessao.versao,

    status: sessao.status_sessao,

    versaoMotor: resultado?.versao_motor,

    versaoConfiguracao:
      resultado?.versao_configuracao,

    config: config?.versao,

    itens: itensSelecionados,

    conferidos,

    autorizado,

    justificativa,

    podeEditar,

    coberturaCompleta,

    loteValido,

    todosConferidos,

    resultadoIncerto,

    bloqueado,

    total,

  });

  const contextoConfirmacao = useRef(null);

  useLayoutEffect(() => {

    contextoConfirmacao.current = {

      assinatura: assinaturaConfirmacao,

      resultado,

      config,

    };

    return () => {
      contextoConfirmacao.current = null;
    };

  }, [
    assinaturaConfirmacao,
    resultado,
    config,
  ]);

  async function confirmar(evento) {

    evento.preventDefault();

    if (
      trava.current ||
      bloqueado ||
      ocupado ||
      !aberto ||
      consultando ||
      resultadoIncerto ||
      !podeEditar ||
      !coberturaCompleta ||
      !loteValido ||
      !todosConferidos ||
      !autorizado ||
      justificativa.trim().length < 10 ||
      justificativa.trim().length > 1500
    ) return;

    const contextoAnterior =
      contextoConfirmacao.current;

    if (!contextoAnterior) return;

    if (!await confirmacaoUI.solicitar(
      'Confirmar ' +
      itensSelecionados.length +
      ' conciliações financeiras?\n\n' +
      'Valor total: ' +
      moeda(total / 100) +
      '\n\nTodos os grupos serão processados ' +
      'em uma única transação.'
    )) return;

    const contextoAtual =
      contextoConfirmacao.current;

    if (
      !montado.current ||
      trava.current ||
      !contextoAtual ||
      contextoAtual !== contextoAnterior ||
      contextoAtual.assinatura !==
        assinaturaConfirmacao
    ) {

      if (montado.current) {

        setErro(
          'O contexto da aprovação foi alterado. ' +
          'Confira novamente os registros.'
        );

        setAutorizado(false);

      }

      return;

    }

    if (!globalThis.crypto?.randomUUID) {

      setErro(
        'Não foi possível gerar uma chave segura.'
      );

      return;
    }

    if (!chaveLote.current) {
      chaveLote.current = crypto.randomUUID();
    }

    const chave = chaveLote.current;

    const payload = {

      p_sessao_id: sessao.id,

      p_versao_sessao: sessao.versao,

      p_versao_configuracao:
        resultado.versao_configuracao,

      p_versao_motor:
        resultado.versao_motor,

      p_chave_lote: chave,

      // Preservar integralmente o JSON retornado
      // pelo motor. O backend compara o snapshot.

      p_sugestoes: itensSelecionados,

      p_justificativa: justificativa.trim(),

    };

    trava.current = true;

    setOcupado(true);
    setErro('');

    onOcupado?.(true);

    try {

      const { data, error } = await supabase.rpc(
        'cppro_cb_aprovar_conciliacoes_lote',
        payload
      );

      if (error) throw error;

      const quantidade = itensSelecionados.length;

      if (
        data?.status !== 'sucesso' ||
        data.empresa_id !== sessao.empresa_id ||
        data.sessao_id !== sessao.id ||
        data.chave_lote !== chave ||
        data.versao_motor !== resultado.versao_motor ||
        data.versao_configuracao !==
          resultado.versao_configuracao ||
        data.quantidade_recebida !== quantidade ||
        data.quantidade_confirmada !== quantidade ||
        data.quantidade_rejeitada !== 0 ||
        data.quantidade_extratos !== quantidade ||
        data.quantidade_titulos !== quantidade ||
        data.operacao_atomica !== true ||
        data.confirmacao_automatica !== false ||
        data.metodo !== 'assistido' ||
        centavos(data.valor_total_conciliado) !== total ||
        !Array.isArray(data.resultados) ||
        data.resultados.length !== quantidade
      ) {

        throw new Error(
          'Resposta inesperada do backend.'
        );

      }

      const candidatosConfirmados = new Set();
      const gruposConfirmados = new Set();

      for (const item of data.resultados) {

        const original = itensSelecionados.find(
          candidato =>
            candidato.id === item.candidato_id
        );

        if (
          !original ||
          !item.grupo_id ||
          candidatosConfirmados.has(item.candidato_id) ||
          gruposConfirmados.has(item.grupo_id) ||
          item.status_grupo !== 'confirmado' ||
          item.metodo !== 'assistido' ||
          item.modalidade !== '1:1' ||
          JSON.stringify(item.extratos) !==
            JSON.stringify(original.extratos) ||
          JSON.stringify(item.titulos) !==
            JSON.stringify(original.titulos) ||
          centavos(item.valor_total) !==
            centavos(original.valor_total)
        ) {

          throw new Error(
            'Comprovante individual divergente.'
          );

        }

        candidatosConfirmados.add(item.candidato_id);
        gruposConfirmados.add(item.grupo_id);

      }

      if (montado.current) {

        setSelecionados([]);
        setConferidos([]);
        setAutorizado(false);
        setJustificativa('');

        chaveLote.current = null;

        setAberto(false);

        onConcluir?.(data);

      }

    } catch (e) {

      if (!montado.current) return;

      const rejeicaoConhecida = [

        '22023',
        '40001',
        '42501',

      ].includes(e.code);

      if (rejeicaoConhecida) {

        setErro(
          (e.message || 'Lote rejeitado.') +
          ' Execute uma nova pesquisa antes de tentar novamente.'
        );

      } else {

        setErro(
          'Não foi possível confirmar o resultado do lote. ' +
          (e.message || '') +
          ' Consulte os registros financeiros antes de repetir. ' +
          'Identificador do lote: ' + chave
        );

      }

      // Impedir repeticao do mesmo lote sem pesquisa
      // e verificacao dos registros financeiros.

      setResultadoIncerto(true);
      setAutorizado(false);

    } finally {

      trava.current = false;

      if (montado.current) {

        setOcupado(false);

      }

      onOcupado?.(false);

    }

  }


  if (!resultado || !podeEditar) return null;


  return (

    <section className="space-y-4 rounded-xl
      border border-blue-200 bg-slate-50 p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">

            <ListChecks size={20}/>
            Aprovação coletiva de conciliações

          </h3>

          <p className="mt-1 text-xs text-slate-500">

            Correspondências 1:1 elegíveis.
            Até 20 sugestões por transação.

          </p>

        </div>

        <button
          type="button"
          disabled={
            bloqueado ||
            ocupado ||
            consultando ||
            resultadoIncerto ||
            !coberturaCompleta
          }
          className={botao}
          onClick={abrirPainel}
        >

          {aberto ? 'Aprovação aberta' : 'Abrir aprovação coletiva'}

        </button>

      </div>

      {!coberturaCompleta && (

        <p className="rounded-lg bg-amber-50
          p-3 text-sm text-amber-900">

          A pesquisa está incompleta.
          A aprovação coletiva permanece bloqueada.

        </p>

      )}

      {aberto && (

        <ModalOperacional

          titulo="Aprovação coletiva de conciliações"

          tamanho="grande"

          ocupado={
            ocupado ||
            consultando ||
            Boolean(confirmacaoUI.confirmacao)
          }

          fecharComEscape={false}

          rodape={

            <div className="flex flex-wrap
              items-center justify-between gap-2">

              <p className="text-xs text-slate-500">

                Até 20 sugestões por transação.

              </p>

              <button

                type="button"

                className={botao}

                disabled={
                  ocupado ||
                  consultando ||
                  Boolean(confirmacaoUI.confirmacao)
                }

                onClick={() => {

                  if (
                    !trava.current &&
                    !ocupado &&
                    !consultando &&
                    !confirmacaoUI.confirmacao
                  ) {

                    setAberto(false);

                  }

                }}

              >

                Fechar aprovação

              </button>

            </div>

          }

        >

          <h3 className="mb-4 flex items-center
            gap-2 text-lg font-bold text-blue-950">

            <ListChecks size={22}/>

            Aprovação coletiva de conciliações

          </h3>

          <div className="space-y-4">

          {consultando && (

            <p className="flex items-center gap-2
              text-sm text-slate-600">

              <Loader2
                size={18}
                className="animate-spin"
              />

              Consultando configuração vigente...

            </p>

          )}

          {erro && (

            <p role="alert"
              className="flex items-start gap-2
                rounded-lg bg-red-50 p-3 text-sm text-red-800">

              <AlertTriangle
                size={18}
                className="shrink-0"
              />

              {erro}

            </p>

          )}

          {config && (

            <form
              onSubmit={confirmar}
              className="space-y-4"
            >

              <div className="grid grid-cols-2
                gap-3 lg:grid-cols-4">

                {[
                  ['Elegíveis', elegiveis.length],
                  ['Selecionadas', selecionados.length],
                  ['Conferidas', conferidos.length],
                  ['Valor selecionado', moeda(total / 100)],
                ].map(([titulo, valor]) => (

                  <div key={titulo}
                    className="rounded-lg
                      border bg-white p-3">

                    <p className="text-xs text-slate-500">
                      {titulo}
                    </p>

                    <p className="mt-1 text-lg
                      font-bold text-blue-950">

                      {valor}

                    </p>

                  </div>

                ))}

              </div>

              <p className="flex items-start gap-2
                rounded-lg border bg-white
                p-3 text-xs text-slate-600">

                <ShieldCheck
                  size={18}
                  className="shrink-0 text-green-700"
                />

                Pontuação mínima: {pontuacaoMinima}/100.
                Sem conflitos identificados nas modalidades
                habilitadas. A documentação de cada
                correspondência precisa ser conferida.

              </p>

              <fieldset
                disabled={
                  ocupado ||
                  bloqueado ||
                  resultadoIncerto
                }
                className="space-y-4"
              >

                <div className="flex flex-wrap gap-2">

                  <button
                    type="button"
                    className={botao}
                    disabled={!elegiveis.length}
                    onClick={() =>
                      alterarSelecao(
                        elegiveis.slice(0, LIMITE)
                          .map(item => item.id)
                      )
                    }
                  >

                    Selecionar {
                      Math.min(LIMITE, elegiveis.length)
                    } elegíveis

                  </button>

                  <button
                    type="button"
                    className={botao}
                    disabled={!selecionados.length}
                    onClick={() => alterarSelecao([])}
                  >

                    Limpar seleção

                  </button>

                </div>

                {!elegiveis.length && (

                  <p className="rounded-lg bg-white
                    p-4 text-sm text-slate-500">

                    Nenhuma correspondência elegível
                    para aprovação coletiva.

                  </p>

                )}

                {itensPagina.map(item => {

                  const e = extratos[item.extratos[0]];

                  const t = titulos[item.titulos[0]];

                  const marcado =
                    selecionados.includes(item.id);

                  const conferido =
                    conferidos.includes(item.id);

                  return (

                    <article key={item.id}
                      className={
                        'space-y-3 rounded-xl border bg-white p-4 ' +
                        (marcado
                          ? 'border-blue-400'
                          : 'border-slate-200')
                      }>

                      <label className="flex
                        items-center gap-3">

                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => selecionar(item)}
                          className="h-4 w-4"
                        />

                        <span className="flex-1
                          text-sm font-semibold text-blue-950">

                          Correspondência 1:1

                        </span>

                        <span className="text-sm
                          font-semibold text-green-700">

                          {item.pontuacao}/100

                        </span>

                      </label>

                      <div className="grid gap-3
                        md:grid-cols-2">

                        <div className="space-y-1
                          rounded-lg bg-slate-50 p-3">

                          <p className="flex items-center
                            gap-2 text-xs font-semibold">

                            <Landmark size={16}/>
                            Extrato bancário

                          </p>

                          <p className="text-xs text-slate-500">
                            {dataBR(e?.data_transacao)}
                          </p>

                          <p className="break-words text-sm">
                            {e?.descricao_original}
                          </p>

                          <p className="font-semibold
                            text-red-700">

                            {moeda(-Number(item.valor_total))}

                          </p>

                        </div>

                        <div className="space-y-1
                          rounded-lg bg-slate-50 p-3">

                          <p className="flex items-center
                            gap-2 text-xs font-semibold">

                            <FileText size={16}/>
                            Título pago

                          </p>

                          <p className="text-xs text-slate-500">
                            {dataBR(t?.data_pagamento)}
                          </p>

                          <p className="break-words text-sm">
                            {t?.fornecedor_nome}
                          </p>

                          <p className="text-xs text-slate-500">

                            NF: {t?.nota_fiscal || '—'}
                            {' | Parcela: '}
                            {t?.parcela || '—'}

                          </p>

                          <p className="font-semibold">

                            {moeda(item.valor_total)}

                          </p>

                        </div>

                      </div>

                      <label className="flex items-start gap-2
                        border-t pt-3 text-sm">

                        <input
                          type="checkbox"
                          disabled={!marcado}
                          checked={conferido}
                          onChange={() => conferir(item)}
                          className="mt-1"
                        />

                        Conferi os documentos desta
                        correspondência.

                      </label>

                    </article>

                  );

                })}

                <div className="flex items-center
                  justify-between gap-2">

                  <button
                    type="button"
                    disabled={pagina === 0}
                    className={botao}
                    onClick={() =>
                      setPagina(v => v - 1)
                    }
                  >

                    Anterior

                  </button>

                  <span className="text-xs text-slate-500">

                    Página {pagina + 1} de {totalPaginas}

                  </span>

                  <button
                    type="button"
                    disabled={pagina + 1 >= totalPaginas}
                    className={botao}
                    onClick={() =>
                      setPagina(v => v + 1)
                    }
                  >

                    Próxima

                  </button>

                </div>

                {!!selecionados.length && (

                  <div className="space-y-3 rounded-xl
                    border bg-white p-4">

                    <h4 className="font-semibold text-blue-950">

                      Resumo da aprovação coletiva

                    </h4>

                    <div className="max-h-48
                      divide-y overflow-y-auto">

                      {itensSelecionados.map(item => (

                        <div key={item.id}
                          className="flex items-center
                            justify-between gap-3 py-2 text-sm">

                          <div>

                            <p className="font-medium">

                              {titulos[item.titulos[0]]
                                ?.fornecedor_nome}

                            </p>

                            <p className="text-xs text-slate-500">

                              NF {
                                titulos[item.titulos[0]]
                                  ?.nota_fiscal || '—'
                              }

                              {' | '}

                              {conferidos.includes(item.id)
                                ? 'Conferido'
                                : 'Aguardando conferência'}

                            </p>

                          </div>

                          <span className="font-medium">

                            {moeda(item.valor_total)}

                          </span>

                        </div>

                      ))}

                    </div>

                    <div className="grid grid-cols-2
                      gap-3 border-t pt-3">

                      <div>

                        <p className="text-xs text-slate-500">

                          Total a conciliar

                        </p>

                        <p className="text-xl font-bold
                          text-blue-950">

                          {moeda(total / 100)}

                        </p>

                      </div>

                      <div>

                        <p className="text-xs text-slate-500">

                          Diferença monetária

                        </p>

                        <p className="text-xl font-bold
                          text-green-700">

                          {loteValido
                            ? moeda(0)
                            : 'Verificar lote'}

                        </p>

                      </div>

                    </div>

                    <label className="block space-y-1">

                      <span className="text-sm font-medium">

                        Justificativa coletiva obrigatória

                      </span>

                      <textarea
                        required
                        minLength={10}
                        maxLength={1500}
                        rows={3}
                        value={justificativa}
                        onChange={e => {

                          setJustificativa(e.target.value);
                          setAutorizado(false);

                          chaveLote.current = null;

                        }}
                        className="w-full rounded-lg
                          border border-slate-300
                          p-3 text-sm"
                        placeholder="Informe a evidência documental..."
                      />

                    </label>

                    <label className="flex items-start
                      gap-3 rounded-lg bg-amber-50 p-3">

                      <input
                        type="checkbox"
                        checked={autorizado}
                        disabled={!todosConferidos}
                        onChange={e =>
                          setAutorizado(e.target.checked)
                        }
                        className="mt-1"
                      />

                      <span className="text-sm text-amber-900">

                        Confirmo a conferência individual
                        das correspondências selecionadas
                        e autorizo a gravação de todo o lote.

                      </span>

                    </label>

                    <button
                      type="submit"
                      disabled={
                        ocupado ||
                        !loteValido ||
                        !todosConferidos ||
                        !autorizado ||
                        justificativa.trim().length < 10
                      }
                      className={botao +
                        ' bg-green-700 text-white'}
                    >

                      {ocupado
                        ? <Loader2
                            size={18}
                            className="animate-spin"
                          />
                        : <CheckCircle2 size={18}/>}

                      {ocupado

                        ? 'Confirmando lote...'

                        : `Confirmar ${selecionados.length} conciliações`}

                    </button>

                  </div>

                )}

              </fieldset>

              <p className="text-xs text-slate-500">

                A RPC revalida todos os candidatos.
                Qualquer falha de gravação reverte
                integralmente a transação.

              </p>

            </form>

          )}

          </div>

        </ModalOperacional>

      )}


      <ConfirmacaoOperacional

        confirmacao={confirmacaoUI.confirmacao}

        onResolver={confirmacaoUI.resolver}

      />


    </section>

  );

}
