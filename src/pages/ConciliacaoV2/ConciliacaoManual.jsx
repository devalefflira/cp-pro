import ConfirmacaoOperacional, {
  useConfirmacaoOperacional,
  useContextoConfirmacao,
} from './ConfirmacaoOperacional';
import { useEffect, useRef, useState } from 'react';

import {
  ArrowLeftRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Landmark,
  FileText,
  X,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const moeda = centavos =>
  (centavos / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-4 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

function prepararRegistros(registros) {
  const ids = new Set();

  let total = 0;

  const itens = registros.map(item => {

    if (
      !item.id ||
      ids.has(item.id) ||
      !Number.isSafeInteger(item.centavos) ||
      item.centavos <= 0
    ) {
      throw new Error(
        'Seleção financeira inválida.'
      );
    }

    ids.add(item.id);

    total += item.centavos;

    if (!Number.isSafeInteger(total)) {
      throw new Error(
        'Total fora do limite de precisão.'
      );
    }

    return {
      id: item.id,
      centavos: item.centavos,
      descricao: item.descricao || 'Registro selecionado',
    };
  });

  return { itens, total };
}

function modalidade(extratos, titulos) {
  if (!extratos || !titulos) return '—';

  if (extratos === 1 && titulos === 1) return '1:1';

  if (extratos === 1) return '1:N';

  if (titulos === 1) return 'N:1';

  return 'N:M';
}

function ResumoRegistros({ titulo, grupo, extrato }) {
  return (
    <div className="space-y-3 rounded-xl border p-3">

      <h4 className="flex items-center gap-2
        text-sm font-semibold text-blue-950">

        {extrato
          ? <Landmark size={17}/>
          : <FileText size={17}/>}

        {titulo}

      </h4>

      <div className="max-h-60 divide-y overflow-y-auto">

        {grupo.itens.map(item => (
          <div key={item.id} className="space-y-1 py-2">

            <p className="break-words text-xs font-medium">
              {item.descricao}
            </p>

            <p className={
              'text-sm font-semibold ' +
              (extrato
                ? 'text-red-700'
                : 'text-slate-800')
            }>

              {moeda(
                extrato
                  ? -item.centavos
                  : item.centavos
              )}

            </p>

          </div>
        ))}

      </div>

      <div className="border-t pt-3">

        <p className="text-xs text-slate-500">
          {grupo.itens.length} registro(s)
        </p>

        <p className="text-lg font-bold text-blue-950">
          {moeda(grupo.total)}
        </p>

      </div>

    </div>
  );
}

export default function ConciliacaoManual({
  sessao,
  dados,
  selecionadosExtratos,
  selecionadosTitulos,
  bloqueado,
  onOcupado,
  onConcluir,
  metodo = 'manual',
  validarAntesDeConfirmar,
  alertaAdicional = '',
}) {

  const confirmacaoUI =
    useConfirmacaoOperacional();


  const [revisao, setRevisao] = useState(null);
  const [justificativa, setJustificativa] = useState('');
  const [conferido, setConferido] = useState(false);
  const [cienteRisco, setCienteRisco] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState(null);

  const trava = useRef(false);
  const montado = useRef(true);

  const podeEditar =
    dados?.permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';

  const extratos = Object.values(
    selecionadosExtratos ?? {}
  );

  const titulos = Object.values(
    selecionadosTitulos ?? {}
  );

  const assinatura = JSON.stringify([
    extratos.map(
      item => [item.id, item.centavos]
    ).sort(),

    titulos.map(
      item => [item.id, item.centavos]
    ).sort(),
  ]);

  useEffect(() => {
    montado.current = true;

    return () => {
      montado.current = false;
    };
  }, []);

  useEffect(() => {
    setRevisao(null);
    setJustificativa('');
    setConferido(false);
    setErro('');
  }, [
    assinatura,
    sessao.empresa_id,
    sessao.id,
    sessao.versao,
    sessao.status_sessao,
  ]);

  function revisar() {

    if (
      bloqueado ||
      trava.current ||
      !podeEditar
    ) return;

    setErro('');
    setSucesso(null);

    try {

      const grupoExtratos =
        prepararRegistros(extratos);

      const grupoTitulos =
        prepararRegistros(titulos);

      if (
        !grupoExtratos.itens.length ||
        !grupoTitulos.itens.length
      ) {
        throw new Error(
          'Selecione extratos e títulos pagos.'
        );
      }

      if (
        grupoExtratos.itens.length > 20 ||
        grupoTitulos.itens.length > 20
      ) {
        throw new Error(
          'Limite de 20 registros por lado.'
        );
      }

      if (
        grupoExtratos.total !== grupoTitulos.total
      ) {
        throw new Error(
          'Os valores selecionados precisam ser iguais.'
        );
      }

      if (!globalThis.crypto?.randomUUID) {
        throw new Error(
          'Não foi possível gerar uma chave segura.'
        );
      }

      setRevisao({
        extratos: grupoExtratos,
        titulos: grupoTitulos,
        assinatura,
        chaveIdempotencia: crypto.randomUUID(),
        sessaoId: sessao.id,
        empresaId: sessao.empresa_id,
        versaoSessao: sessao.versao,
        modalidade: modalidade(
          grupoExtratos.itens.length,
          grupoTitulos.itens.length
        ),
      });

      setConferido(false);
      setCienteRisco(false);
      setJustificativa('');

    } catch (e) {

      setErro(e.message);

    }
  }


  const assinaturaOperacao = JSON.stringify({

    empresa: sessao.empresa_id,

    sessao: sessao.id,

    versao: String(sessao.versao),

    status: sessao.status_sessao,

    instituicao: sessao.instituicao_id,

    conta: sessao.conta_bancaria_id,

    inicio: sessao.periodo_inicio,

    fim: sessao.periodo_fim,

    moeda: sessao.moeda,

    assinatura,

    revisao,

    justificativa,

    conferido,

    cienteRisco,

    alertaAdicional,

    podeEditar,

    bloqueado,

    metodo,

  });

  const contextoConfirmacao =
    useContextoConfirmacao(
      assinaturaOperacao
    );


  async function confirmar(evento) {

    evento.preventDefault();

    if (
      !revisao ||
      !conferido ||
      (alertaAdicional && !cienteRisco) ||
      bloqueado ||
      trava.current ||
      !podeEditar ||
      justificativa.trim().length < 10 ||
      justificativa.trim().length > 2000
    ) return;

    if (
      revisao.assinatura !== assinatura ||
      revisao.sessaoId !== sessao.id ||
      revisao.empresaId !== sessao.empresa_id ||
      revisao.versaoSessao !== sessao.versao
    ) {

      setErro(
        'A seleção ou sessão foi alterada. Revise novamente.'
      );

      setRevisao(null);

      return;
    }

    const contextoAnterior =
      contextoConfirmacao.current;

    if (!contextoAnterior) return;

    if (!await confirmacaoUI.solicitar(
      'Confirmar definitivamente esta conciliação?\n\n' +
      'Modalidade: ' + revisao.modalidade + '\n' +
      'Valor: ' + moeda(revisao.extratos.total) + '\n\n' +
      'Os saldos disponíveis serão atualizados.'
    )) return;

    if (
      !montado.current ||
      trava.current ||
      contextoConfirmacao.current !== contextoAnterior
    ) {

      if (montado.current) {

        setErro(
          'O contexto da conciliação foi alterado. ' +
          'Confira novamente os registros.'
        );

        setConferido(false);
        setCienteRisco(false);

      }

      return;

    }

    trava.current = true;
    setOcupado(true);
    onOcupado?.(true);
    setErro('');

    try {

      if (validarAntesDeConfirmar) {
        await validarAntesDeConfirmar();
      }

      if (
        !montado.current ||
        contextoConfirmacao.current !== contextoAnterior
      ) {

        throw new Error(
          'O contexto operacional foi alterado. ' +
          'Revise a conciliação antes de continuar.'
        );

      }

      const payloadExtratos =
        revisao.extratos.itens.map(item => ({
          id: item.id,
          valor: Number((item.centavos / 100).toFixed(2)),
        }));

      const payloadTitulos =
        revisao.titulos.itens.map(item => ({
          id: item.id,
          valor: Number((item.centavos / 100).toFixed(2)),
        }));

      const { data, error } = await supabase.rpc(
        'cppro_cb_criar_grupo',
        {
          p_sessao_id: sessao.id,

          p_chave_idempotencia:
            revisao.chaveIdempotencia,

          p_extratos: payloadExtratos,

          p_titulos: payloadTitulos,

          p_metodo: metodo,

          p_confirmar: true,

          p_justificativa: justificativa.trim(),
        }
      );

      if (error) throw error;

      const grupo = data?.grupo;

      if (
        !grupo?.id ||
        grupo.empresa_id !== sessao.empresa_id ||
        grupo.sessao_id !== sessao.id ||
        grupo.status_grupo !== 'confirmado' ||
        grupo.metodo !== metodo ||
        grupo.chave_idempotencia !==
          revisao.chaveIdempotencia
      ) {

        throw new Error(
          'Resposta inesperada. Verifique o histórico ' +
          'antes de iniciar uma nova operação.'
        );

      }

      if (!montado.current) return;

      setSucesso({
        id: grupo.id,
        valor: revisao.extratos.total,
        modalidade: revisao.modalidade,
        quantidadeExtratos:
          revisao.extratos.itens.length,
        quantidadeTitulos:
          revisao.titulos.itens.length,
      });

      setRevisao(null);
      setJustificativa('');
      setConferido(false);

      onConcluir?.(grupo);

    } catch (e) {

      if (montado.current) {

        setErro(
          (e.message || 'Falha na conciliação.') +
          ' Se houve falha de comunicação, consulte ' +
          'os saldos antes de abandonar esta revisão.'
        );

      }

    } finally {

      trava.current = false;

      if (montado.current) {

        setOcupado(false);
        onOcupado?.(false);

      }
    }
  }

  if (
    !extratos.length &&
    !titulos.length &&
    !sucesso &&
    !revisao &&
    !erro
  ) return null;

  return (
    <section className="space-y-4 rounded-xl
      border border-blue-200 bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>

          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">

            <ArrowLeftRight size={20}/>
            {metodo === 'assistido'
              ? 'Conciliação assistida'
              : 'Conciliação manual'}

          </h3>

          <p className="mt-1 text-xs text-slate-500">
            {extratos.length} extrato(s) e
            {' '}{titulos.length} título(s) selecionados.
          </p>

        </div>

        <button
          type="button"
          disabled={
            !podeEditar ||
            bloqueado ||
            ocupado ||
            !!revisao ||
            !extratos.length ||
            !titulos.length
          }
          className={botao +
            ' bg-[#00365e] text-white'}
          onClick={revisar}
        >

          Revisar conciliação

        </button>

      </div>

      {erro && (

        <div role="alert"
          className="flex items-start gap-2 rounded-lg
            bg-red-50 p-3 text-sm text-red-800">

          <AlertTriangle
            size={19}
            className="shrink-0"
          />

          {erro}

        </div>

      )}

      {sucesso && (

        <div role="status"
          className="space-y-2 rounded-xl
            border border-green-200
            bg-green-50 p-4">

          <div className="flex items-center
            justify-between gap-2">

            <h4 className="flex items-center
              gap-2 font-semibold text-green-900">

              <CheckCircle2 size={20}/>
              Conciliação confirmada

            </h4>

            <button
              type="button"
              onClick={() => setSucesso(null)}
              aria-label="Fechar comprovante"
            >
              <X size={18}/>
            </button>

          </div>

          <p className="text-2xl font-bold text-green-900">
            {moeda(sucesso.valor)}
          </p>

          <p className="text-sm text-green-800">

            Modalidade {sucesso.modalidade}
            {' | '}
            {sucesso.quantidadeExtratos} extrato(s)
            {' | '}
            {sucesso.quantidadeTitulos} título(s)

          </p>

          <p className="break-all text-xs text-green-700">
            Grupo: {sucesso.id}
          </p>

        </div>

      )}

      {revisao && (

        <form
          onSubmit={confirmar}
          className="space-y-4"
        >

          <div className="grid gap-3 lg:grid-cols-2">

            <ResumoRegistros
              titulo="Movimentações bancárias"
              grupo={revisao.extratos}
              extrato
            />

            <ResumoRegistros
              titulo="Títulos pagos"
              grupo={revisao.titulos}
            />

          </div>

          <div className="grid grid-cols-2
            gap-3 rounded-lg bg-slate-50 p-4">

            <div>

              <p className="text-xs text-slate-500">
                Modalidade
              </p>

              <p className="text-xl font-bold text-blue-950">
                {revisao.modalidade}
              </p>

            </div>

            <div>

              <p className="text-xs text-slate-500">
                Diferença monetária
              </p>

              <p className="text-xl font-bold text-green-700">
                {moeda(
                  revisao.extratos.total -
                  revisao.titulos.total
                )}
              </p>

            </div>

          </div>

          <fieldset
            disabled={ocupado || bloqueado || !podeEditar}
            className="space-y-4"
          >

            <label className="block space-y-1">

              <span className="text-sm font-medium">

                Justificativa obrigatória

              </span>

              <textarea
                required
                rows={3}
                minLength={10}
                maxLength={2000}
                value={justificativa}
                onChange={e =>
                  setJustificativa(e.target.value)
                }
                className="w-full rounded-lg
                  border border-slate-300 p-3 text-sm"
                placeholder="Descreva a evidência utilizada
                  para confirmar a conciliação..."
              />

            </label>

            <label className="flex items-start gap-3
              rounded-lg border bg-amber-50 p-3">

              <input
                type="checkbox"
                required
                checked={conferido}
                onChange={e =>
                  setConferido(e.target.checked)
                }
                className="mt-1"
              />

              <span className="text-sm text-amber-900">

                Conferi os documentos, as datas,
                os fornecedores e a finalidade
                das movimentações selecionadas.

              </span>

            </label>

            {alertaAdicional && (

              <label className="flex items-start gap-3
                rounded-lg border border-amber-300
                bg-amber-50 p-3">

                <input
                  type="checkbox"
                  required
                  checked={cienteRisco}
                  onChange={e =>
                    setCienteRisco(e.target.checked)
                  }
                  className="mt-1"
                />

                <span className="text-sm text-amber-900">
                  {alertaAdicional}
                </span>

              </label>

            )}

            <div className="flex flex-wrap gap-2">

              <button
                type="submit"
                disabled={
                  ocupado ||
                  !conferido ||
                  (alertaAdicional && !cienteRisco) ||
                  justificativa.trim().length < 10
                }
                className={botao +
                  ' border-green-700 bg-green-700 text-white'}
              >

                {ocupado
                  ? <Loader2
                      size={18}
                      className="animate-spin"
                    />
                  : <CheckCircle2 size={18}/>}

                {ocupado
                  ? 'Confirmando...'
                  : 'Confirmar conciliação'}

              </button>

              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  setRevisao(null);
                  setConferido(false);
                  setErro('');
                }}
                className={botao}
              >

                Cancelar revisão

              </button>

            </div>

          </fieldset>

          <p className="text-xs text-slate-500">

            A confirmação grava um grupo financeiro
            auditável. O backend revalida os saldos
            antes de concluir a operação.

          </p>

        </form>

      )}


      <ConfirmacaoOperacional

        confirmacao={confirmacaoUI.confirmacao}

        onResolver={confirmacaoUI.resolver}

      />


    </section>
  );
}
