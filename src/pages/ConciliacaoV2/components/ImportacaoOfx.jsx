import {
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  UploadCloud,
  FileCheck2,
  AlertTriangle,
  LoaderCircle,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

import Painel from './Painel';
import ConfirmarImportacao from './ConfirmarImportacao';

import {
  importarOfx,
} from '../../../services/conciliacaoV2ImportacaoService';

import {
  Campo,
  classeCampo,
} from './FormularioBancario';

import {
  lerArquivoOfx,
  resumirExtrato,
  normalizarCodigoBanco,
} from '../parsers/ofxParser';

const PAGINA = 25;

function moeda(centavos) {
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
    : 'Não informado';
}

function limparConta(valor) {
  return String(valor ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function IndicadorFinanceiro({
  titulo,
  valor,
  cor = 'text-primary',
}) {
  return (
    <div className="rounded-xl border bg-white p-4">
      <p className="text-xs text-gray-500">
        {titulo}
      </p>

      <p className={`mt-2 break-words text-lg font-bold tabular-nums ${cor}`}>
        {valor}
      </p>
    </div>
  );
}

export default function ImportacaoOfx({ dados, recarregar }) {
  const [bancoId, setBancoId] = useState('');
  const [contaId, setContaId] = useState('');

  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');

  const [arquivo, setArquivo] = useState(null);
  const [indice, setIndice] = useState(0);
  const [pagina, setPagina] = useState(0);

  const [processando, setProcessando] = useState(false);
  const [erro, setErro] = useState('');

  const [filtro, setFiltro] = useState('todos');

  const inputRef = useRef(null);
  const leituraRef = useRef(false);

  const bancos = dados.instituicoes.filter(
    item => item.ativo
  );

  const banco = bancos.find(
    item => item.id === bancoId
  );

  const contas = dados.contas_bancarias.filter(
    item =>
      item.ativo &&
      item.instituicao_id === bancoId
  );

  const conta = contas.find(
    item => item.id === contaId
  );

  const extrato = arquivo?.extratos[indice];

  const resumo = useMemo(() => {
    if (
      !extrato ||
      !inicio ||
      !fim ||
      inicio > fim
    ) {
      return null;
    }

    try {
      return resumirExtrato(
        extrato,
        inicio,
        fim
      );
    } catch {
      return null;
    }
  }, [extrato, inicio, fim]);

  const alertas = [
    ...(extrato?.alertas ?? []),
  ];

  const bloqueios = [];
  const divergenciasAutorizaveis = [];

  if (extrato) {
    if (!banco || !conta) {
      bloqueios.push(
        'Selecione a instituição e a conta de destino.'
      );
    }

    if (
      banco &&
      extrato.codigo_banco !==
        normalizarCodigoBanco(banco.codigo_compe)
    ) {
      const outraInstituicao = dados.instituicoes.find(
        item =>
          item.id !== banco.id &&
          extrato.codigo_banco &&
          normalizarCodigoBanco(item.codigo_compe) ===
            extrato.codigo_banco
      );

      if (outraInstituicao) {
        bloqueios.push(
          `O código OFX identifica outra instituição: ${outraInstituicao.nome}.`
        );
      } else {
        divergenciasAutorizaveis.push(
          `Código bancário OFX: ${
            extrato.codigo_banco_original || 'Não informado'
          }. Código cadastrado: ${banco.codigo_compe}.`
        );
      }
    }

    if (extrato.moeda !== 'BRL') {
      bloqueios.push(
        'Moeda ausente ou diferente de BRL.'
      );
    }

    if (conta && extrato.conta_original) {
      const origem = limparConta(
        extrato.conta_original
      );

      const identificadores = [
        conta.numero_conta,

        `${conta.numero_conta ?? ''}${conta.conta_digito ?? ''}`,

        conta.identificador_ofx,
      ]
        .filter(Boolean)
        .map(limparConta);

      if (!identificadores.includes(origem)) {
        divergenciasAutorizaveis.push(
          'Identificador da conta OFX diverge do cadastro bancário.'
        );
      }
    }

    if (!extrato.conta_original) {
      divergenciasAutorizaveis.push(
          'O arquivo não identifica a conta bancária.'
        );
    }

    if (
      conta &&
      conta.agencia &&
      extrato.agencia_original
    ) {
      const agenciaArquivo = limparConta(
        extrato.agencia_original
      );

      const agencias = [
        conta.agencia,
        `${conta.agencia}${conta.agencia_digito ?? ''}`,
      ].map(limparConta);

      if (!agencias.includes(agenciaArquivo)) {
        divergenciasAutorizaveis.push(
          'Agência do arquivo diverge da conta cadastrada.'
        );
      }
    }

    if (extrato.rejeitados.length) {
      bloqueios.push(
        'Existem movimentações rejeitadas que precisam ser revisadas.'
      );
    }

    if (!resumo) {
      bloqueios.push(
        'Período inválido ou totais fora do limite seguro.'
      );
    } else if (!resumo.quantidade_no_periodo) {
      bloqueios.push(
        'Não há movimentações no período selecionado.'
      );
    }

    if (resumo?.registros.some(
      item => !item.descricao_original
    )) {
      bloqueios.push(
        'Existem movimentações sem descrição.'
      );
    }

    if (resumo?.quantidade_fora_periodo) {
      alertas.push(
        `${resumo.quantidade_fora_periodo} movimentação(ões) fora do período selecionado.`
      );
    }
  }

  const registros = (resumo?.registros ?? [])
    .filter(item =>
      filtro === 'todos' ||
      item.natureza === filtro
    );

  const totalPaginas = Math.max(
    1,
    Math.ceil(registros.length / PAGINA)
  );

  const visiveis = registros.slice(
    pagina * PAGINA,
    (pagina + 1) * PAGINA
  );

  function limpar() {
    setArquivo(null);
    setErro('');
    setIndice(0);
    setPagina(0);
    setFiltro('todos');

    if (inputRef.current) {
      inputRef.current.value = '';
    }
  }

  async function selecionarArquivo(file) {
    if (!file || leituraRef.current) return;

    leituraRef.current = true;

    setProcessando(true);
    setErro('');
    setArquivo(null);
    setPagina(0);
    setFiltro('todos');

    try {
      const resultado = await lerArquivoOfx(
        file
      );

      setArquivo(resultado);
      setIndice(0);

      const primeiro = resultado.extratos[0];

      setInicio(atual =>
        atual || primeiro.periodo_detectado.inicio || ''
      );

      setFim(atual =>
        atual || primeiro.periodo_detectado.fim || ''
      );
    } catch (error) {
      setErro(
        error.message ||
        'Não foi possível processar o arquivo.'
      );
    } finally {
      leituraRef.current = false;
      setProcessando(false);

      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  }

  function selecionarExtrato(valor) {
    const posicao = Number(valor);
    const selecionado = arquivo.extratos[posicao];

    setIndice(posicao);
    setPagina(0);

    setInicio(atual =>
      atual || selecionado.periodo_detectado.inicio || ''
    );

    setFim(atual =>
      atual || selecionado.periodo_detectado.fim || ''
    );
  }

  return (
    <div className="space-y-5">
      <Painel
        titulo="Importar extrato bancário"
        descricao="Leitura e validação prévia de arquivos OFX."
      >
        <div className="space-y-4">

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo titulo="Instituição bancária" obrigatorio>
              <select
                className={classeCampo}
                value={bancoId}
                disabled={processando}
                onChange={e => {
                  setBancoId(e.target.value);
                  setContaId('');
                }}
              >
                <option value="">
                  Selecione o banco
                </option>

                {bancos.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.codigo_compe} — {item.nome}
                  </option>
                ))}
              </select>
            </Campo>

            <Campo titulo="Conta bancária" obrigatorio>
              <select
                className={classeCampo}
                value={contaId}
                disabled={!bancoId || processando}
                onChange={e => setContaId(
                  e.target.value
                )}
              >
                <option value="">
                  Selecione a conta
                </option>

                {contas.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.identificacao}
                  </option>
                ))}
              </select>
            </Campo>
          </div>

          {bancoId && contas.length === 0 && (
            <p className="text-sm text-amber-700">
              Cadastre uma conta bancária ativa na aba Bancos.
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo titulo="Data inicial">
              <input
                type="date"
                className={classeCampo}
                value={inicio}
                disabled={processando}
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
                disabled={processando}
                onChange={e => {
                  setFim(e.target.value);
                  setPagina(0);
                }}
              />
            </Campo>
          </div>

          <div
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();

              if (!processando) {
                selecionarArquivo(
                  e.dataTransfer.files[0]
                );
              }
            }}
            className="rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 p-8 text-center"
          >
            {processando ? (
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

            <h4 className="font-bold text-primary">
              {processando
                ? 'Processando arquivo...'
                : 'Selecione ou arraste um extrato OFX'}
            </h4>

            <p className="mt-2 text-xs text-gray-500">
              Limite de 25 MB por arquivo
            </p>

            <input
              ref={inputRef}
              type="file"
              accept=".ofx"
              className="hidden"
              disabled={processando}
              onChange={e => selecionarArquivo(
                e.target.files[0]
              )}
            />

            <button
              type="button"
              disabled={processando}
              onClick={() => inputRef.current?.click()}
              className="mt-4 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white hover:bg-secondary disabled:opacity-50"
            >
              Selecionar arquivo
            </button>
          </div>

          {erro && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {erro}
            </div>
          )}

          {arquivo && (
            <div className="rounded-lg border bg-white p-4">
              <div className="flex items-center gap-3">
                <FileCheck2
                  size={25}
                  className="shrink-0 text-green-600"
                />

                <div className="min-w-0 flex-1">
                  <p className="break-all text-sm font-bold">
                    {arquivo.nome_arquivo}
                  </p>

                  <p className="text-xs text-gray-500">
                    {(arquivo.tamanho_bytes / 1024).toFixed(1)} KB
                    {' · '}
                    {arquivo.encoding}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={limpar}
                  aria-label="Remover arquivo"
                  className="rounded-lg p-2 hover:bg-gray-100"
                >
                  <X size={19} />
                </button>
              </div>

              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-secondary">
                  Identificação SHA-256 do arquivo
                </summary>

                <p className="mt-2 break-all font-mono text-xs">
                  {arquivo.hash_sha256}
                </p>
              </details>
            </div>
          )}

          {arquivo?.extratos.length > 1 && (
            <Campo titulo="Extrato encontrado no arquivo">
              <select
                className={classeCampo}
                value={indice}
                onChange={e => selecionarExtrato(
                  e.target.value
                )}
              >
                {arquivo.extratos.map((item, i) => (
                  <option key={i} value={i}>
                    {item.codigo_banco_original}
                    {' — '}
                    {item.conta_original}
                    {' — '}
                    {item.quantidade_total} registros
                  </option>
                ))}
              </select>
            </Campo>
          )}
        </div>
      </Painel>

      {extrato && (
        <Painel
          titulo="Identificação do extrato"
          descricao="Informações extraídas diretamente do arquivo."
        >
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              ['Código do banco', extrato.codigo_banco_original],
              ['Agência OFX', extrato.agencia_original],
              ['Conta OFX', extrato.conta_original],
              ['Moeda', extrato.moeda],

              [
                'Início declarado',
                dataBr(extrato.periodo_declarado.inicio)
              ],
              [
                'Fim declarado',
                dataBr(extrato.periodo_declarado.fim)
              ],
              [
                'Primeira movimentação',
                dataBr(extrato.periodo_detectado.inicio)
              ],
              [
                'Última movimentação',
                dataBr(extrato.periodo_detectado.fim)
              ],
            ].map(([titulo, valor]) => (
              <div key={titulo} className="min-w-0">
                <p className="text-xs text-gray-500">
                  {titulo}
                </p>

                <p className="mt-1 break-words text-sm font-semibold">
                  {valor || 'Não informado'}
                </p>
              </div>
            ))}
          </div>

          {extrato.saldo_final_informado && (
            <div className="mt-4 rounded-lg bg-gray-50 p-4">
              <p className="text-xs text-gray-500">
                Saldo informado pelo banco
              </p>

              <p className="mt-1 font-bold text-primary">
                {moeda(
                  extrato.saldo_final_informado.valor_centavos
                )}
              </p>

              <p className="mt-1 text-xs text-gray-500">
                Data de referência: {
                  dataBr(
                    extrato.saldo_final_informado.data
                  )
                }
              </p>
            </div>
          )}
        </Painel>
      )}

      {bloqueios.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4"
        >
          <h4 className="mb-2 font-bold text-red-800">
            Inconsistências impeditivas
          </h4>

          <ul className="list-disc space-y-1 pl-5 text-sm text-red-700">
            {bloqueios.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {alertas.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h4 className="mb-2 flex items-center gap-2 font-bold text-amber-800">
            <AlertTriangle size={18} />
            Alertas da importação
          </h4>

          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-800">
            {alertas.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {resumo && (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <IndicadorFinanceiro
              titulo="Créditos no período"
              valor={moeda(
                resumo.total_creditos_centavos
              )}
              cor="text-green-700"
            />

            <IndicadorFinanceiro
              titulo="Débitos no período"
              valor={moeda(
                resumo.total_debitos_centavos
              )}
              cor="text-red-700"
            />

            <IndicadorFinanceiro
              titulo="Movimento líquido"
              valor={moeda(
                resumo.movimento_liquido_centavos
              )}
            />

            <IndicadorFinanceiro
              titulo="Registros no período"
              valor={resumo.quantidade_no_periodo
                .toLocaleString('pt-BR')}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              ['Total do arquivo', resumo.quantidade_total],
              ['Fora do período', resumo.quantidade_fora_periodo],
              ['Rejeitados', resumo.quantidade_rejeitados],
              ['Informativos', resumo.quantidade_informativos],
            ].map(([titulo, valor]) => (
              <IndicadorFinanceiro
                key={titulo}
                titulo={titulo}
                valor={valor.toLocaleString('pt-BR')}
              />
            ))}
          </div>

          <Painel
            titulo="Pré-visualização das movimentações"
            descricao="Nenhum registro foi gravado no banco de dados."
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-500">
                {registros.length.toLocaleString('pt-BR')} registros
              </p>

              <select
                aria-label="Filtrar natureza"
                value={filtro}
                onChange={e => {
                  setFiltro(e.target.value);
                  setPagina(0);
                }}
                className="rounded-lg border bg-white px-3 py-2 text-sm"
              >
                <option value="todos">Todos</option>
                <option value="entrada">Créditos</option>
                <option value="saida">Débitos</option>
                <option value="informativo">Informativos</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 text-gray-600">
                  <tr>
                    <th className="p-3">Data</th>
                    <th className="p-3">Descrição</th>
                    <th className="p-3">FITID</th>
                    <th className="p-3 text-right">Valor</th>
                  </tr>
                </thead>

                <tbody className="divide-y">
                  {visiveis.map(item => (
                    <tr
                      key={`${item.bloco_extrato}:${item.indice_registro}`}
                      className="hover:bg-gray-50"
                    >
                      <td className="whitespace-nowrap p-3">
                        {dataBr(item.data_transacao)}
                      </td>

                      <td className="min-w-[220px] p-3">
                        {item.descricao_original || 'Sem descrição'}
                      </td>

                      <td className="p-3 text-xs text-gray-500">
                        {item.fitid || '—'}
                      </td>

                      <td className={`whitespace-nowrap p-3 text-right font-semibold tabular-nums ${
                        item.valor_centavos < 0
                          ? 'text-red-700'
                          : 'text-green-700'
                      }`}>
                        {moeda(item.valor_centavos)}
                      </td>
                    </tr>
                  ))}

                  {!visiveis.length && (
                    <tr>
                      <td
                        colSpan={4}
                        className="p-8 text-center text-gray-500"
                      >
                        Nenhuma movimentação neste filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={pagina === 0}
                onClick={() => setPagina(v => v - 1)}
                className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Anterior
              </button>

              <span className="text-xs text-gray-500">
                Página {pagina + 1} de {totalPaginas}
              </span>

              <button
                type="button"
                disabled={pagina + 1 >= totalPaginas}
                onClick={() => setPagina(v => v + 1)}
                className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs disabled:opacity-40"
              >
                Próxima
                <ChevronRight size={16} />
              </button>
            </div>
          </Painel>
        </>
      )}

      {extrato?.rejeitados.length > 0 && (
        <Painel titulo="Movimentações rejeitadas">
          <div className="max-h-80 space-y-2 overflow-auto">
            {extrato.rejeitados.map(item => (
              <div
                key={item.indice_registro}
                className="rounded-lg border p-3 text-sm"
              >
                <p className="font-semibold">
                  Registro {item.indice_registro}
                </p>
                <p className="text-red-700">
                  {item.motivo}
                </p>
              </div>
            ))}
          </div>
        </Painel>
      )}


      {arquivo && extrato && (
        <ConfirmarImportacao
          key={JSON.stringify([
            arquivo.hash_sha256,
            indice,
            bancoId,
            contaId,
            inicio,
            fim,
          ])}
          divergenciasAutorizaveis={
            divergenciasAutorizaveis
          }
          nomeArquivo={arquivo.nome_arquivo}
          periodo={`${dataBr(inicio)} a ${dataBr(fim)}`}
          quantidade={resumo?.quantidade_no_periodo ?? 0}
          bloqueios={[
            ...bloqueios,

            ...(arquivo.extratos.length !== 1
              ? ['Arquivos com múltiplas contas ainda não podem ser gravados.']
              : []),

            ...(!dados.permissoes.editar
              ? ['Usuário sem permissão de edição.']
              : []),
          ]}
          onImportar={autorizacao => importarOfx({
            autorizacao,
            divergenciasAutorizaveis,
            dados,
            arquivo,
            extrato,
            banco,
            conta,
            inicio,
            fim,
            bloqueios,
          })}
          onSuccess={mensagem => {
            limpar();
            recarregar?.(mensagem);
          }}
        />
      )}

    </div>
  );
}
