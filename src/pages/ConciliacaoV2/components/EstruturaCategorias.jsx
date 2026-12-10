import { useState } from 'react';

import {
  Folder,
  FolderTree,
  FolderOpen,
  Plus,
  Pencil,
  Search,
  ChevronDown,
  LockKeyhole,
  CornerDownRight,
  ShieldCheck,
} from 'lucide-react';

import Painel from './Painel';
import Indicador from './Indicador';
import StatusAtivo from './StatusAtivo';
import EstadoModulo from './EstadoModulo';
import CategoriaForm from './CategoriaForm';

const BOTAO =
  'inline-flex items-center justify-center gap-2 ' +
  'rounded-lg border bg-white px-3 py-2 text-xs ' +
  'font-semibold text-primary hover:bg-blue-50';

function normalizar(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export default function EstruturaCategorias({
  dados,
  recarregar,
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [abertos, setAbertos] = useState({});
  const [formulario, setFormulario] = useState(null);

  const {
    categorias,
    subcategorias,
    indicadores,
  } = dados;

  const podeEditar =
    dados.permissoes.editar === true;

  const termo = normalizar(busca.trim());

  function corresponde(item) {
    return normalizar([
      item.codigo,
      item.nome,
      item.descricao,
    ].join(' ')).includes(termo);
  }

  function correspondeStatus(item) {
    return (
      filtro === 'todos' ||
      (filtro === 'ativos' && item.ativo) ||
      (filtro === 'inativos' && !item.ativo)
    );
  }

  const estrutura = categorias
    .map(categoria => {
      const filhos = subcategorias.filter(
        item => item.categoria_id === categoria.id
      );

      const categoriaCorresponde =
        corresponde(categoria) &&
        correspondeStatus(categoria);

      const filhosVisiveis = filhos.filter(
        item =>
          correspondeStatus(item) &&
          (
            !termo ||
            corresponde(categoria) ||
            corresponde(item)
          )
      );

      return {
        categoria,
        filhos,
        filhosVisiveis,
        visivel:
          categoriaCorresponde ||
          filhosVisiveis.length > 0,
      };
    })
    .filter(item => item.visivel);

  function concluir(mensagem) {
    setFormulario(null);
    recarregar(mensagem);
  }

  function alternar(id, expandido) {
    setAbertos(anterior => ({
      ...anterior,
      [id]: !expandido,
    }));
  }

  return (
    <div className="space-y-5">

      <div className="grid gap-3 sm:grid-cols-2">
        <Indicador
          titulo="Categorias ativas"
          valor={indicadores.categorias_ativas}
          icon={Folder}
        />

        <Indicador
          titulo="Subcategorias ativas"
          valor={indicadores.subcategorias_ativas}
          icon={FolderTree}
        />
      </div>

      {!podeEditar && (
        <div className="flex items-center gap-2 rounded-lg border bg-white p-3 text-sm text-gray-600">
          <LockKeyhole size={17} />
          Você possui acesso somente para consulta.
        </div>
      )}

      <Painel
        titulo="Categorias e subcategorias"
        descricao="Organize a classificação das movimentações bancárias."
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-0 flex-1">
            <Search
              size={18}
              className="absolute left-3 top-3 text-gray-400"
            />

            <input
              type="search"
              aria-label="Pesquisar categorias"
              className="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm"
              placeholder="Pesquisar código ou descrição..."
              value={busca}
              onChange={e => setBusca(e.target.value)}
            />
          </div>

          <select
            aria-label="Filtrar situação"
            value={filtro}
            onChange={e => setFiltro(e.target.value)}
            className="rounded-lg border bg-white px-3 py-2.5 text-sm"
          >
            <option value="todos">Todos os cadastros</option>
            <option value="ativos">Somente ativos</option>
            <option value="inativos">Somente inativos</option>
          </select>

          {podeEditar && (
            <button
              type="button"
              onClick={() => setFormulario({
                tipo: 'categoria',
                registro: null,
              })}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-secondary"
            >
              <Plus size={17} />
              Nova categoria
            </button>
          )}
        </div>

        {!estrutura.length && (
          <EstadoModulo
            titulo="Nenhuma categoria encontrada"
            descricao="Verifique os filtros da pesquisa."
          />
        )}

        <div className="space-y-3">
          {estrutura.map(({
            categoria,
            filhos,
            filhosVisiveis,
          }) => {
            const expandido =
              abertos[categoria.id] ??
              Boolean(termo);

            const Icon =
              expandido ? FolderOpen : Folder;

            return (
              <article
                key={categoria.id}
                className="overflow-hidden rounded-xl border border-gray-200"
              >
                <div className="flex flex-wrap items-center gap-3 p-4">
                  <button
                    type="button"
                    aria-label={
                      `${expandido ? 'Recolher' : 'Expandir'} ${categoria.nome}`
                    }
                    aria-expanded={expandido}
                    onClick={() => alternar(
                      categoria.id,
                      expandido
                    )}
                    className="rounded-lg bg-background p-3 text-primary"
                  >
                    <Icon size={22} />
                  </button>

                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-primary">
                      {categoria.codigo}
                      {' — '}
                      {categoria.nome}
                    </h4>

                    <p className="mt-1 text-xs text-gray-500">
                      {filhos.length} subcategoria(s)
                      {' · Ordem '}
                      {categoria.ordem}
                    </p>

                    {categoria.descricao && (
                      <p className="mt-1 text-xs text-gray-500">
                        {categoria.descricao}
                      </p>
                    )}
                  </div>

                  <StatusAtivo ativo={categoria.ativo} />

                  <div className="flex flex-wrap gap-2">
                    {podeEditar && (
                      <>
                        <button
                          type="button"
                          className={BOTAO}
                          onClick={() => setFormulario({
                            tipo: 'categoria',
                            registro: categoria,
                          })}
                        >
                          <Pencil size={14} />
                          Editar
                        </button>

                        <button
                          type="button"
                          disabled={!categoria.ativo}
                          className={`${BOTAO} disabled:opacity-40`}
                          onClick={() => setFormulario({
                            tipo: 'subcategoria',
                            categoria,
                            registro: null,
                          })}
                        >
                          <Plus size={15} />
                          Subcategoria
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      aria-label="Exibir subcategorias"
                      aria-expanded={expandido}
                      className={BOTAO}
                      onClick={() => alternar(
                        categoria.id,
                        expandido
                      )}
                    >
                      <ChevronDown
                        size={16}
                        className={
                          expandido ? 'rotate-180' : ''
                        }
                      />
                    </button>
                  </div>
                </div>

                {expandido && (
                  <div className="space-y-2 border-t bg-gray-50 p-4">
                    {!filhosVisiveis.length && (
                      <p className="py-3 text-center text-sm text-gray-500">
                        Nenhuma subcategoria neste filtro.
                      </p>
                    )}

                    {filhosVisiveis.map(sub => (
                      <div
                        key={sub.id}
                        className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3"
                      >
                        <CornerDownRight
                          size={17}
                          className="shrink-0 text-secondary"
                        />

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-gray-800">
                            {sub.codigo}
                            {' — '}
                            {sub.nome}
                          </p>

                          <p className="mt-1 text-xs text-gray-500">
                            {sub.natureza}
                            {' · '}
                            {sub.tratamento.replaceAll('_', ' ')}
                          </p>

                          {sub.permite_conciliacao_automatica && (
                            <p className="mt-1 flex items-center gap-1 text-xs text-blue-700">
                              <ShieldCheck size={13} />
                              Elegível para motor de correspondência
                            </p>
                          )}
                        </div>

                        <StatusAtivo ativo={sub.ativo} />

                        {podeEditar && (
                          <button
                            type="button"
                            className={BOTAO}
                            onClick={() => setFormulario({
                              tipo: 'subcategoria',
                              categoria,
                              registro: sub,
                            })}
                          >
                            <Pencil size={14} />
                            Editar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </Painel>

      {formulario && (
        <CategoriaForm
          tipo={formulario.tipo}
          dadosModulo={dados}
          categoria={formulario.categoria}
          registro={formulario.registro}
          onClose={() => setFormulario(null)}
          onSuccess={concluir}
        />
      )}

    </div>
  );
}
