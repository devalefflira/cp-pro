import { useState } from 'react';

import FormularioBancario, {
  Campo,
  classeCampo,
} from './FormularioBancario';

import { TIPOS_CONTA } from '../constants/bancos';

import {
  normalizarDocumento,
  formatarDocumento,
  documentoValido,
} from '../utils/documentos';

import {
  salvarContaBancaria,
} from '../../../services/conciliacaoV2Service';

function criarEstadoInicial(conta, empresa) {
  const documento =
    conta?.documento_titular ??
    (conta ? '' : empresa?.cnpj ?? '');

  const tipo =
    conta?.tipo_documento_titular ||
    (
      conta &&
      String(documento).replace(/\D/g, '').length === 11
        ? 'CPF'
        : 'CNPJ'
    );

  return {
    agencia: conta?.agencia ?? '',
    agencia_digito: conta?.agencia_digito ?? '',
    numero_conta: conta?.numero_conta ?? '',
    conta_digito: conta?.conta_digito ?? '',
    tipo_conta: conta?.tipo_conta ?? 'corrente',
    identificacao: conta?.identificacao ?? '',
    titular:
      conta?.titular ??
      (conta ? '' : empresa?.razao_social ?? ''),
    tipo_documento_titular: tipo,
    documento_titular: normalizarDocumento(
      documento,
      tipo
    ),
    ativo: conta?.ativo ?? true,
  };
}

export default function ContaBancariaForm({
  instituicao,
  empresa,
  conta,
  onClose,
  onSuccess,
}) {
  const [dados, setDados] = useState(
    () => criarEstadoInicial(conta, empresa)
  );

  function alterar(campo, valor) {
    setDados(anterior => ({
      ...anterior,
      [campo]: valor,
    }));
  }

  async function salvar() {
    if (!dados.numero_conta.trim()) {
      throw new Error('Informe o número da conta.');
    }

    if (!dados.titular.trim()) {
      throw new Error('Informe o titular da conta.');
    }

    if (!documentoValido(
      dados.documento_titular,
      dados.tipo_documento_titular
    )) {
      throw new Error(
        `Formato de ${dados.tipo_documento_titular} inválido.`
      );
    }

    if (!TIPOS_CONTA.some(
      item => item.value === dados.tipo_conta
    )) {
      throw new Error('Tipo de conta inválido.');
    }

    await salvarContaBancaria(
      instituicao.id,
      {
        ...dados,
        documento_titular: normalizarDocumento(
          dados.documento_titular,
          dados.tipo_documento_titular
        ),
      },
      conta
    );

    onSuccess(
      conta
        ? 'Conta bancária atualizada com sucesso.'
        : 'Conta bancária cadastrada com sucesso.'
    );
  }

  return (
    <FormularioBancario
      titulo={
        conta
          ? 'Editar conta bancária'
          : 'Nova conta bancária'
      }
      descricao={instituicao.nome}
      onClose={onClose}
      onSubmit={salvar}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo titulo="Código do banco">
          <input
            disabled
            className={classeCampo}
            value={instituicao.codigo_compe ?? ''}
          />
        </Campo>

        <Campo titulo="Nome do banco">
          <input
            disabled
            className={classeCampo}
            value={instituicao.nome}
          />
        </Campo>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="col-span-2">
          <Campo titulo="Agência">
            <input
              className={classeCampo}
              value={dados.agencia}
              maxLength={30}
              onChange={evento => alterar(
                'agencia',
                evento.target.value
              )}
              placeholder="0000"
            />
          </Campo>
        </div>

        <Campo titulo="Dígito da agência">
          <input
            className={classeCampo}
            value={dados.agencia_digito}
            maxLength={5}
            onChange={evento => alterar(
              'agencia_digito',
              evento.target.value.toUpperCase()
            )}
            placeholder="Opcional"
          />
        </Campo>

        <div className="col-span-2">
          <Campo titulo="Número da conta" obrigatorio>
            <input
              required
              className={classeCampo}
              value={dados.numero_conta}
              maxLength={40}
              onChange={evento => alterar(
                'numero_conta',
                evento.target.value
              )}
              placeholder="000000"
            />
          </Campo>
        </div>

        <Campo titulo="Dígito da conta">
          <input
            className={classeCampo}
            value={dados.conta_digito}
            maxLength={5}
            onChange={evento => alterar(
              'conta_digito',
              evento.target.value.toUpperCase()
            )}
            placeholder="Opcional"
          />
        </Campo>
      </div>

      <Campo titulo="Tipo de conta" obrigatorio>
        <select
          required
          className={classeCampo}
          value={dados.tipo_conta}
          onChange={evento => alterar(
            'tipo_conta',
            evento.target.value
          )}
        >
          {TIPOS_CONTA.map(tipo => (
            <option
              key={tipo.value}
              value={tipo.value}
            >
              {tipo.label}
            </option>
          ))}
        </select>
      </Campo>

      <Campo titulo="Titular" obrigatorio>
        <input
          required
          maxLength={200}
          className={classeCampo}
          value={dados.titular}
          onChange={evento => alterar(
            'titular',
            evento.target.value
          )}
          placeholder="Nome ou razão social"
        />
      </Campo>

      <div className="grid gap-3 sm:grid-cols-3">
        <Campo titulo="Tipo de documento" obrigatorio>
          <select
            className={classeCampo}
            value={dados.tipo_documento_titular}
            onChange={evento => setDados(anterior => ({
              ...anterior,
              tipo_documento_titular: evento.target.value,
              documento_titular: '',
            }))}
          >
            <option value="CPF">CPF</option>
            <option value="CNPJ">CNPJ</option>
          </select>
        </Campo>

        <div className="sm:col-span-2">
          <Campo
            titulo={dados.tipo_documento_titular}
            obrigatorio
          >
            <input
              required
              inputMode={
                dados.tipo_documento_titular === 'CPF'
                  ? 'numeric'
                  : 'text'
              }
              autoComplete="off"
              className={classeCampo}
              value={formatarDocumento(
                dados.documento_titular,
                dados.tipo_documento_titular
              )}
              onChange={evento => alterar(
                'documento_titular',
                normalizarDocumento(
                  evento.target.value,
                  dados.tipo_documento_titular
                )
              )}
              placeholder={
                dados.tipo_documento_titular === 'CPF'
                  ? '000.000.000-00'
                  : '00.000.000/0000-00'
              }
            />
          </Campo>
        </div>
      </div>

      <Campo titulo="Identificação da conta">
        <input
          className={classeCampo}
          maxLength={150}
          value={dados.identificacao}
          onChange={evento => alterar(
            'identificacao',
            evento.target.value
          )}
          placeholder="Ex.: Bradesco - Conta principal"
        />
      </Campo>

      <p className="text-xs text-gray-500">
        Caso a identificação não seja preenchida,
        o sistema utilizará o nome do banco e o número
        da conta.
      </p>

      <label className="flex items-center gap-3 rounded-lg border p-3 text-sm font-medium">
        <input
          type="checkbox"
          className="h-4 w-4 accent-primary"
          checked={dados.ativo}
          onChange={evento => alterar(
            'ativo',
            evento.target.checked
          )}
        />

        Conta bancária ativa
      </label>
    </FormularioBancario>
  );
}
