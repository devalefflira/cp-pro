import { useState } from 'react';

import {
  Landmark,
  FileSpreadsheet,
  FileCode,
  History,
} from 'lucide-react';

import ImportacaoOfx from './components/ImportacaoOfx';
import ImportacaoXlsx from './components/ImportacaoXlsx';
import Painel from './components/Painel';
import HistoricoImportacoes from './components/HistoricoImportacoes';
import EstadoModulo from './components/EstadoModulo';

const ABAS = [
  {
    id: 'ofx',
    titulo: 'Extratos bancários',
    icon: Landmark,
  },
  {
    id: 'xlsx',
    titulo: 'Títulos pagos',
    icon: FileSpreadsheet,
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

export default function ImportacaoTab({ dados, recarregar }) {
  const [aba, setAba] = useState('ofx');

  return (
    <div className="space-y-5">
      <nav
        aria-label="Tipos de importação"
        className="flex gap-1 overflow-x-auto rounded-lg border bg-white p-1 shadow-sm"
      >
        {ABAS.map(item => {
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={aba === item.id}
              onClick={() => setAba(item.id)}
              className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-3 text-sm font-semibold ${
                aba === item.id
                  ? 'bg-primary text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon size={18} />
              {item.titulo}
            </button>
          );
        })}
      </nav>

      {aba === 'ofx' && (
        dados.permissoes.editar ? (
          <ImportacaoOfx
            key={dados.empresa.id}
            dados={dados}
            recarregar={recarregar}
          />
        ) : (
          <EstadoModulo
            tipo="erro"
            titulo="Acesso somente para consulta"
            descricao="Você não possui permissão para iniciar importações."
          />
        )
      )}

      {aba === 'xlsx' && (
        dados.permissoes.editar ? (
          <ImportacaoXlsx
            key={dados.empresa.id}
            dados={dados}
            recarregar={recarregar}
          />
        ) : (
          <EstadoModulo
            tipo="erro"
            titulo="Acesso somente para consulta"
            descricao="Você não possui permissão para iniciar importações."
          />
        )
      )}

      {aba === 'historico' && (
        <HistoricoImportacoes
          key={dados.empresa.id}
          dados={dados}
        />
      )}

      {aba === 'layouts' && (
        <Painel
          titulo="Layouts cadastrados"
          descricao="Configurações de importação da empresa operacional."
        >
          <div className="space-y-3">
            {dados.layouts.map(item => (
              <article
                key={item.id}
                className="rounded-lg border p-4"
              >
                <h4 className="font-semibold text-primary">
                  {item.nome || item.codigo}
                </h4>

                <p className="mt-1 text-xs text-gray-500">
                  {item.codigo} · Versão {item.versao}
                </p>
              </article>
            ))}
          </div>
        </Painel>
      )}
    </div>
  );
}
