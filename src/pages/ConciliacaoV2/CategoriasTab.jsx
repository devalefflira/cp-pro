import { useState } from 'react';

import {
  FolderTree,
  ListFilter,
  Workflow,
} from 'lucide-react';

import EstruturaCategorias
  from './components/EstruturaCategorias';

import RegrasClassificacao
  from './components/RegrasClassificacao';

const ABAS = [
  {
    id: 'estrutura',
    nome: 'Categorias e subcategorias',
    icon: FolderTree,
  },
  {
    id: 'descricoes',
    nome: 'Descrições padronizadas',
    icon: ListFilter,
  },
  {
    id: 'regras',
    nome: 'Regras de classificação',
    icon: Workflow,
  },
];

export default function CategoriasTab(props) {
  const [aba, setAba] = useState('estrutura');

  return (
    <div className="space-y-5">
      <nav
        aria-label="Gerenciamento de classificações"
        className="flex gap-1 overflow-x-auto rounded-lg border bg-white p-1 shadow-sm"
      >
        {ABAS.map(item => {
          const Icon = item.icon;

          return (
            <button
              type="button"
              key={item.id}
              aria-pressed={aba === item.id}
              onClick={() => setAba(item.id)}
              className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-3 text-sm font-semibold ${
                aba === item.id
                  ? 'bg-primary text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icon size={17} />
              {item.nome}
            </button>
          );
        })}
      </nav>

      {aba === 'estrutura' ? (
        <EstruturaCategorias {...props} />
      ) : (
        <RegrasClassificacao
          key={aba}
          dados={props.dados}
          tipo={aba}
        />
      )}
    </div>
  );
}
