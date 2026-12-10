import { useEffect, useState } from 'react';

import {
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  FileText,
} from 'lucide-react';

import Painel from './Painel';
import EstadoModulo from './EstadoModulo';

import {
  consultarHistoricoImportacoes,
} from '../../../services/conciliacaoV2ImportacaoService';

function moeda(valor) {
  return Number(valor ?? 0).toLocaleString(
    'pt-BR',
    {
      style: 'currency',
      currency: 'BRL',
    }
  );
}

function dataBr(valor) {
  return valor
    ? valor.slice(0, 10).split('-').reverse().join('/')
    : '—';
}

const BOTAO =
  'inline-flex items-center gap-2 rounded-lg border ' +
  'bg-white px-3 py-2 text-xs font-semibold ' +
  'text-primary disabled:opacity-40';

export default function HistoricoImportacoes({ dados }) {
  const empresaId = dados.empresa.id;

  const [pagina, setPagina] = useState(0);
  const [revisao, setRevisao] = useState(0);
  const [estado, setEstado] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;

    consultarHistoricoImportacoes({
      empresaId,
      pagina,
      signal: controller.signal,
    })
      .then(resultado => {
        if (ativo) {
          setEstado({
            empresaId,
            pagina,
            revisao,
            resultado,
            erro: null,
          });
        }
      })
      .catch(error => {
        if (ativo && !controller.signal.aborted) {
          setEstado({
            empresaId,
            pagina,
            revisao,
            resultado: null,
            erro: error.message,
          });
        }
      });

    return () => {
      ativo = false;
      controller.abort();
    };
  }, [empresaId, pagina, revisao]);

  function atualizar() {
    setRevisao(v => v + 1);
  }

  const carregando =
    estado?.empresaId !== empresaId ||
    estado?.pagina !== pagina ||
    estado?.revisao !== revisao;

  if (carregando) {
    return (
      <EstadoModulo
        tipo="carregando"
        titulo="Consultando importações"
      />
    );
  }

  if (estado.erro) {
    return (
      <EstadoModulo
        tipo="erro"
        titulo="Falha na consulta do histórico"
        descricao={estado.erro}
        onRetry={atualizar}
      />
    );
  }

  const { registros, total, limite } = estado.resultado;
  const paginas = Math.max(1, Math.ceil(total / limite));

  return (
    <Painel
      titulo="Histórico de importações"
      descricao="Arquivos registrados na empresa operacional."
    >
      <div className="mb-4 flex items-center justify-between">
        <p className="text-sm text-gray-500">
          {total} importação(ões)
        </p>

        <button
          type="button"
          className={BOTAO}
          onClick={atualizar}
        >
          <RefreshCw size={15} />
          Atualizar
        </button>
      </div>

      {!registros.length && (
        <EstadoModulo
          titulo="Nenhuma importação registrada"
        />
      )}

      <div className="space-y-3">
        {registros.map(item => (
          <article
            key={item.id}
            className="rounded-xl border p-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              <FileText
                size={22}
                className="text-primary"
              />

              <div className="min-w-0 flex-1">
                <h4 className="break-all font-bold text-primary">
                  {item.nome_arquivo}
                </h4>

                <p className="mt-1 text-xs text-gray-500">
                  {item.tipo_arquivo === 'ofx'
                    ? 'Extrato bancário'
                    : 'Títulos pagos'}
                  {' · '}
                  {dataBr(item.criado_em)}
                </p>
              </div>

              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold">
                {item.status_importacao}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                [
                  'Período',
                  `${dataBr(item.periodo_inicio)} a ${dataBr(item.periodo_fim)}`,
                ],
                ['Importados', item.quantidade_importados],
                ['Fora do período', item.quantidade_fora_periodo],
                ['Alertas registrados', item.quantidade_alertas],
                ['Créditos', moeda(item.total_creditos)],
                ['Débitos', moeda(item.total_debitos)],
                ['Títulos pagos', moeda(item.total_titulos_pagos)],
              ].map(([titulo, valor]) => (
                <div key={titulo}>
                  <p className="text-xs text-gray-500">
                    {titulo}
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {valor}
                  </p>
                </div>
              ))}
            </div>

            <details className="mt-4">
              <summary className="cursor-pointer text-xs font-semibold text-secondary">
                Identificação do arquivo
              </summary>

              <p className="mt-2 break-all font-mono text-xs">
                SHA-256: {item.hash_sha256}
              </p>

              <p className="mt-1 break-all text-xs text-gray-500">
                ID: {item.id}
              </p>
            </details>
          </article>
        ))}
      </div>

      <div className="mt-5 flex items-center justify-between">
        <button
          type="button"
          className={BOTAO}
          disabled={pagina === 0}
          onClick={() => setPagina(v => v - 1)}
        >
          <ChevronLeft size={16} />
          Anterior
        </button>

        <p className="text-xs text-gray-500">
          Página {pagina + 1} de {paginas}
        </p>

        <button
          type="button"
          className={BOTAO}
          disabled={pagina + 1 >= paginas}
          onClick={() => setPagina(v => v + 1)}
        >
          Próxima
          <ChevronRight size={16} />
        </button>
      </div>
    </Painel>
  );
}
