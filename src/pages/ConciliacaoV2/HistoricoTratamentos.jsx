import ModalOperacional from './ModalOperacional';
import { useState, useRef, useEffect } from 'react';
import {
  History, Undo2, Loader2,
  CheckCircle2, AlertCircle,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const botao = 'flex items-center justify-center gap-2 ' +
  'rounded-lg border px-3 py-2 text-sm font-medium ' +
  'disabled:opacity-40';

const campo = 'w-full rounded-lg border bg-white p-3 text-sm';

const moeda = valor => Number(valor).toLocaleString(
  'pt-BR', { style: 'currency', currency: 'BRL' }
);

const dataHora = valor =>
  new Date(valor).toLocaleString('pt-BR');

const LIMITE = 20;

export default function HistoricoTratamentos({
  sessao,
  item,
  permissoes,
  bloqueado,
  onOcupado,
  onConcluir,
}) {

  const [aberto, setAberto] = useState(false);
  const [revogando, setRevogando] = useState(false);
  const [eventos, setEventos] = useState([]);
  const [pagina, setPagina] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [erroHistorico, setErroHistorico] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [referencia, setReferencia] = useState('');
  const [ciente, setCiente] = useState(false);
  const [requerAtualizacao, setRequerAtualizacao] =
    useState(false);

  const trava = useRef(false);

  const podeRevogar =
    permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento' &&
    item.empresa_id === sessao.empresa_id &&
    item.instituicao_id === sessao.instituicao_id &&
    item.conta_bancaria_id === sessao.conta_bancaria_id &&
    ['validado', 'desatualizado'].includes(item.situacao) &&
    item.ultimoEvento?.acao === 'validar';

  async function consultarHistorico(limite, offset) {

    const { data, error } = await supabase.rpc(
      'cppro_cb_historico_tratamentos',
      {
        p_sessao_id: sessao.id,
        p_extrato_id: item.id,
        p_limite: limite,
        p_offset: offset,
      }
    );

    if (error) throw error;

    if (
      data?.status !== 'sucesso' ||
      data.sessao_id !== sessao.id ||
      !Array.isArray(data.resultados) ||
      data.quantidade !== data.resultados.length ||
      data.resultados.some(e =>
        !e.id ||
        e.empresa_id !== sessao.empresa_id ||
        e.sessao_id !== sessao.id ||
        e.extrato_transacao_id !== item.id ||
        !['validar', 'revogar'].includes(e.acao)
      )
    ) {
      throw new Error('Histórico incompatível.');
    }

    return data.resultados;
  }

  useEffect(() => {

    if (!aberto || bloqueado) return;

    let vigente = true;

    setCarregando(true);
    setErroHistorico('');
    setEventos([]);

    consultarHistorico(LIMITE, pagina * LIMITE)

      .then(resultado => {
        if (vigente) setEventos(resultado);
      })

      .catch(e => {
        if (vigente) setErroHistorico(e.message);
      })

      .finally(() => {
        if (vigente) setCarregando(false);
      });

    return () => { vigente = false; };

  }, [
    aberto, bloqueado, pagina,
    sessao.id, sessao.empresa_id,
    item.id, item.ultimoEvento?.id,
  ]);

  async function confirmarRevogacao(e) {

    e.preventDefault();

    if (
      trava.current ||
      bloqueado ||
      !podeRevogar ||
      requerAtualizacao ||
      !ciente ||
      justificativa.trim().length < 10 ||
      justificativa.trim().length > 1500 ||
      referencia.trim().length > 1000
    ) return;

    // O formulario modal constitui a confirmacao explicita.
    // Preservar as validacoes e a trava financeira abaixo.

    trava.current = true;
    setOcupado(true);
    setErro('');
    onOcupado?.(true);

    try {

      const ultimos = await consultarHistorico(1, 0);
      const ultimo = ultimos[0];

      if (
        !ultimo ||
        ultimo.id !== item.ultimoEvento.id ||
        ultimo.acao !== 'validar'
      ) {
        throw new Error(
          'Tratamento alterado. Atualize o painel.'
        );
      }

      const { data, error } = await supabase.rpc(
        'cppro_cb_tratar_extrato',
        {
          p_sessao_id: sessao.id,
          p_extrato_id: item.id,
          p_acao: 'revogar',
          p_justificativa: justificativa.trim(),
          p_referencia_documental:
            referencia.trim() || null,
        }
      );

      if (error) throw error;

      const evento = data?.evento;

      if (
        data?.status !== 'sucesso' ||
        data.saldo_financeiro_alterado !== false ||
        !evento?.id ||
        evento.empresa_id !== sessao.empresa_id ||
        evento.sessao_id !== sessao.id ||
        evento.extrato_transacao_id !== item.id ||
        evento.acao !== 'revogar' ||
        evento.justificativa !== justificativa.trim()
      ) {
        throw new Error(
          'Comprovante de revogação incompatível.'
        );
      }

      setRevogando(false);

      onConcluir?.({
        ...evento,
        descricao_original: item.descricao_original,
      });

    } catch (e) {

      setErro(
        (e.message || 'Falha na revogação.') +
        ' Atualize o painel e consulte o histórico ' +
        'antes de repetir.'
      );

      setRequerAtualizacao(true);
      setCiente(false);

    } finally {

      trava.current = false;
      setOcupado(false);
      onOcupado?.(false);

    }
  }

  return (
    <section className="space-y-3 rounded-lg border p-3">

      <div className="flex flex-wrap gap-2">

        <button
          type="button"
          className={botao}
          disabled={bloqueado || ocupado}
          onClick={() => {
            setPagina(0);
            setAberto(v => !v);
          }}
        >
          <History size={17}/>
          {aberto ? 'Fechar histórico' : 'Histórico do tratamento'}
        </button>

        {podeRevogar && !revogando && (
          <button
            type="button"
            className={botao + ' border-red-200 text-red-700'}
            disabled={
              bloqueado || ocupado || requerAtualizacao
            }
            onClick={() => {
              setJustificativa('');
              setReferencia('');
              setCiente(false);
              setErro('');
              setAberto(false);
              setRevogando(true);
            }}
          >
            <Undo2 size={17}/>
            Revogar tratamento
          </button>
        )}

      </div>

      {erro && (
        <p role="alert"
          className="rounded-lg bg-red-50 p-3
          text-sm text-red-800">
          {erro}
        </p>
      )}

      {revogando && (
  <ModalOperacional
    titulo="Revogar tratamento financeiro"
    tamanho="medio"
    ocupado={ocupado}
    fecharComEscape={false}
  >
    <div className="space-y-3">

<form
          onSubmit={confirmarRevogacao}
          className="space-y-3 rounded-lg
            border border-amber-200 bg-amber-50 p-3"
        >

          <h4 className="font-semibold text-amber-900">
            Revogar tratamento financeiro
          </h4>

          <p className="text-sm">
            {item.descricao_original}
            {' — '}{moeda(item.valor)}
          </p>

          <p className="text-xs text-amber-900">
            O tratamento voltará a ficar pendente.
            Os valores originais e o histórico serão preservados.
          </p>

          <fieldset
            disabled={
              ocupado || bloqueado || requerAtualizacao
            }
            className="space-y-3"
          >

            <label className="block space-y-1">
              <span className="text-sm font-medium">
                Motivo obrigatório da revogação
              </span>
              <textarea
                className={campo}
                required
                rows={3}
                minLength={10}
                maxLength={1500}
                value={justificativa}
                onChange={e => {
                  setJustificativa(e.target.value);
                  setCiente(false);
                }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-sm">
                Referência documental (opcional)
              </span>
              <input
                className={campo}
                maxLength={1000}
                value={referencia}
                onChange={e => {
                  setReferencia(e.target.value);
                  setCiente(false);
                }}
              />
            </label>

            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={ciente}
                onChange={e => setCiente(e.target.checked)}
              />
              Confirmo a revogação deste tratamento.
            </label>

            <button
              type="submit"
              className={botao + ' bg-red-700 text-white'}
              disabled={
                !ciente ||
                justificativa.trim().length < 10 ||
                ocupado
              }
            >
              {ocupado
                ? <Loader2 size={17} className="animate-spin"/>
                : <Undo2 size={17}/>}
              Confirmar revogação
            </button>

          </fieldset>

          <button
            type="button"
            className={botao}
            disabled={ocupado}
            onClick={() => setRevogando(false)}
          >
            Cancelar
          </button>

        </form>


      {erro && (

        <p role="alert"

          className="rounded-lg bg-red-50
            p-3 text-sm text-red-800">

          {erro}

        </p>

      )}


    </div>
  </ModalOperacional>
)}


      {aberto && !revogando && (

        <ModalOperacional

          titulo="Histórico do tratamento"

          tamanho="grande"

          ocupado={ocupado}

          fecharComEscape={!ocupado}

          onSolicitarFechamento={() => {

            if (!ocupado) setAberto(false);

          }}

          rodape={

            <div className="flex justify-end">

              <button

                type="button"

                className={botao}

                disabled={ocupado}

                onClick={() => setAberto(false)}

              >

                Fechar histórico

              </button>

            </div>

          }

        >

          <header className="space-y-2 rounded-xl
            border bg-slate-50 p-4">

            <h3 className="text-lg font-bold
              text-blue-950">

              Histórico do tratamento

            </h3>

            <p className="break-words text-sm">

              {item.descricao_original}

            </p>

            <p className="font-semibold">

              {moeda(item.valor)}

            </p>

          </header>

          <div className="space-y-3 border-t pt-3">

          <h4 className="font-semibold text-blue-950">
            Histórico de eventos
          </h4>

          {carregando && (
            <Loader2 className="animate-spin" size={20}/>
          )}

          {erroHistorico && (
            <p className="text-sm text-red-700">
              {erroHistorico}
            </p>
          )}

          {!carregando && !erroHistorico && !eventos.length && (
            <p className="text-sm text-slate-500">
              Nenhum evento nesta página.
            </p>
          )}

          {eventos.map(evento => (
            <div key={evento.id}
              className="space-y-2 rounded-lg border
                bg-slate-50 p-3">

              <div className="flex items-center gap-2">
                {evento.acao === 'validar'
                  ? <CheckCircle2 size={18}
                      className="text-green-700"/>
                  : <Undo2 size={18}
                      className="text-amber-700"/>}

                <span className="font-semibold text-sm">
                  {evento.acao === 'validar'
                    ? 'Tratamento validado'
                    : 'Tratamento revogado'}
                </span>
              </div>

              <p className="text-xs text-slate-500">
                {dataHora(evento.criado_em)}
              </p>

              <p className="text-sm font-medium">
                {moeda(evento.valor_original)}
              </p>

              <p className="text-sm whitespace-pre-wrap
                break-words">
                {evento.justificativa}
              </p>

              <p className="text-xs break-words">
                Referência: {evento.referencia_documental || '—'}
              </p>

              <p className="text-xs break-all">
                Responsável: {evento.usuario_id}
              </p>

              <p className="text-xs break-all">
                Evento: {evento.id}
              </p>

              <details className="text-xs">
                <summary className="cursor-pointer font-medium">
                  Evidências registradas
                </summary>
                <pre className="mt-2 max-h-64
                  overflow-auto rounded bg-white p-2">
                  {JSON.stringify(
                    evento.estado_registro, null, 2
                  )}
                </pre>
              </details>

            </div>
          ))}

          <div className="flex items-center
            justify-between gap-2">

            <button
              type="button"
              className={botao}
              disabled={
                pagina === 0 || carregando ||
                ocupado || bloqueado
              }
              onClick={() => setPagina(v => v - 1)}
            >
              Anterior
            </button>

            <span className="text-xs">
              Página {pagina + 1}
            </span>

            <button
              type="button"
              className={botao}
              disabled={
                eventos.length < LIMITE ||
                carregando || ocupado || bloqueado
              }
              onClick={() => setPagina(v => v + 1)}
            >
              Próxima
            </button>

          </div>
        </div>

        </ModalOperacional>

      )}

    </section>

  );
}
