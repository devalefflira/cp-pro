import { useState } from 'react';

import FormularioBancario, {
  Campo,
  classeCampo,
} from './FormularioBancario';

import {
  editarInstituicao,
} from '../../../services/conciliacaoV2Service';

export default function InstituicaoForm({
  instituicao,
  onClose,
  onSuccess,
}) {
  const [dados, setDados] = useState({
    codigo_compe: instituicao.codigo_compe ?? '',
    nome: instituicao.nome ?? '',
    ativo: instituicao.ativo === true,
  });

  function alterar(campo, valor) {
    setDados(anterior => ({
      ...anterior,
      [campo]: valor,
    }));
  }

  async function salvar() {
    if (!/^[0-9]{3}$/.test(dados.codigo_compe)) {
      throw new Error(
        'O código bancário deve conter três dígitos.'
      );
    }

    if (!dados.nome.trim()) {
      throw new Error('Informe o nome do banco.');
    }

    await editarInstituicao(instituicao, dados);

    onSuccess('Instituição atualizada com sucesso.');
  }

  return (
    <FormularioBancario
      titulo="Editar instituição bancária"
      descricao="Os dados serão atualizados na empresa operacional."
      onClose={onClose}
      onSubmit={salvar}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo titulo="Código do banco" obrigatorio>
          <input
            required
            inputMode="numeric"
            maxLength={3}
            pattern="[0-9]{3}"
            className={classeCampo}
            value={dados.codigo_compe}
            onChange={evento => alterar(
              'codigo_compe',
              evento.target.value
                .replace(/\D/g, '')
                .slice(0, 3)
            )}
          />
        </Campo>

        <div className="sm:col-span-2">
          <Campo titulo="Nome do banco" obrigatorio>
            <input
              required
              maxLength={150}
              className={classeCampo}
              value={dados.nome}
              onChange={evento => alterar(
                'nome',
                evento.target.value
              )}
            />
          </Campo>
        </div>
      </div>

      <label className="flex items-center gap-3 rounded-lg border p-3 text-sm font-medium">
        <input
          type="checkbox"
          checked={dados.ativo}
          className="h-4 w-4 accent-primary"
          onChange={evento => alterar(
            'ativo',
            evento.target.checked
          )}
        />

        Instituição ativa
      </label>

      <p className="text-xs text-gray-500">
        A alteração do código bancário poderá ser bloqueada
        quando houver movimentações financeiras vinculadas.
      </p>
    </FormularioBancario>
  );
}
