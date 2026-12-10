import { useRef, useState } from 'react';

import {
  CheckCircle2,
  AlertTriangle,
  LoaderCircle,
  LockKeyhole,
  Database,
} from 'lucide-react';

function moeda(valor) {
  return Number(valor ?? 0).toLocaleString(
    'pt-BR',
    {
      style: 'currency',
      currency: 'BRL',
    }
  );
}

export default function ConfirmarImportacao({
  bloqueios = [],
  divergenciasAutorizaveis = [],
  quantidade,
  nomeArquivo,
  periodo,
  onImportar,
  onSuccess,
}) {
  const [confirmado, setConfirmado] = useState(false);

  const [autorizado, setAutorizado] = useState(false);

  const exigeAutorizacao =
    divergenciasAutorizaveis.length > 0;
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState('');

  const executando = useRef(false);

  async function importar() {
    if (
      executando.current ||
      resultado ||
      erro ||
      bloqueios.length ||
      (exigeAutorizacao && !autorizado) ||
      !confirmado ||
      !quantidade
    ) return;

    executando.current = true;
    setOcupado(true);
    setErro('');

    try {
      const resposta = await onImportar({
        divergencia_autorizada:
          exigeAutorizacao && autorizado,
      });
      setResultado(resposta);
    } catch (error) {
      setErro(
        error.message || 'Falha na importação.'
      );
      setConfirmado(false);
    } finally {
      executando.current = false;
      setOcupado(false);
    }
  }

  if (resultado) {
    const indicadores = [
      [
        'Registros processados',
        resultado.quantidade_total,
      ],
      [
        'Registros importados',
        resultado.quantidade_importados,
      ],
      [
        'Fora do período',
        resultado.quantidade_fora_periodo,
      ],
      [
        'Identidades em revisão',
        resultado.quantidade_em_revisao,
      ],
      [
        'Créditos',
        moeda(resultado.total_creditos),
      ],
      [
        'Débitos',
        moeda(resultado.total_debitos),
      ],
      [
        'Títulos pagos',
        moeda(resultado.total_titulos_pagos),
      ],
    ];

    return (
      <section className="space-y-4 rounded-xl border border-green-200 bg-white p-5">

        <div className="flex items-center gap-3">
          <CheckCircle2
            size={36}
            className="shrink-0 text-green-600"
          />

          <div>
            <h3 className="text-lg font-bold text-green-800">
              Importação concluída
            </h3>

            <p className="text-sm text-gray-500">
              Dados gravados no Supabase.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {indicadores.map(([titulo, valor]) => (
            <div
              key={titulo}
              className="rounded-lg border bg-gray-50 p-3"
            >
              <p className="text-xs text-gray-500">
                {titulo}
              </p>

              <p className="mt-2 font-bold text-primary">
                {valor}
              </p>
            </div>
          ))}
        </div>

        {resultado.quantidade_em_revisao > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Existem possíveis duplicidades pendentes
            de revisão. Esses registros não devem ser
            considerados conciliados.
          </div>
        )}

        <p className="break-all text-xs text-gray-500">
          Identificador: {resultado.importacao_id}
        </p>

        <p className="text-xs text-gray-500">
          A conciliação automática não foi executada.
        </p>

        <button
          type="button"
          onClick={() => onSuccess?.(
            'Importação concluída com sucesso.'
          )}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white"
        >
          Concluir e atualizar módulo
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-xl border bg-white p-5">

      <div className="flex items-center gap-3">
        <Database size={25} className="text-primary" />

        <div>
          <h3 className="font-bold text-primary">
            Confirmar importação
          </h3>

          <p className="text-xs text-gray-500">
            Gravação definitiva dos registros financeiros.
          </p>
        </div>
      </div>

      <div className="rounded-lg bg-gray-50 p-4 text-sm">
        <p className="break-all font-semibold">
          {nomeArquivo}
        </p>

        <p className="mt-1 text-gray-600">
          Período: {periodo}
        </p>

        <p className="mt-1 text-gray-600">
          {quantidade.toLocaleString('pt-BR')}
          {' registro(s) no período'}
        </p>
      </div>

      {bloqueios.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <div className="flex items-center gap-2 font-semibold text-red-800">
            <LockKeyhole size={17} />
            Importação bloqueada
          </div>

          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-red-700">
            {bloqueios.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {erro && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              size={19}
              className="shrink-0"
            />

            {erro}
          </div>

          <p className="mt-3">
            Consulte o histórico antes de repetir
            a operação. Em caso de falha de conexão,
            a gravação pode ter sido concluída.
          </p>
        </div>
      )}

      {exigeAutorizacao && (
        <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 font-semibold text-amber-800">
            <AlertTriangle size={18} />
            Divergência na identificação bancária
          </div>

          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-800">
            {divergenciasAutorizaveis.map(item => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <label className="flex items-start gap-3 border-t border-amber-200 pt-3 text-sm text-amber-900">
            <input
              type="checkbox"
              checked={autorizado}
              disabled={ocupado || Boolean(erro)}
              className="mt-1 h-4 w-4 accent-primary"
              onChange={e => {
                setAutorizado(e.target.checked);
                setConfirmado(false);
              }}
            />

            <span>
              Reconheço a divergência e confirmo
              que o extrato pertence à conta
              bancária selecionada.
            </span>
          </label>
        </div>
      )}

      <label className="flex items-start gap-3 text-sm text-gray-700">
        <input
          type="checkbox"
          checked={confirmado}
          disabled={
            ocupado ||
            Boolean(erro) ||
            bloqueios.length > 0
          }
          className="mt-1 h-4 w-4 accent-primary"
          onChange={e =>
            setConfirmado(e.target.checked)
          }
        />

        <span>
          Conferi a empresa, os dados bancários,
          o período e os valores apresentados.
          Autorizo a gravação dos registros.
        </span>
      </label>

      <button
        type="button"
        disabled={
          ocupado ||
          Boolean(erro) ||
          (exigeAutorizacao && !autorizado) ||
      !confirmado ||
          !quantidade ||
          bloqueios.length > 0
        }
        onClick={importar}
        className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        {ocupado
          ? <LoaderCircle size={18} className="animate-spin" />
          : <Database size={18} />}

        {ocupado
          ? 'Gravando registros...'
          : 'Confirmar importação'}
      </button>
    </section>
  );
}
