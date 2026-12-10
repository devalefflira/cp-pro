import {
  useEffect,
  useState,
} from 'react';

import {
  ListFilter,
  History,
  FileCode,
  Wallet,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';

import EstadoModulo from './EstadoModulo';
import StatusAtivo from './StatusAtivo';

import {
  consultarDadosInstituicao,
  mensagemErroConciliacao,
} from '../../../services/conciliacaoV2Service';

const ABAS = [
  {
    id: 'contas',
    titulo: 'Contas bancárias',
    icon: Wallet,
  },
  {
    id: 'descricoes',
    titulo: 'Descrições',
    icon: ListFilter,
  },
  {
    id: 'historico',
    titulo: 'Histórico',
    icon: History,
  },
  {
    id: 'layouts',
    titulo: 'Layouts',
    icon: FileCode,
  },
];

const LIMITE = 25;

function moeda(valor) {
  if (valor == null) return '—';

  return Number(valor).toLocaleString(
    'pt-BR',
    {
      style: 'currency',
      currency: 'BRL',
    }
  );
}

function dataBr(valor) {
  if (!valor) return '—';

  return String(valor)
    .slice(0, 10)
    .split('-')
    .reverse()
    .join('/');
}

function CampoInfo({ titulo, valor }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-500">
        {titulo}
      </p>
      <p className="mt-1 break-words text-sm font-medium text-gray-800">
        {valor ?? '—'}
      </p>
    </div>
  );
}

function Historico({ registros }) {
  return (
    <div className="space-y-3">
      {registros.map(item => {
        const arquivo = item.importacao;

        return (
          <article
            key={item.id}
            className="rounded-lg border bg-white p-4"
          >
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="break-all text-sm font-bold text-primary">
                  {arquivo?.nome_arquivo || 'Arquivo importado'}
                </h4>
                <p className="mt-1 text-xs text-gray-500">
                  {arquivo?.tipo_arquivo}
                  {' · '}
                  {dataBr(arquivo?.criado_em)}
                </p>
              </div>

              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-primary">
                {arquivo?.status_importacao || '—'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <CampoInfo
                titulo="Início do período"
                valor={dataBr(arquivo?.periodo_inicio)}
              />

              <CampoInfo
                titulo="Fim do período"
                valor={dataBr(arquivo?.periodo_fim)}
              />

              <CampoInfo
                titulo="Registros"
                valor={item.quantidade_registros}
              />

              <CampoInfo
                titulo="Validação"
                valor={item.status_validacao}
              />

              <CampoInfo
                titulo="Créditos"
                valor={moeda(item.total_creditos)}
              />

              <CampoInfo
                titulo="Débitos"
                valor={moeda(item.total_debitos)}
              />

              <CampoInfo
                titulo="Títulos pagos"
                valor={moeda(item.total_titulos_pagos)}
              />

              <CampoInfo
                titulo="Saldo final informado"
                valor={moeda(item.saldo_final)}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Descricoes({ registros }) {
  return (
    <div className="space-y-3">
      {registros.map(item => (
        <article
          key={item.id}
          className="rounded-lg border bg-white p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-primary">
              {item.nome ||
                item.descricao_padrao ||
                item.descricao ||
                item.codigo ||
                'Descrição cadastrada'}
            </span>

            {typeof item.ativo === 'boolean' && (
              <StatusAtivo ativo={item.ativo} />
            )}
          </div>

          <details className="mt-3">
            <summary className="cursor-pointer text-xs font-semibold text-secondary">
              Detalhes do cadastro
            </summary>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {Object.entries(item)
                .filter(([campo, valor]) =>
                  ![
                    'id',
                    'empresa_id',
                    'instituicao_id',
                    'criado_por',
                  ].includes(campo) &&
                  valor != null &&
                  typeof valor !== 'object'
                )
                .map(([campo, valor]) => (
                  <CampoInfo
                    key={campo}
                    titulo={campo.replaceAll('_', ' ')}
                    valor={String(valor)}
                  />
                ))}
            </div>
          </details>
        </article>
      ))}
    </div>
  );
}

function Layouts({ registros }) {
  if (!registros.length) {
    return (
      <EstadoModulo
        titulo="Nenhum layout específico cadastrado"
        descricao="Os layouts serão vinculados às instituições durante a configuração dos importadores."
      />
    );
  }

  return (
    <div className="space-y-3">
      {registros.map(layout => (
        <article
          key={layout.id}
          className="rounded-lg border bg-white p-4"
        >
          <div className="flex items-start gap-3">
            <FileCode
              size={22}
              className="shrink-0 text-secondary"
            />

            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-primary">
                {layout.nome || layout.codigo}
              </h4>

              <p className="mt-1 text-xs text-gray-500">
                {layout.codigo}
                {' · Versão '}
                {layout.versao}
              </p>
            </div>
          </div>

          <details className="mt-4 rounded-lg border">
            <summary className="cursor-pointer p-3 text-xs font-semibold text-primary">
              Consultar configuração do layout
            </summary>

            <pre className="max-h-80 overflow-auto border-t bg-gray-50 p-3 text-xs">
              {JSON.stringify(
                Object.fromEntries(
                  Object.entries(layout).filter(([chave]) =>
                    !['empresa_id', 'criado_por'].includes(chave)
                  )
                ),
                null,
                2
              )}
            </pre>
          </details>
        </article>
      ))}
    </div>
  );
}

function ConsultaBancaria({
  empresaId,
  instituicaoId,
  tipo,
}) {
  const [pagina, setPagina] = useState(0);
  const [tentativa, setTentativa] = useState(0);
  const [estado, setEstado] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;

    consultarDadosInstituicao({
      empresaId,
      instituicaoId,
      tipo,
      pagina,
      limite: LIMITE,
      signal: controller.signal,
    })
      .then(resultado => {
        if (ativo) {
          setEstado({
            pagina,
            tentativa,
            resultado,
            erro: null,
          });
        }
      })
      .catch(error => {
        if (ativo && !controller.signal.aborted) {
          setEstado({
            pagina,
            tentativa,
            resultado: null,
            erro: mensagemErroConciliacao(error),
          });
        }
      });

    return () => {
      ativo = false;
      controller.abort();
    };
  }, [
    empresaId,
    instituicaoId,
    tipo,
    pagina,
    tentativa,
  ]);

  const carregando =
    estado?.pagina !== pagina ||
    estado?.tentativa !== tentativa;

  function atualizar() {
    setTentativa(valor => valor + 1);
  }

  if (carregando) {
    return (
      <EstadoModulo
        tipo="carregando"
        titulo="Consultando registros bancários"
      />
    );
  }

  if (estado.erro) {
    return (
      <EstadoModulo
        tipo="erro"
        titulo="Não foi possível realizar a consulta"
        descricao={estado.erro}
        onRetry={atualizar}
      />
    );
  }

  const { registros, total } = estado.resultado;
  const paginas = Math.max(1, Math.ceil(total / LIMITE));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600">
          {total.toLocaleString('pt-BR')} registro(s)
        </p>

        <button
          type="button"
          onClick={atualizar}
          className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-xs font-semibold text-primary"
        >
          <RefreshCw size={14} />
          Atualizar
        </button>
      </div>

      {!registros.length ? (
        <EstadoModulo
          titulo={
            tipo === 'historico'
              ? 'Nenhuma importação registrada'
              : 'Nenhuma descrição cadastrada'
          }
          descricao={
            tipo === 'historico'
              ? 'O histórico será preenchido após as importações da nova conciliação.'
              : 'O dicionário será utilizado nas rotinas de classificação bancária.'
          }
        />
      ) : tipo === 'historico' ? (
        <Historico registros={registros} />
      ) : (
        <Descricoes registros={registros} />
      )}

      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={pagina === 0}
          onClick={() => setPagina(v => v - 1)}
          className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-xs font-medium disabled:opacity-40"
        >
          <ChevronLeft size={16} />
          Anterior
        </button>

        <p className="text-xs text-gray-500">
          Página {pagina + 1} de {paginas}
        </p>

        <button
          type="button"
          disabled={pagina + 1 >= paginas}
          onClick={() => setPagina(v => v + 1)}
          className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-xs font-medium disabled:opacity-40"
        >
          Próxima
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export default function DetalhesInstituicao({
  dados,
  banco,
  children,
}) {
  const [aba, setAba] = useState('contas');

  const layouts = dados.layouts.filter(
    layout => layout.instituicao_id === banco.id
  );

  return (
    <section className="space-y-4 border-t bg-gray-50 p-4">

      <nav
        aria-label={`Detalhes de ${banco.nome}`}
        className="flex gap-1 overflow-x-auto rounded-lg border bg-white p-1"
      >
        {ABAS.map(item => {
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={aba === item.id}
              onClick={() => setAba(item.id)}
              className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2.5 text-xs font-semibold ${
                aba === item.id
                  ? 'bg-primary text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon size={16} />
              {item.titulo}
            </button>
          );
        })}
      </nav>

      {aba === 'contas' && children}

      {aba === 'layouts' && (
        <Layouts registros={layouts} />
      )}

      {['descricoes', 'historico'].includes(aba) && (
        <ConsultaBancaria
          key={`${dados.empresa.id}:${banco.id}:${aba}`}
          empresaId={dados.empresa.id}
          instituicaoId={banco.id}
          tipo={aba}
        />
      )}

    </section>
  );
}
