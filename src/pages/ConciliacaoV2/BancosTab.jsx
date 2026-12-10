import { useState } from 'react';

import {
  Landmark,
  Wallet,
  Pencil,
  Plus,
  Search,
  ChevronDown,
  CheckCircle2,
  LockKeyhole,
} from 'lucide-react';

import Painel from './components/Painel';
import Indicador from './components/Indicador';
import StatusAtivo from './components/StatusAtivo';
import EstadoModulo from './components/EstadoModulo';
import DetalhesInstituicao from './components/DetalhesInstituicao';

import InstituicaoForm from './components/InstituicaoForm';
import ContaBancariaForm from './components/ContaBancariaForm';

import { nomeTipoConta } from './constants/bancos';

import {
  formatarDocumento,
} from './utils/documentos';

const classeBotao =
  'inline-flex items-center justify-center gap-2 ' +
  'rounded-lg border bg-white px-3 py-2 text-xs ' +
  'font-semibold text-primary hover:bg-blue-50 ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

function numeroComDigito(numero, digito) {
  if (!numero) return '—';

  return digito
    ? `${numero}-${digito}`
    : numero;
}

function Info({ titulo, valor }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-gray-500">
        {titulo}
      </p>

      <p className="mt-1 break-words text-sm font-semibold text-gray-800">
        {valor || '—'}
      </p>
    </div>
  );
}

function CartaoConta({
  conta,
  podeEditar,
  onEditar,
}) {
  return (
    <article className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wallet
            size={18}
            className="text-secondary"
          />

          <h4 className="text-sm font-bold text-primary">
            {conta.identificacao}
          </h4>
        </div>

        <div className="flex items-center gap-2">
          <StatusAtivo ativo={conta.ativo} />

          {podeEditar && (
            <button
              type="button"
              className={classeBotao}
              onClick={onEditar}
            >
              <Pencil size={14} />
              Editar conta
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Info
          titulo="Agência"
          valor={numeroComDigito(
            conta.agencia,
            conta.agencia_digito
          )}
        />

        <Info
          titulo="Conta"
          valor={numeroComDigito(
            conta.numero_conta,
            conta.conta_digito
          )}
        />

        <Info
          titulo="Tipo de conta"
          valor={nomeTipoConta(conta.tipo_conta)}
        />

        <Info
          titulo="Titular"
          valor={conta.titular}
        />

        <Info
          titulo="Tipo de documento"
          valor={conta.tipo_documento_titular}
        />

        <Info
          titulo="CPF/CNPJ"
          valor={
            conta.tipo_documento_titular
              ? formatarDocumento(
                  conta.documento_titular,
                  conta.tipo_documento_titular
                )
              : conta.documento_titular
          }
        />
      </div>
    </article>
  );
}

export default function BancosTab({
  dados,
  empresaOperacional,
  recarregar,
}) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [abertos, setAbertos] = useState({});
  const [formulario, setFormulario] = useState(null);

  const [mensagem, setMensagem] = useState('');

  const {
    instituicoes,
    contas_bancarias: contas,
    indicadores,
  } = dados;

  const podeEditar =
    dados.permissoes.editar === true;

  const termo = busca.trim().toLocaleLowerCase('pt-BR');

  const bancosFiltrados = instituicoes.filter(banco => {
    if (filtro === 'ativos' && !banco.ativo) {
      return false;
    }

    if (filtro === 'inativos' && banco.ativo) {
      return false;
    }

    if (!termo) return true;

    return [
      banco.nome,
      banco.codigo_compe,
    ].some(
      valor => String(valor ?? '')
        .toLocaleLowerCase('pt-BR')
        .includes(termo)
    );
  });

  function alternarBanco(id) {
    setAbertos(anterior => ({
      ...anterior,
      [id]: !anterior[id],
    }));
  }

  function concluir(mensagemSucesso) {
    setFormulario(null);
    setMensagem(mensagemSucesso);
    recarregar(mensagemSucesso);
  }

  function abrirFormulario(config) {
    setMensagem('');
    setFormulario(config);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Indicador
          titulo="Instituições ativas"
          valor={indicadores.instituicoes_ativas}
          icon={Landmark}
        />

        <Indicador
          titulo="Contas bancárias ativas"
          valor={indicadores.contas_ativas}
          icon={Wallet}
        />
      </div>

      {mensagem && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
        >
          <CheckCircle2 size={18} />
          {mensagem}
        </div>
      )}

      {!podeEditar && (
        <div className="flex items-center gap-2 rounded-lg border bg-gray-50 p-3 text-sm text-gray-600">
          <LockKeyhole size={17} />
          Você possui acesso somente para consulta.
        </div>
      )}

      <Painel
        titulo="Instituições bancárias"
        descricao="Gerencie os dados bancários e as contas de cada instituição."
      >
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search
              size={18}
              className="absolute left-3 top-3 text-gray-400"
            />

            <input
              type="search"
              aria-label="Pesquisar instituição"
              className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-3 text-sm outline-none focus:border-secondary"
              placeholder="Pesquisar por nome ou código do banco..."
              value={busca}
              onChange={evento => setBusca(
                evento.target.value
              )}
            />
          </div>

          <select
            aria-label="Filtrar instituições"
            value={filtro}
            onChange={evento => setFiltro(
              evento.target.value
            )}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"
          >
            <option value="todos">Todas as instituições</option>
            <option value="ativos">Somente ativas</option>
            <option value="inativos">Somente inativas</option>
          </select>
        </div>

        {bancosFiltrados.length === 0 && (
          <EstadoModulo
            titulo="Nenhuma instituição encontrada"
            descricao="Verifique os filtros aplicados."
          />
        )}

        <div className="space-y-4">
          {bancosFiltrados.map(banco => {
            const contasBanco = contas.filter(
              conta => conta.instituicao_id === banco.id
            );

            const expandido = Boolean(abertos[banco.id]);

            return (
              <article
                key={banco.id}
                className="overflow-hidden rounded-xl border border-gray-200"
              >
                <div className="flex flex-wrap items-center gap-3 p-4">
                  <div className="rounded-lg bg-background p-3 text-primary">
                    <Landmark size={24} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-gray-800">
                      {banco.nome}
                    </h4>

                    <p className="mt-1 text-xs text-gray-500">
                      COMPE: {banco.codigo_compe || '—'}
                      {' · '}
                      {contasBanco.length}
                      {' conta(s) cadastrada(s)'}
                    </p>
                  </div>

                  <StatusAtivo ativo={banco.ativo} />

                  <div className="flex w-full flex-wrap gap-2 lg:w-auto">
                    {podeEditar && (
                      <>
                        <button
                          type="button"
                          className={classeBotao}
                          onClick={() => abrirFormulario({
                            tipo: 'instituicao',
                            banco,
                          })}
                        >
                          <Pencil size={15} />
                          Editar banco
                        </button>

                        <button
                          type="button"
                          disabled={!banco.ativo}
                          className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-secondary disabled:opacity-50"
                          onClick={() => abrirFormulario({
                            tipo: 'conta',
                            banco,
                            conta: null,
                          })}
                        >
                          <Plus size={16} />
                          Nova conta
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      className={classeBotao}
                      aria-expanded={expandido}
                      onClick={() => alternarBanco(
                        banco.id
                      )}
                    >
                      <ChevronDown
                        size={16}
                        className={
                          expandido
                            ? 'rotate-180 transition-transform'
                            : 'transition-transform'
                        }
                      />

                      {expandido
                        ? 'Ocultar detalhes'
                        : 'Ver detalhes'}
                    </button>
                  </div>
                </div>

                {expandido && (
                  <DetalhesInstituicao dados={dados} banco={banco}>
                    {contasBanco.length === 0 ? (
                      <div className="rounded-lg border border-dashed bg-white p-6 text-center">
                        <Wallet
                          size={26}
                          className="mx-auto mb-3 text-gray-400"
                        />

                        <p className="text-sm font-semibold text-gray-600">
                          Nenhuma conta cadastrada
                        </p>

                        <p className="mt-1 text-xs text-gray-500">
                          Utilize Nova conta para iniciar o cadastro.
                        </p>
                      </div>
                    ) : (
                      contasBanco.map(conta => (
                        <CartaoConta
                          key={conta.id}
                          conta={conta}
                          podeEditar={podeEditar}
                          onEditar={() => abrirFormulario({
                            tipo: 'conta',
                            banco,
                            conta,
                          })}
                        />
                      ))
                    )}
                  </DetalhesInstituicao>
                )}
              </article>
            );
          })}
        </div>
      </Painel>

      {formulario?.tipo === 'instituicao' && (
        <InstituicaoForm
          instituicao={formulario.banco}
          onClose={() => setFormulario(null)}
          onSuccess={concluir}
        />
      )}

      {formulario?.tipo === 'conta' && (
        <ContaBancariaForm
          instituicao={formulario.banco}
          empresa={{
            ...empresaOperacional,
            ...dados.empresa,
          }}
          conta={formulario.conta}
          onClose={() => setFormulario(null)}
          onSuccess={concluir}
        />
      )}
    </div>
  );
}
