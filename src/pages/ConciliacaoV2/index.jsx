import { useState } from 'react';

import {
  Landmark,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';



import { useEmpresa } from '../../contexts/empresaContext';
import { useAuthGuard } from '../../hooks/useAuthGuard';

import { useConciliacaoV2 } from './hooks/useConciliacaoV2';
import { ABAS_CONCILIACAO } from './constants/abas';

import EstadoModulo from './components/EstadoModulo';

import BancosTab from './BancosTab';
import CategoriasTab from './CategoriasTab';
import ImportacaoTab from './ImportacaoTab';
import ConciliacaoTab from './ConciliacaoTab';
import ExportacaoTab from './ExportacaoTab';

const PAPEIS_PERMITIDOS = ['admin', 'gestor'];

const COMPONENTES = {
  bancos: BancosTab,
  categorias: CategoriasTab,
  importacao: ImportacaoTab,
  conciliacao: ConciliacaoTab,
  exportacao: ExportacaoTab,
};

function ModuloEmpresa({
  empresaId,
  empresaOperacional,
}) {
  const [mensagemSucesso, setMensagemSucesso] = useState('');
  const [aba, setAba] = useState('bancos');

  const {
    dados,
    erro,
    carregando,
    recarregar,
  } = useConciliacaoV2(empresaId);

  const AbaAtiva = COMPONENTES[aba];

  return (
    <div className="min-w-0 space-y-5 pb-10">

      <header className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-2xl font-bold text-primary sm:text-3xl">
            <Landmark
              size={28}
              className="shrink-0"
            />
            Conciliação Bancária
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            {dados?.empresa?.nome_fantasia || 'Carregando empresa'}
            {' · Homologação'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">


          <button
            type="button"
            disabled={carregando}
            onClick={recarregar}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-secondary disabled:opacity-50"
          >
            <RefreshCw
              size={15}
              className={carregando ? 'animate-spin' : ''}
            />

            Atualizar
          </button>
        </div>
      </header>

      {carregando && (
        <EstadoModulo
          tipo="carregando"
          titulo="Carregando conciliação bancária"
          descricao="Consultando os dados da empresa operacional."
        />
      )}

      {erro && (
        <EstadoModulo
          tipo="erro"
          titulo="Não foi possível carregar o módulo"
          descricao={erro}
          onRetry={recarregar}
        />
      )}

      {dados && (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-xs text-primary">
            <ShieldCheck
              size={17}
              className="shrink-0"
            />

            <span>
              Empresa: {dados.empresa.nome_fantasia}
            </span>

            <span className="text-blue-300">|</span>

            <span>
              {dados.permissoes.editar
                ? 'Permissão de edição'
                : 'Somente leitura'}
            </span>
          </div>

          <nav
            aria-label="Abas da conciliação bancária"
            className="flex gap-1 overflow-x-auto rounded-lg border bg-white p-1 shadow-sm"
          >
            {ABAS_CONCILIACAO.map(item => {
              const Icon = item.icon;
              const selecionada = aba === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selecionada}
                  onClick={() => setAba(item.id)}
                  className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 py-3 text-sm font-semibold transition-colors ${
                    selecionada
                      ? 'bg-primary text-white'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Icon size={17} />
                  {item.titulo}
                </button>
              );
            })}
          </nav>

          {mensagemSucesso && (
            <div
              role="status"
              className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-medium text-green-700"
            >
              {mensagemSucesso}
            </div>
          )}

          <AbaAtiva
            dados={dados}
            empresaOperacional={empresaOperacional}
            recarregar={mensagem => {
              setMensagemSucesso(
                typeof mensagem === 'string'
                  ? mensagem
                  : ''
              );
              recarregar();
            }}
          />
        </>
      )}

    </div>
  );
}

export default function ConciliacaoV2() {
  const contexto = useEmpresa();

  const { profile, loading } = useAuthGuard(
    PAPEIS_PERMITIDOS
  );

  if (loading || contexto?.status === 'carregando') {
    return (
      <EstadoModulo
        tipo="carregando"
        titulo="Validando acesso"
      />
    );
  }

  if (!profile) {
    return (
      <EstadoModulo
        tipo="erro"
        titulo="Acesso não autorizado"
        descricao="Não foi possível validar o perfil do usuário."
      />
    );
  }

  if (
    contexto?.status !== 'ativo' ||
    !contexto.empresa?.id
  ) {
    return (
      <EstadoModulo
        tipo="erro"
        titulo="Empresa operacional indisponível"
        descricao="Selecione uma empresa ativa no menu lateral."
      />
    );
  }

  return (
    <ModuloEmpresa
      key={`${contexto.usuarioId}:${contexto.empresa.id}`}
      empresaId={contexto.empresa.id}
      empresaOperacional={contexto.empresa}
    />
  );
}
