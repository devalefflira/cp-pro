import ConfirmacaoOperacional, {
  useConfirmacaoOperacional,
  useContextoConfirmacao,
} from './ConfirmacaoOperacional';
import {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  Undo2,
  XCircle,
  AlertTriangle,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const moeda = valor =>
  Number(valor ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-4 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

function centavos(valor) {

  const bruto = String(valor ?? '');

  if (!/^\d+(\.\d{1,2})?$/.test(bruto)) {
    throw new Error('Valor monetário inválido.');
  }

  const [inteiro, decimal = ''] = bruto.split('.');

  const total =
    Number(inteiro) * 100 +
    Number(decimal.padEnd(2, '0'));

  if (
    !Number.isSafeInteger(total) ||
    total <= 0
  ) {
    throw new Error('Valor fora do limite de precisão.');
  }

  return total;
}

function somarAlocacoes(registros) {

  let total = 0;

  for (const item of registros ?? []) {

    total += centavos(item.valor_alocado);

    if (!Number.isSafeInteger(total)) {
      throw new Error('Total fora do limite de precisão.');
    }

  }

  return total;
}

export default function AcoesGrupoConciliacao({

  sessao,
  permissoes,
  grupo,
  extratos,
  titulos,
  bloqueado,
  onOcupado,
  onConcluir,

}) {

  const confirmacaoUI =
    useConfirmacaoOperacional();



  const [aberto, setAberto] = useState(false);
  const [justificativa, setJustificativa] = useState('');
  const [ciente, setCiente] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const [requerAtualizacao, setRequerAtualizacao] =
    useState(false);

  const trava = useRef(false);
  const montado = useRef(true);

  useEffect(() => {

    montado.current = true;

    return () => {
      montado.current = false;
    };

  }, []);

  useEffect(() => {

    setAberto(false);
    setJustificativa('');
    setCiente(false);
    setErro('');
    setRequerAtualizacao(false);

  }, [
    grupo.id,
    grupo.versao,
    sessao.empresa_id,
    sessao.id,
    sessao.versao,
    sessao.status_sessao,
  ]);


  const podeOperar =
    permissoes?.editar === true &&
    permissoes?.excluir === true &&
    sessao.status_sessao === 'em_andamento' &&
    grupo.empresa_id === sessao.empresa_id &&
    grupo.sessao_id === sessao.id &&
    grupo.instituicao_id === sessao.instituicao_id &&
    grupo.conta_bancaria_id === sessao.conta_bancaria_id;

  const acao =
    grupo.status_grupo === 'confirmado'

      ? 'reverter'

      : ['rascunho', 'sugerido'].includes(
          grupo.status_grupo
        )

        ? 'descartar'

        : null;

  const reversao = acao === 'reverter';

  const titulo = reversao
    ? 'Reverter conciliação'
    : 'Descartar agrupamento';

  const statusEsperado = reversao
    ? 'revertido'
    : 'descartado';

  let totalExtratos = 0;
  let totalTitulos = 0;
  let integridade = true;

  try {

    totalExtratos = somarAlocacoes(extratos);
    totalTitulos = somarAlocacoes(titulos);

    if (
      reversao &&
      (
        totalExtratos <= 0 ||
        totalExtratos !== totalTitulos
      )
    ) {
      integridade = false;
    }

  } catch {

    integridade = false;

  }



  const assinaturaOperacao = JSON.stringify({

    empresa: sessao.empresa_id,

    sessao: sessao.id,

    versaoSessao: String(sessao.versao),

    statusSessao: sessao.status_sessao,

    instituicao: sessao.instituicao_id,

    conta: sessao.conta_bancaria_id,

    inicio: sessao.periodo_inicio,

    fim: sessao.periodo_fim,

    moeda: sessao.moeda,

    grupo,

    extratos,

    titulos,

    acao,

    aberto,

    justificativa,

    ciente,

    podeOperar,

    integridade,

    bloqueado,

    requerAtualizacao,

    totalExtratos,

    totalTitulos,

  });

  const contextoConfirmacao =
    useContextoConfirmacao(
      assinaturaOperacao
    );


  async function confirmar(evento) {

    evento.preventDefault();

    if (
      !acao ||
      !podeOperar ||
      !integridade ||
      bloqueado ||
      trava.current ||
      requerAtualizacao ||
      !ciente ||
      justificativa.trim().length < 10 ||
      justificativa.trim().length > 1500
    ) return;

    const contextoAnterior =
      contextoConfirmacao.current;

    if (!contextoAnterior) return;

    if (!await confirmacaoUI.solicitar(

      reversao

        ? 'Reverter esta conciliação?\n\n' +
          'Valor a liberar em cada lado: ' +
          moeda(totalExtratos / 100) +
          '\n\nO histórico será preservado.'

        : 'Descartar este agrupamento?\n\n' +
          'O histórico será preservado.'

    )) return;

    if (
      !montado.current ||
      trava.current ||
      contextoConfirmacao.current !== contextoAnterior
    ) {

      if (montado.current) {

        setErro(
          'O contexto do agrupamento foi alterado. ' +
          'Confira novamente o histórico.'
        );

        setCiente(false);

      }

      return;

    }

    trava.current = true;

    setOcupado(true);
    setErro('');

    onOcupado?.(true);

    try {

      // Consultar o estado atual antes da operacao.

      const {
        data: atual,
        error: erroAtual,
      } = await supabase
        .from('cb_grupos_conciliacao')
        .select(
          'id,empresa_id,sessao_id,status_grupo,versao'
        )
        .eq('empresa_id', sessao.empresa_id)
        .eq('sessao_id', sessao.id)
        .eq('id', grupo.id)
        .single();

      if (erroAtual) throw erroAtual;

      if (
        atual?.id !== grupo.id ||
        atual.empresa_id !== sessao.empresa_id ||
        atual.sessao_id !== sessao.id ||
        atual.status_grupo !== grupo.status_grupo ||
        String(atual.versao) !== String(grupo.versao)
      ) {

        throw new Error(
          'Grupo desatualizado. Atualize o histórico.'
        );

      }

      if (
        !montado.current ||
        contextoConfirmacao.current !== contextoAnterior
      ) {

        throw new Error(
          'O contexto do agrupamento foi alterado ' +
          'durante a consulta.'
        );

      }

      const rpc = reversao

        ? 'cppro_cb_reverter_grupo'

        : 'cppro_cb_descartar_grupo';

      const { error } = await supabase.rpc(

        rpc,

        {
          p_grupo_id: grupo.id,

          p_versao_esperada: grupo.versao,

          p_justificativa: justificativa.trim(),
        }

      );

      if (error) throw error;


      // Verificar diretamente o resultado persistido.
      // Nao depender de um formato presumido de retorno.

      const {
        data: confirmado,
        error: erroConfirmacao,
      } = await supabase
        .from('cb_grupos_conciliacao')
        .select(
          'id,empresa_id,sessao_id,status_grupo,versao'
        )
        .eq('empresa_id', sessao.empresa_id)
        .eq('sessao_id', sessao.id)
        .eq('id', grupo.id)
        .single();

      if (erroConfirmacao) throw erroConfirmacao;

      if (
        confirmado?.id !== grupo.id ||
        confirmado.empresa_id !== sessao.empresa_id ||
        confirmado.sessao_id !== sessao.id ||
        confirmado.status_grupo !== statusEsperado ||
        BigInt(confirmado.versao) <= BigInt(grupo.versao)
      ) {

        throw new Error(
          'Não foi possível validar o estado persistido.'
        );

      }

      if (!montado.current) return;

      setAberto(false);
      setJustificativa('');
      setCiente(false);

      onConcluir?.({

        id: grupo.id,
        acao,
        status: statusEsperado,
        versao: confirmado.versao,

        valorHistorico:
          totalExtratos / 100,

        quantidadeExtratos:
          extratos.length,

        quantidadeTitulos:
          titulos.length,

      });

    } catch (e) {

      if (montado.current) {

        setErro(

          (e.message || 'Falha na operação.') +

          ' Atualize o histórico e consulte o estado ' +
          'do grupo antes de repetir a operação.'

        );

        setRequerAtualizacao(true);
        setCiente(false);

      }

    } finally {

      trava.current = false;

      if (montado.current) {
        setOcupado(false);
      }

      onOcupado?.(false);

    }

  }


  if (!acao) {

    return (

      <div className="flex items-start gap-2
        rounded-lg border bg-white p-3
        text-xs text-slate-600">

        <ShieldCheck size={18}
          className="shrink-0 text-slate-500"
        />

        Grupo histórico.
        Nenhuma nova reversão ou descarte
        está disponível para este estado.

      </div>

    );

  }


  if (!podeOperar) {

    return (

      <p className="rounded-lg border
        bg-slate-50 p-3 text-xs text-slate-600">

        Ação indisponível.
        É necessária uma sessão em andamento
        e permissões de edição e exclusão.

      </p>

    );

  }


  return (

    <section className="space-y-3 rounded-xl
      border border-amber-200 bg-white p-4">

      <h4 className="flex items-center gap-2
        font-semibold text-slate-800">

        <ShieldCheck size={19}/>
        Controle da conciliação

      </h4>

      {!integridade && (

        <p role="alert"
          className="rounded-lg bg-red-50
            p-3 text-sm text-red-800">

          Não foi possível validar as alocações.
          A operação está bloqueada.

        </p>

      )}

      {!aberto && (

        <button
          type="button"
          disabled={
            bloqueado ||
            ocupado ||
            !integridade ||
            requerAtualizacao
          }
          className={botao +
            ' border-red-300 text-red-700'}
          onClick={() => {

            setErro('');
            setCiente(false);
            setJustificativa('');
            setAberto(true);

          }}
        >

          {reversao
            ? <Undo2 size={18}/>
            : <XCircle size={18}/>}

          {titulo}

        </button>

      )}

      {erro && (

        <p role="alert"
          className="rounded-lg bg-red-50
            p-3 text-sm text-red-800">

          {erro}

        </p>

      )}

      {aberto && (

        <form
          onSubmit={confirmar}
          className="space-y-4"
        >

          <div className="flex items-start gap-2
            rounded-lg bg-amber-50
            p-3 text-sm text-amber-900">

            <AlertTriangle
              size={20}
              className="shrink-0"
            />

            <div>

              <p className="font-semibold">
                {titulo}
              </p>

              <p className="mt-1">

                {reversao

                  ? 'Esta operação liberará os valores ' +
                    'alocados neste grupo. Os registros ' +
                    'poderão voltar à conciliação, ' +
                    'conforme sua elegibilidade.'

                  : 'O agrupamento será encerrado ' +
                    'sem confirmar alocações financeiras.'}

              </p>

              <p className="mt-2">

                Nenhum registro histórico será excluído.

              </p>

            </div>

          </div>

          <div className="grid grid-cols-2
            gap-3 rounded-lg bg-slate-50 p-3">

            <div>

              <p className="text-xs text-slate-500">

                {reversao
                  ? 'Valor a liberar nos extratos'
                  : 'Valor histórico dos extratos'}

              </p>

              <p className="text-lg font-bold text-blue-950">

                {moeda(totalExtratos / 100)}

              </p>

              <p className="text-xs text-slate-500">
                {extratos.length} registro(s)
              </p>

            </div>

            <div>

              <p className="text-xs text-slate-500">

                {reversao
                  ? 'Valor a liberar nos títulos'
                  : 'Valor histórico dos títulos'}

              </p>

              <p className="text-lg font-bold text-blue-950">

                {moeda(totalTitulos / 100)}

              </p>

              <p className="text-xs text-slate-500">
                {titulos.length} registro(s)
              </p>

            </div>

          </div>

          <fieldset
            disabled={
              ocupado ||
              bloqueado ||
              requerAtualizacao ||
              !integridade
            }
            className="space-y-3"
          >

            <label className="block space-y-1">

              <span className="text-sm font-medium">

                Motivo obrigatório {
                  reversao ? 'da reversão' : 'do descarte'
                }

              </span>

              <textarea
                required
                minLength={10}
                maxLength={1500}
                rows={3}
                value={justificativa}
                onChange={e => {

                  setJustificativa(e.target.value);
                  setCiente(false);

                }}
                className="w-full rounded-lg
                  border border-slate-300
                  p-3 text-sm"
                placeholder="Informe o motivo da operação..."
              />

            </label>

            <label className="flex items-start
              gap-3 rounded-lg bg-amber-50 p-3">

              <input
                type="checkbox"
                checked={ciente}
                onChange={e => setCiente(e.target.checked)}
                className="mt-1"
              />

              <span className="text-sm text-amber-900">

                Estou ciente dos efeitos desta operação
                e confirmo a justificativa apresentada.

              </span>

            </label>

            <button
              type="submit"
              disabled={
                !ciente ||
                justificativa.trim().length < 10
              }
              className={botao +
                ' border-red-700 bg-red-700 text-white'}
            >

              {ocupado
                ? <Loader2
                    size={18}
                    className="animate-spin"
                  />
                : <Undo2 size={18}/>}

              {ocupado

                ? 'Processando...'

                : reversao

                  ? 'Confirmar reversão'

                  : 'Confirmar descarte'}

            </button>

          </fieldset>

          <button
            type="button"
            disabled={ocupado}
            className={botao}
            onClick={() => {

              setAberto(false);
              setCiente(false);

            }}
          >

            Cancelar

          </button>

          <p className="text-xs text-slate-500">

            Grupo: {grupo.id}
            {' | Versão: '}
            {grupo.versao}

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
