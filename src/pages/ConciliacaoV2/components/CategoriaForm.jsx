import { useState } from 'react';

import FormularioBancario, {
  Campo,
  classeCampo,
} from './FormularioBancario';

import {
  salvarCategoria,
  salvarSubcategoria,
} from '../../../services/conciliacaoV2Service';

export default function CategoriaForm({
  tipo,
  dadosModulo,
  categoria,
  registro,
  onClose,
  onSuccess,
}) {
  const subcategoria = tipo === 'subcategoria';
  const editando = Boolean(registro);

  const modelos = subcategoria
    ? dadosModulo.subcategorias.filter(
        item =>
          item.ativo
      )
    : [];

  const [modeloId, setModeloId] = useState('');

  const [dados, setDados] = useState({
    codigo:
      registro?.codigo ??
      (subcategoria ? `${categoria.codigo}.` : ''),
    nome: registro?.nome ?? '',
    descricao: registro?.descricao ?? '',
    ordem: registro?.ordem ?? 0,
    ativo: registro?.ativo ?? true,
  });

  function alterar(campo, valor) {
    setDados(anterior => ({
      ...anterior,
      [campo]: valor,
    }));
  }

  async function salvar() {
    if (
      !subcategoria &&
      registro &&
      dados.codigo !== registro.codigo &&
      dadosModulo.subcategorias.some(
        item => item.categoria_id === registro.id
      )
    ) {
      throw new Error(
        'O código de uma categoria com subcategorias vinculadas não pode ser alterado.'
      );
    }

    if (
      !subcategoria &&
      registro &&
      !dados.ativo &&
      dadosModulo.subcategorias.some(
        item =>
          item.categoria_id === registro.id &&
          item.ativo
      )
    ) {
      throw new Error(
        'Inative as subcategorias antes de inativar a categoria.'
      );
    }

    if (
      subcategoria &&
      dados.ativo &&
      !categoria.ativo
    ) {
      throw new Error(
        'Não é possível ativar uma subcategoria de uma categoria inativa.'
      );
    }

    const empresaId = dadosModulo.empresa.id;

    if (subcategoria) {
      await salvarSubcategoria(
        empresaId,
        categoria,
        {
          ...dados,
          modelo: modelos.find(
            item => item.id === modeloId
          ),
        },
        registro
      );
    } else {
      await salvarCategoria(
        empresaId,
        dados,
        registro
      );
    }

    onSuccess(
      `${subcategoria ? 'Subcategoria' : 'Categoria'} salva com sucesso.`
    );
  }

  return (
    <FormularioBancario
      titulo={
        `${editando ? 'Editar' : 'Nova'} ${
          subcategoria ? 'subcategoria' : 'categoria'
        }`
      }
      descricao={
        subcategoria
          ? `${categoria.codigo} — ${categoria.nome}`
          : 'Organização das movimentações bancárias.'
      }
      onClose={onClose}
      onSubmit={salvar}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo titulo="Código" obrigatorio>
          <input
            required
            disabled={editando}
            className={classeCampo}
            maxLength={30}
            value={dados.codigo}
            onChange={e => alterar(
              'codigo', e.target.value
            )}
            placeholder={subcategoria ? '02.01' : '01'}
          />
        </Campo>

        <div className="sm:col-span-2">
          <Campo titulo="Nome" obrigatorio>
            <input
              required
              className={classeCampo}
              maxLength={150}
              value={dados.nome}
              onChange={e => alterar(
                'nome', e.target.value
              )}
            />
          </Campo>
        </div>
      </div>

      <Campo titulo="Descrição">
        <textarea
          rows={3}
          maxLength={1000}
          className={classeCampo}
          value={dados.descricao}
          onChange={e => alterar(
            'descricao', e.target.value
          )}
        />
      </Campo>

      <Campo titulo="Ordem de exibição" obrigatorio>
        <input
          required
          type="number"
          min={0}
          step={1}
          className={classeCampo}
          value={dados.ordem}
          onChange={e => alterar(
            'ordem', e.target.value
          )}
        />
      </Campo>

      {subcategoria && !editando && (
        <Campo titulo="Modelo de tratamento financeiro" obrigatorio>
          <select
            required
            className={classeCampo}
            value={modeloId}
            onChange={e => setModeloId(e.target.value)}
          >
            <option value="">
              Selecione uma subcategoria como modelo
            </option>

            {modelos.map(item => (
              <option key={item.id} value={item.id}>
                {item.codigo} — {item.nome} — {item.tratamento}
              </option>
            ))}
          </select>

          <p className="mt-2 text-xs text-gray-500">
            A natureza e o tratamento serão herdados
            do modelo selecionado. A conciliação
            automática começará desabilitada.
          </p>

          {!modelos.length && (
            <p className="mt-2 text-xs text-amber-700">
              Esta empresa ainda não possui um modelo
              de tratamento. A criação independente de
              tratamentos será disponibilizada na
              próxima entrega.
            </p>
          )}
        </Campo>
      )}

      {subcategoria && editando && (
        <div className="grid gap-3 rounded-lg border bg-gray-50 p-4 sm:grid-cols-2">
          <div>
            <p className="text-xs text-gray-500">
              Natureza
            </p>
            <p className="mt-1 text-sm font-semibold">
              {registro.natureza}
            </p>
          </div>

          <div>
            <p className="text-xs text-gray-500">
              Tratamento
            </p>
            <p className="mt-1 text-sm font-semibold">
              {registro.tratamento}
            </p>
          </div>
        </div>
      )}

      <label className="flex items-center gap-3 rounded-lg border p-3 text-sm font-medium">
        <input
          type="checkbox"
          checked={dados.ativo}
          className="h-4 w-4 accent-primary"
          onChange={e => alterar(
            'ativo', e.target.checked
          )}
        />

        Cadastro ativo
      </label>
    </FormularioBancario>
  );
}
