import {
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  UploadCloud,
  FileSpreadsheet,
  LoaderCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  X,
  CheckCircle2,
} from 'lucide-react';

import Painel from './Painel';
import ConfirmarImportacao from './ConfirmarImportacao';

import {
  importarXlsx,
} from '../../../services/conciliacaoV2ImportacaoService';

import {
  Campo,
  classeCampo,
} from './FormularioBancario';

import {
  CAMPOS_TITULOS,
  lerArquivoXlsx,
  analisarAba,
  processarTitulos,
  resumirTitulos,
} from '../parsers/xlsxParser';

const TAMANHO_PAGINA = 25;

function moeda(centavos) {
  if (centavos == null) return '—';

  return (centavos / 100).toLocaleString(
    'pt-BR',
    {
      style: 'currency',
      currency: 'BRL',
    }
  );
}

function dataBr(valor) {
  return valor
    ? valor.split('-').reverse().join('/')
    : '—';
}

function Indicador({ titulo, valor }) {
  return (
    <div className="rounded-xl border bg-white p-4 shadow-sm">
      <p className="text-xs text-gray-500">
        {titulo}
      </p>

      <p className="mt-2 break-words text-xl font-bold tabular-nums text-primary">
        {valor}
      </p>
    </div>
  );
}

export default function ImportacaoXlsx({ dados, recarregar }) {
  const [arquivo, setArquivo] = useState(null);
  const [nomeAba, setNomeAba] = useState('');
  const [linhaCabecalho, setLinhaCabecalho] =
    useState(1);

  const [aba, setAba] = useState(null);
  const [mapa, setMapa] = useState({});

  const [processamento, setProcessamento] =
    useState(null);

  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');

  const [pagina, setPagina] = useState(0);

  const [filtroBanco, setFiltroBanco] =
    useState('todos');

  const [atribuicoes, setAtribuicoes] =
    useState({});

  const [contasSelecionadas, setContasSelecionadas] =
    useState({});

  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const inputRef = useRef(null);
  const processandoRef = useRef(false);

  function invalidarProcessamento() {
    setProcessamento(null);
    setAtribuicoes({});
    setContasSelecionadas({});
    setPagina(0);
    setFiltroBanco('todos');
  }

  function configurarAba(
    arquivoAtual,
    selecionada,
    linha
  ) {
    const resultado = analisarAba(
      arquivoAtual,
      selecionada,
      linha
    );

    setNomeAba(selecionada);
    setLinhaCabecalho(linha);
    setAba(resultado);
    setMapa(resultado.mapa);

    invalidarProcessamento();
  }

  async function selecionarArquivo(file) {
    if (!file || processandoRef.current) return;

    processandoRef.current = true;

    setOcupado(true);
    setErro('');
    setArquivo(null);
    setAba(null);

    invalidarProcessamento();

    try {
      const resultado = await lerArquivoXlsx(file);

      const selecionada =
        resultado.abas.find(
          nome => nome.toLowerCase() === 'import'
        ) ??
        resultado.abas.find(
          nome =>
            nome.toLowerCase() === 'exportexcelr18'
        ) ??
        resultado.abas[0];

      configurarAba(
        resultado,
        selecionada,
        1
      );

      setArquivo(resultado);
    } catch (error) {
      setErro(error.message);
    } finally {
      setOcupado(false);
      processandoRef.current = false;

      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  }

  function trocarAba(nome) {
    setErro('');

    try {
      configurarAba(
        arquivo,
        nome,
        1
      );
    } catch (error) {
      setErro(error.message);
    }
  }

  function aplicarCabecalho() {
    setErro('');

    try {
      configurarAba(
        arquivo,
        nomeAba,
        Number(linhaCabecalho)
      );
    } catch (error) {
      setErro(error.message);
    }
  }

  function alterarMapa(campo, valor) {
    setMapa(atual => {
      const novo = { ...atual };

      if (valor === '') {
        delete novo[campo];
      } else {
        novo[campo] = Number(valor);
      }

      return novo;
    });

    invalidarProcessamento();
  }

  async function processar() {
    if (processandoRef.current) return;

    processandoRef.current = true;

    setOcupado(true);
    setErro('');

    invalidarProcessamento();

    try {
      // Permite que o navegador apresente o estado
      // de processamento antes da leitura das linhas.

      await new Promise(resolve =>
        setTimeout(resolve, 0)
      );

      const resultado = processarTitulos({
        arquivo,
        aba,
        mapa,
        instituicoes: dados.instituicoes,
      });

      setProcessamento(resultado);

      setInicio(
        resultado.periodo_detectado.inicio ?? ''
      );

      setFim(
        resultado.periodo_detectado.fim ?? ''
      );
    } catch (error) {
      setErro(error.message);
    } finally {
      setOcupado(false);
      processandoRef.current = false;
    }
  }

  function chaveBanco(item) {
    return JSON.stringify([
      item.nome_banco_origem,
      item.codigo_banco_origem,
    ]);
  }

  const processamentoRevisado = useMemo(() => {
    if (!processamento) return null;

    return {
      ...processamento,

      registros: processamento.registros.map(
        item => {
          const instituicaoId =
            atribuicoes[chaveBanco(item)] ??
            item.instituicao_id;

          return {
            ...item,

            instituicao_id:
              instituicaoId || null,

            conta_bancaria_id:
              contasSelecionadas[instituicaoId] ||
              null,
          };
        }
      ),
    };
  }, [
    processamento,
    atribuicoes,
    contasSelecionadas,
  ]);

  const resumo = useMemo(() => {
    if (
      !processamentoRevisado ||
      !inicio ||
      !fim ||
      inicio > fim
    ) {
      return null;
    }

    try {
      return resumirTitulos(
        processamentoRevisado,
        inicio,
        fim
      );
    } catch {
      return null;
    }
  }, [
    processamentoRevisado,
    inicio,
    fim,
  ]);

  const bancosPendentes = useMemo(() => {
    const grupos = new Map();

    for (const item of resumo?.registros ?? []) {
      if (item.instituicao_id) continue;

      const chave = chaveBanco(item);

      const grupo = grupos.get(chave) ?? {
        chave,
        nome: item.nome_banco_origem,
        codigo: item.codigo_banco_origem,
        quantidade: 0,
      };

      grupo.quantidade += 1;
      grupos.set(chave, grupo);
    }

    return Array.from(grupos.values());
  }, [resumo]);

  const registrosFiltrados =
    (resumo?.registros ?? []).filter(
      item =>
        filtroBanco === 'todos' ||
        (
          filtroBanco === 'pendente'
            ? !item.instituicao_id
            : item.instituicao_id === filtroBanco
        )
    );

  const totalPaginas = Math.max(
    1,
    Math.ceil(
      registrosFiltrados.length / TAMANHO_PAGINA
    )
  );

  const paginaAtual = Math.min(
    pagina,
    totalPaginas - 1
  );

  const visiveis = registrosFiltrados.slice(
    paginaAtual * TAMANHO_PAGINA,
    (paginaAtual + 1) * TAMANHO_PAGINA
  );

  const bancosAtivos =
    dados.instituicoes.filter(item => item.ativo);

  function nomeBanco(id) {
    return dados.instituicoes.find(
      item => item.id === id
    )?.nome || 'Não identificado';
  }

  const faltantes = CAMPOS_TITULOS.filter(
    item =>
      item.obrigatorio &&
      !Number.isInteger(mapa[item.id])
  );

  const contasPendentes =
    resumo?.registros.filter(
      item =>
        item.instituicao_id &&
        !item.conta_bancaria_id
    ).length ?? 0;

  return (
    <div className="space-y-5">

      <Painel
        titulo="Importar títulos pagos"
        descricao="Leitura, mapeamento e validação de planilhas XLSX."
      >
        <div className="space-y-4">
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();

              if (!ocupado) {
                selecionarArquivo(
                  e.dataTransfer.files[0]
                );
              }
            }}
            className="rounded-xl border-2 border-dashed bg-gray-50 p-8 text-center"
          >
            {ocupado ? (
              <LoaderCircle
                size={38}
                className="mx-auto mb-4 animate-spin text-secondary"
              />
            ) : (
              <UploadCloud
                size={38}
                className="mx-auto mb-4 text-secondary"
              />
            )}

            <p className="font-bold text-primary">
              Selecione ou arraste uma planilha XLSX
            </p>

            <p className="mt-2 text-xs text-gray-500">
              Limite de 20 MB por arquivo
            </p>

            <input
              ref={inputRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              disabled={ocupado}
              onChange={e => selecionarArquivo(
                e.target.files[0]
              )}
            />

            <button
              type="button"
              disabled={ocupado}
              onClick={() => inputRef.current?.click()}
              className="mt-4 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              Selecionar arquivo
            </button>
          </div>

          {arquivo && (
            <div className="rounded-lg border p-4">
              <div className="flex items-center gap-3">
                <FileSpreadsheet
                  size={25}
                  className="shrink-0 text-green-700"
                />

                <div className="min-w-0 flex-1">
                  <p className="break-all text-sm font-bold">
                    {arquivo.nome_arquivo}
                  </p>

                  <p className="text-xs text-gray-500">
                    {(arquivo.tamanho_bytes / 1024).toFixed(1)} KB
                    {' · '}
                    {arquivo.abas.length} aba(s)
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Remover arquivo"
                  disabled={ocupado}
                  onClick={() => {
                    setArquivo(null);
                    setAba(null);
                    setErro('');
                    invalidarProcessamento();
                  }}
                  className="rounded-lg p-2 hover:bg-gray-100"
                >
                  <X size={19} />
                </button>
              </div>

              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-secondary">
                  Identificação SHA-256
                </summary>

                <p className="mt-2 break-all font-mono text-xs">
                  {arquivo.hash_sha256}
                </p>
              </details>
            </div>
          )}

          {arquivo && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo titulo="Aba da planilha">
                <select
                  className={classeCampo}
                  value={nomeAba}
                  disabled={ocupado}
                  onChange={e => trocarAba(e.target.value)}
                >
                  {arquivo.abas.map(nome => (
                    <option key={nome} value={nome}>
                      {nome}
                    </option>
                  ))}
                </select>
              </Campo>

              <Campo titulo="Linha do cabeçalho">
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    disabled={ocupado}
                    className={classeCampo}
                    value={linhaCabecalho}
                    onChange={e => setLinhaCabecalho(
                      e.target.value
                    )}
                  />

                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={aplicarCabecalho}
                    className="mt-1 rounded-lg border px-3 py-2.5 text-xs font-semibold"
                  >
                    Aplicar
                  </button>
                </div>
              </Campo>
            </div>
          )}
        </div>
      </Painel>

      {erro && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {erro}
        </div>
      )}

      {aba && (
        <Painel
          titulo="Mapeamento de colunas"
          descricao={
            `Layout identificado: ${aba.layout}`
          }
        >
          <div className="space-y-3">
            {CAMPOS_TITULOS.map(campo => (
              <div
                key={campo.id}
                className="grid items-center gap-2 sm:grid-cols-2"
              >
                <label
                  htmlFor={`mapa-${campo.id}`}
                  className="text-sm font-semibold text-gray-700"
                >
                  {campo.nome}

                  {campo.obrigatorio && (
                    <span className="ml-1 text-red-500">
                      *
                    </span>
                  )}
                </label>

                <select
                  id={`mapa-${campo.id}`}
                  disabled={ocupado}
                  className={classeCampo}
                  value={mapa[campo.id] ?? ''}
                  onChange={e => alterarMapa(
                    campo.id,
                    e.target.value
                  )}
                >
                  <option value="">
                    Não mapeado
                  </option>

                  {aba.cabecalhos.map((nome, i) => (
                    <option
                      key={i}
                      value={i}
                    >
                      {i + 1} — {nome || '(Sem título)'}
                    </option>
                  ))}
                </select>
              </div>
            ))}

            {faltantes.length > 0 ? (
              <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                Campos obrigatórios pendentes: {
                  faltantes.map(c => c.nome).join(', ')
                }
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700">
                <CheckCircle2 size={18} />
                Campos obrigatórios mapeados.
              </div>
            )}

            <button
              type="button"
              disabled={
                ocupado || faltantes.length > 0
              }
              onClick={processar}
              className="w-full rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white disabled:opacity-40 sm:w-auto"
            >
              {ocupado
                ? 'Processando...'
                : 'Processar e visualizar títulos'}
            </button>
          </div>
        </Painel>
      )}

      {processamento && (
        <Painel
          titulo="Período de pagamento"
          descricao="A filtragem utiliza a data efetiva de pagamento."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo titulo="Data inicial">
              <input
                type="date"
                className={classeCampo}
                value={inicio}
                onChange={e => {
                  setInicio(e.target.value);
                  setPagina(0);
                }}
              />
            </Campo>

            <Campo titulo="Data final">
              <input
                type="date"
                min={inicio || undefined}
                className={classeCampo}
                value={fim}
                onChange={e => {
                  setFim(e.target.value);
                  setPagina(0);
                }}
              />
            </Campo>
          </div>

          {!resumo && (
            <p className="mt-3 text-sm text-red-700">
              Período inválido ou sem datas válidas.
            </p>
          )}
        </Painel>
      )}

      {resumo && (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              ['Total pago', moeda(resumo.total_pago_centavos)],
              ['Títulos no período', resumo.quantidade_no_periodo],
              ['Fora do período', resumo.quantidade_fora_periodo],
              ['Rejeitados', resumo.quantidade_rejeitados],
              ['Banco pendente', resumo.quantidade_banco_pendente],
              ['Conta não atribuída', contasPendentes],
            ].map(([titulo, valor]) => (
              <Indicador
                key={titulo}
                titulo={titulo}
                valor={
                  typeof valor === 'number'
                    ? valor.toLocaleString('pt-BR')
                    : valor
                }
              />
            ))}
          </div>

          {bancosPendentes.length > 0 && (
            <Painel
              titulo="Identificação bancária pendente"
              descricao="Revise os nomes e códigos não reconhecidos."
            >
              <div className="space-y-3">
                {bancosPendentes.map(grupo => (
                  <div
                    key={grupo.chave}
                    className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 sm:grid-cols-2"
                  >
                    <div>
                      <p className="font-semibold text-amber-900">
                        {grupo.nome || '(Banco não informado)'}
                      </p>

                      <p className="mt-1 text-xs text-amber-800">
                        Código: {grupo.codigo || '—'}
                        {' · '}
                        {grupo.quantidade} título(s)
                      </p>
                    </div>

                    <select
                      aria-label="Atribuir instituição bancária"
                      className={classeCampo}
                      value=""
                      onChange={e => {
                        const id = e.target.value;

                        if (!id) return;

                        setAtribuicoes(atual => ({
                          ...atual,
                          [grupo.chave]: id,
                        }));

                        setPagina(0);
                      }}
                    >
                      <option value="">
                        Identificar banco
                      </option>

                      {bancosAtivos.map(banco => (
                        <option
                          key={banco.id}
                          value={banco.id}
                        >
                          {banco.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </Painel>
          )}

          <Painel
            titulo="Resumo por instituição"
            descricao="A atribuição de conta é opcional nesta prévia. Não atribua uma conta quando houver dúvida."
          >
            {Object.keys(atribuicoes).length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAtribuicoes({});
                  setPagina(0);
                }}
                className="mb-4 rounded-lg border px-3 py-2 text-xs font-semibold text-primary"
              >
                Desfazer identificações manuais
              </button>
            )}

            <div className="space-y-3">
              {resumo.por_banco.map(grupo => {
                const id = grupo.instituicao_id;

                const contas =
                  dados.contas_bancarias.filter(
                    item =>
                      item.ativo &&
                      item.instituicao_id === id
                  );

                return (
                  <article
                    key={id || 'pendente'}
                    className="rounded-lg border p-4"
                  >
                    <div className="flex flex-wrap justify-between gap-3">
                      <div>
                        <p className="font-bold text-primary">
                          {nomeBanco(id)}
                        </p>

                        <p className="mt-1 text-xs text-gray-500">
                          {grupo.quantidade} título(s)
                        </p>
                      </div>

                      <p className="font-bold tabular-nums">
                        {moeda(grupo.total_centavos)}
                      </p>
                    </div>

                    {id && (
                      <div className="mt-3">
                        <Campo titulo="Conta bancária">
                          <select
                            className={classeCampo}
                            value={
                              contasSelecionadas[id] ?? ''
                            }
                            onChange={e =>
                              setContasSelecionadas(
                                atual => ({
                                  ...atual,
                                  [id]: e.target.value,
                                })
                              )
                            }
                          >
                            <option value="">
                              Não atribuir conta
                            </option>

                            {contas.map(conta => (
                              <option
                                key={conta.id}
                                value={conta.id}
                              >
                                {conta.identificacao}
                              </option>
                            ))}
                          </select>
                        </Campo>

                        <p className="mt-2 text-xs text-gray-500">
                          A conta selecionada será atribuída
                          a todos os títulos desta instituição.
                        </p>

                        {contas.length > 1 && (
                          <p className="mt-2 text-xs text-amber-700">
                            Existem múltiplas contas.
                            Mantenha sem atribuição se os
                            pagamentos estiverem distribuídos.
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </Painel>

          <Painel
            titulo="Pré-visualização dos títulos"
            descricao="Nenhum lançamento foi gravado no Supabase."
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-500">
                {registrosFiltrados.length} título(s)
              </p>

              <select
                aria-label="Filtrar por banco"
                value={filtroBanco}
                onChange={e => {
                  setFiltroBanco(e.target.value);
                  setPagina(0);
                }}
                className="rounded-lg border px-3 py-2 text-sm"
              >
                <option value="todos">
                  Todos os bancos
                </option>

                <option value="pendente">
                  Banco pendente
                </option>

                {bancosAtivos.map(banco => (
                  <option
                    key={banco.id}
                    value={banco.id}
                  >
                    {banco.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600">
                  <tr>
                    <th className="p-3">Pagamento</th>
                    <th className="p-3">Fornecedor</th>
                    <th className="p-3">Nota fiscal</th>
                    <th className="p-3">Parcela</th>
                    <th className="p-3">Banco</th>
                    <th className="p-3 text-right">
                      Valor pago
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y">
                  {visiveis.map(item => (
                    <tr
                      key={item.numero_linha}
                      className="hover:bg-gray-50"
                    >
                      <td className="whitespace-nowrap p-3">
                        {dataBr(item.data_pagamento)}
                      </td>

                      <td className="min-w-[220px] p-3">
                        <p className="font-semibold">
                          {item.fornecedor_nome}
                        </p>

                        <p className="mt-1 text-gray-500">
                          {item.documento_fornecedor || '—'}
                        </p>
                      </td>

                      <td className="p-3">
                        {item.nota_fiscal || '—'}
                      </td>

                      <td className="p-3">
                        {item.parcela || '—'}
                      </td>

                      <td className="p-3">
                        {nomeBanco(item.instituicao_id)}
                      </td>

                      <td className="whitespace-nowrap p-3 text-right font-semibold tabular-nums">
                        {moeda(item.valor_pago_centavos)}
                      </td>
                    </tr>
                  ))}

                  {!visiveis.length && (
                    <tr>
                      <td
                        colSpan={6}
                        className="p-8 text-center text-gray-500"
                      >
                        Nenhum título neste filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={paginaAtual === 0}
                onClick={() =>
                  setPagina(paginaAtual - 1)
                }
                className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Anterior
              </button>

              <span className="text-xs text-gray-500">
                Página {paginaAtual + 1} de {totalPaginas}
              </span>

              <button
                type="button"
                disabled={
                  paginaAtual + 1 >= totalPaginas
                }
                onClick={() =>
                  setPagina(paginaAtual + 1)
                }
                className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs disabled:opacity-40"
              >
                Próxima
                <ChevronRight size={16} />
              </button>
            </div>
          </Painel>
        </>
      )}

      {processamento?.rejeitados.length > 0 && (
        <Painel titulo="Registros rejeitados">
          <div className="mb-3 flex items-center gap-2 text-sm text-red-700">
            <AlertTriangle size={18} />

            Existem linhas que precisam ser revisadas.
          </div>

          <div className="max-h-96 space-y-2 overflow-auto">
            {processamento.rejeitados.map(item => (
              <div
                key={item.numero_linha}
                className="rounded-lg border bg-red-50 p-3 text-sm"
              >
                <p className="font-semibold">
                  Linha {item.numero_linha}
                </p>

                <p className="mt-1 text-red-700">
                  {item.motivo}
                </p>
              </div>
            ))}
          </div>
        </Painel>
      )}


      {processamentoRevisado && (
        <ConfirmarImportacao
          key={JSON.stringify([
            arquivo.hash_sha256,
            aba.nomeAba,
            aba.linhaCabecalho,
            mapa,
            atribuicoes,
            contasSelecionadas,
            inicio,
            fim,
          ])}
          nomeArquivo={arquivo.nome_arquivo}
          periodo={`${dataBr(inicio)} a ${dataBr(fim)}`}
          quantidade={resumo?.quantidade_no_periodo ?? 0}
          bloqueios={[
            ...(!resumo?.quantidade_no_periodo
              ? ['Nenhum título válido no período.']
              : []),

            ...(processamento.rejeitados.length
              ? ['Existem registros rejeitados.']
              : []),

            ...(processamentoRevisado.registros.some(
              item => !item.instituicao_id
            )
              ? ['Existem instituições bancárias não identificadas no arquivo.']
              : []),

            ...(aba.layout === 'desconhecido'
              ? ['Layout não homologado para gravação.']
              : []),

            ...(!dados.permissoes.editar
              ? ['Usuário sem permissão de edição.']
              : []),
          ]}
          onImportar={() => importarXlsx({
            dados,
            arquivo,
            aba,
            mapa,
            processamento: processamentoRevisado,
            inicio,
            fim,
          })}
          onSuccess={mensagem => {
            setArquivo(null);
            setAba(null);
            invalidarProcessamento();
            recarregar?.(mensagem);
          }}
        />
      )}

    </div>
  );
}
