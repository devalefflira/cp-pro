import ModalOperacional from './ModalOperacional';
import { useMemo, useRef, useState } from 'react';

import {
  ListChecks,
  CheckCircle2,
  Loader2,
  AlertCircle,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const LIMITE = 50;
const PAGINA = 15;

const moeda = valor =>
  Number(valor).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const campo =
  'w-full rounded-lg border bg-white p-2.5 text-sm';

const botao =
  'flex items-center justify-center gap-2 rounded-lg ' +
  'border px-4 py-2.5 text-sm font-medium disabled:opacity-40';


export default function ValidacaoColetivaTratamentos({

  sessao,
  registros,
  permissoes,
  bloqueado,
  construirSnapshot,
  snapshotsIguais,
  converterCentavos,
  onOcupado,
  onConcluir,

}) {

  const [aberto, setAberto] = useState(false);
  const [selecionados, setSelecionados] = useState({});
  const [pagina, setPagina] = useState(0);
  const [justificativa, setJustificativa] = useState('');
  const [referencia, setReferencia] = useState('');
  const [conferido, setConferido] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [requerAtualizacao, setRequerAtualizacao] =
    useState(false);

  const trava = useRef(false);
  const chaveLote = useRef(null);

  const candidatos = useMemo(() =>

    registros.filter(item =>

      ['pendente', 'revogado'].includes(item.situacao) &&

      item.empresa_id === sessao.empresa_id &&

      item.instituicao_id === sessao.instituicao_id &&

      item.conta_bancaria_id === sessao.conta_bancaria_id &&

      item.ativo === true &&

      item.status_identificacao === 'confirmada' &&

      item.status_classificacao === 'classificada' &&

      item.categoria?.ativo === true &&

      item.subcategoria?.ativo === true &&

      Boolean(item.tratamento) &&

      !['titulos_pagos', 'informativo'].includes(
        item.tratamento
      ) &&

      ['entrada', 'saida'].includes(item.natureza) &&

      item.centavos !== 0

    ),

    [registros, sessao]

  );

  const itens = Object.values(selecionados);

  const quantidade = itens.length;

  const creditos = itens.reduce(
    (total, x) => total + Math.max(0, x.item.centavos),
    0
  );

  const debitos = itens.reduce(
    (total, x) => total + Math.max(0, -x.item.centavos),
    0
  );

  const paginas = Math.max(
    1,
    Math.ceil(candidatos.length / PAGINA)
  );

  const paginaAtual = Math.min(pagina, paginas - 1);

  const visiveis = candidatos.slice(
    paginaAtual * PAGINA,
    (paginaAtual + 1) * PAGINA
  );

  const podeEditar =
    permissoes?.editar === true &&
    sessao.status_sessao === 'em_andamento';

  const bloqueio =
    bloqueado || ocupado || requerAtualizacao;


  function invalidarConferencia() {

    setConferido(false);
    chaveLote.current = null;

  }


  function selecionar(item) {

    if (bloqueio || trava.current) return;

    setSelecionados(anteriores => {

      const copia = { ...anteriores };

      if (copia[item.id]) {

        delete copia[item.id];

      } else if (Object.keys(copia).length < LIMITE) {

        copia[item.id] = {
          item,
          justificativa,
          referencia,
          revisado: false,
        };

      }

      return copia;

    });

    invalidarConferencia();

  }


  function selecionarPagina() {

    if (bloqueio || trava.current) return;

    setSelecionados(anteriores => {

      const copia = { ...anteriores };

      for (const item of visiveis) {

        if (Object.keys(copia).length >= LIMITE) break;

        if (!copia[item.id]) {

          copia[item.id] = {
            item,
            justificativa,
            referencia,
            revisado: false,
          };

        }

      }

      return copia;

    });

    invalidarConferencia();

  }


  function alterarItem(id, campo, valor) {

    if (bloqueio || trava.current) return;

    setSelecionados(anteriores => ({

      ...anteriores,

      [id]: {

        ...anteriores[id],

        [campo]: valor,

        ...(campo !== 'revisado'
          ? { revisado: false }
          : {}),

      },

    }));

    invalidarConferencia();

  }


  function aplicarCompartilhados() {

    if (bloqueio || trava.current) return;

    setSelecionados(anteriores =>

      Object.fromEntries(

        Object.entries(anteriores).map(([id, x]) => [

          id,

          {
            ...x,
            justificativa,
            referencia,
            revisado: false,
          },

        ])

      )

    );

    invalidarConferencia();

  }


  const dadosValidos =

    quantidade >= 2 &&

    quantidade <= LIMITE &&

    Number.isSafeInteger(creditos) &&

    Number.isSafeInteger(debitos) &&

    Number.isSafeInteger(creditos + debitos) &&

    itens.every(x =>

      x.revisado === true &&

      x.justificativa.trim().length >= 10 &&

      x.justificativa.trim().length <= 1500 &&

      x.referencia.trim().length <= 1000 &&

      (
        !x.item.subcategoria.exige_documentacao ||
        x.referencia.trim().length > 0
      )

    );


  async function confirmar() {

    if (
      trava.current ||
      bloqueio ||
      !podeEditar ||
      !dadosValidos ||
      !conferido
    ) return;


    // O formulario modal constitui a confirmacao explicita.
    // Preservar as validacoes e a trava financeira abaixo.


    trava.current = true;

    setOcupado(true);
    setErro('');

    onOcupado?.(true);


    try {

      const atuais = new Map(
        candidatos.map(item => [item.id, item])
      );

      const payload = itens.map(x => {

        const item = x.item;

        const atual = atuais.get(item.id);

        if (

          !atual ||

          (atual.ultimoEvento?.id ?? null) !==
            (item.ultimoEvento?.id ?? null) ||

          !snapshotsIguais(

            construirSnapshot(
              item,
              item.categoria,
              item.subcategoria
            ),

            construirSnapshot(
              atual,
              atual.categoria,
              atual.subcategoria
            )

          )

        ) {

          throw new Error(
            'A seleção foi alterada. Atualize o painel.'
          );

        }


        const snapshot = construirSnapshot(

          item,

          item.categoria,

          item.subcategoria

        );

        // PostgreSQL retorna o valor monetario
        // do snapshot como numero JSON.

        snapshot.valor = item.centavos / 100;


        // Preservar microssegundos e o formato
        // UTC usado pelo snapshot do PostgreSQL.

        snapshot.atualizado_em = String(
          snapshot.atualizado_em
        )
          .replace(' ', 'T')
          .replace(/\+00$/, '+00:00')
          .replace(/Z$/, '+00:00')
          .replace(
            /\.(\d+)\+00:00$/,
            (_, fracao) => {

              const limpa = fracao.replace(/0+$/, '');

              return limpa
                ? '.' + limpa + '+00:00'
                : '+00:00';

            }
          );


        return {

          extrato_id: item.id,

          snapshot_esperado: snapshot,

          ultimo_evento_id:
            item.ultimoEvento?.id ?? null,

          justificativa: x.justificativa.trim(),

          referencia_documental:
            x.referencia.trim() || null,

        };

      });


      chaveLote.current ??= crypto.randomUUID();


      const { data, error } = await supabase.rpc(

        'cppro_cb_validar_tratamentos_lote',

        {

          p_sessao_id: sessao.id,

          p_versao_sessao: sessao.versao,

          p_chave_lote: chaveLote.current,

          p_movimentacoes: payload,

        }

      );


      if (error) throw error;


      if (

        data?.status !== 'sucesso' ||

        data.empresa_id !== sessao.empresa_id ||

        data.sessao_id !== sessao.id ||

        data.chave_lote !== chaveLote.current ||

        String(data.versao_sessao) !==
          String(sessao.versao) ||

        data.quantidade_recebida !== quantidade ||

        data.quantidade_validada !== quantidade ||

        data.quantidade_rejeitada !== 0 ||

        data.operacao_atomica !== true ||

        data.validacao_automatica !== false ||

        data.saldo_financeiro_alterado !== false ||

        data.valor_conciliado_preservado !== true ||

        converterCentavos(data.valor_creditos) !==
          creditos ||

        converterCentavos(data.valor_debitos) !==
          debitos ||

        !Array.isArray(data.resultados) ||

        data.resultados.length !== quantidade

      ) {

        throw new Error(
          'Comprovante coletivo incompatível.'
        );

      }


      const enviados = new Map(
        payload.map(x => [x.extrato_id, x])
      );

      const retornados = new Set();


      for (const evento of data.resultados) {

        const original = enviados.get(
          evento.extrato_transacao_id
        );

        const prefixo =

          '[Tratamento coletivo] [Lote: ' +

          chaveLote.current + '] ';


        if (

          !original ||

          retornados.has(evento.extrato_transacao_id) ||

          !evento.id ||

          evento.empresa_id !== sessao.empresa_id ||

          evento.sessao_id !== sessao.id ||

          evento.acao !== 'validar' ||

          evento.justificativa !==
            prefixo + original.justificativa ||

          evento.referencia_documental !==
            original.referencia_documental ||

          !snapshotsIguais(

            evento.estado_registro,

            original.snapshot_esperado

          )

        ) {

          throw new Error(
            'Evento de tratamento coletivo incompatível.'
          );

        }

        retornados.add(evento.extrato_transacao_id);

      }


      setSelecionados({});
      setConferido(false);
      setAberto(false);

      chaveLote.current = null;

      onConcluir?.(data);


    } catch (e) {

      setErro(

        (e.message || 'Falha na validação coletiva.') +

        ' Atualize o painel e consulte o histórico ' +

        'antes de tentar novamente.'

      );

      setRequerAtualizacao(true);
      setConferido(false);

    } finally {

      trava.current = false;

      setOcupado(false);

      onOcupado?.(false);

    }

  }


  if (!podeEditar) return null;


  return (

    <section className="space-y-3 rounded-xl
      border border-blue-200 bg-slate-50 p-4">

      <div className="flex flex-wrap
        items-center justify-between gap-3">

        <div>

          <h4 className="flex items-center gap-2
            font-semibold text-blue-950">

            <ListChecks size={20}/>
            Validação coletiva

          </h4>

          <p className="text-xs text-slate-500">

            {candidatos.length} movimentação(ões)
            disponível(is) nos filtros atuais.

          </p>

        </div>

        <button

          type="button"

          className={botao}

          disabled={bloqueio}

          onClick={() => setAberto(v => !v)}

        >

          Selecionar movimentações

        </button>

      </div>



      {aberto && (

        <ModalOperacional

          titulo="Validação coletiva de tratamentos"

          tamanho="grande"

          ocupado={ocupado}

          fecharComEscape={false}

          rodape={

            <div className="flex flex-wrap
              items-center justify-between gap-3">

              <p className="text-xs text-slate-500">
                De 2 a 50 movimentações. Conferência individual obrigatória.
              </p>

              <button

                type="button"

                disabled={ocupado}

                className={botao}

                onClick={() => {

                  if (
                    trava.current ||
                    (ocupado)
                  ) return;

                  setAberto(false);

                }}

              >

                Fechar

              </button>

            </div>

          }

        >

          <div className="space-y-4">

            <h3 className="text-lg font-bold
              text-blue-950">

              Validação coletiva de tratamentos

            </h3>

            {erro && (

            <p role="alert"
              className="flex items-start gap-2
                rounded-lg bg-red-50 p-3
                text-sm text-red-800">

              <AlertCircle size={18}/>
              {erro}

            </p>

          )}


          <fieldset disabled={bloqueio}
            className="space-y-3">

            <div className="flex flex-wrap gap-2">

              <button type="button"

                className={botao}

                onClick={selecionarPagina}

                disabled={quantidade >= LIMITE}

              >

                Selecionar página

              </button>

              <button type="button"

                className={botao}

                onClick={() => {

                  setSelecionados({});

                  invalidarConferencia();

                }}

              >

                Limpar seleção

              </button>

            </div>


            {visiveis.map(item => (

              <label key={item.id}
                className="flex items-center
                  gap-3 rounded-lg border bg-white p-3">

                <input type="checkbox"

                  checked={Boolean(selecionados[item.id])}

                  disabled={

                    !selecionados[item.id] &&

                    quantidade >= LIMITE

                  }

                  onChange={() => selecionar(item)}

                />

                <div className="min-w-0 flex-1">

                  <p className="break-words text-sm">

                    {item.descricao_original}

                  </p>

                  <p className="text-xs text-slate-500">

                    {item.data_transacao.split('-')
                      .reverse().join('/')}

                    {' | '}

                    {item.subcategoria.nome}

                  </p>

                </div>

                <span className="text-sm font-semibold">

                  {moeda(item.centavos / 100)}

                </span>

              </label>

            ))}


            <div className="flex items-center
              justify-between gap-2">

              <button type="button"

                className={botao}

                disabled={paginaAtual === 0}

                onClick={() => setPagina(paginaAtual - 1)}

              >

                Anterior

              </button>

              <span className="text-xs">

                Página {paginaAtual + 1} de {paginas}

              </span>

              <button type="button"

                className={botao}

                disabled={paginaAtual + 1 >= paginas}

                onClick={() => setPagina(paginaAtual + 1)}

              >

                Próxima

              </button>

            </div>


            {quantidade > 0 && (

              <>

                <div className="grid grid-cols-2
                  gap-3 rounded-lg border bg-white p-3">

                  <p className="text-sm">

                    Selecionados: <b>{quantidade}/50</b>

                  </p>

                  <p className="text-sm">

                    Total: <b>{moeda(
                      (creditos + debitos) / 100
                    )}</b>

                  </p>

                  <p className="text-sm text-green-700">

                    Créditos: {moeda(creditos / 100)}

                  </p>

                  <p className="text-sm text-red-700">

                    Débitos: {moeda(debitos / 100)}

                  </p>

                </div>


                <label className="block space-y-1">

                  <span className="text-sm font-medium">

                    Justificativa compartilhada

                  </span>

                  <textarea

                    className={campo}

                    rows={2}

                    maxLength={1500}

                    value={justificativa}

                    onChange={e =>

                      setJustificativa(e.target.value)

                    }

                  />

                </label>


                <label className="block space-y-1">

                  <span className="text-sm font-medium">

                    Referência documental compartilhada

                  </span>

                  <input

                    className={campo}

                    maxLength={1000}

                    value={referencia}

                    onChange={e =>

                      setReferencia(e.target.value)

                    }

                  />

                </label>


                <button type="button"

                  className={botao}

                  onClick={aplicarCompartilhados}

                >

                  Aplicar aos selecionados

                </button>


                <h5 className="font-semibold text-blue-950">

                  Conferência individual

                </h5>


                {itens.map(x => (

                  <div key={x.item.id}
                    className="space-y-2 rounded-lg
                      border bg-white p-3">

                    <p className="text-sm font-semibold">

                      {x.item.descricao_original}

                      {' — '}

                      {moeda(x.item.centavos / 100)}

                    </p>

                    <p className="text-xs text-slate-500">

                      {x.item.data_transacao}

                      {' | '}

                      {x.item.categoria.nome}

                      {' | '}

                      {x.item.subcategoria.nome}

                    </p>

                    <label className="block space-y-1">

                      <span className="text-xs font-medium">

                        Justificativa obrigatória

                      </span>

                      <textarea

                        className={campo}

                        rows={2}

                        maxLength={1500}

                        value={x.justificativa}

                        onChange={e => alterarItem(

                          x.item.id,

                          'justificativa',

                          e.target.value

                        )}

                      />

                    </label>

                    <label className="block space-y-1">

                      <span className="text-xs font-medium">

                        Referência documental

                        {x.item.subcategoria.exige_documentacao

                          ? ' (obrigatória)'

                          : ' (opcional)'}

                      </span>

                      <input

                        className={campo}

                        maxLength={1000}

                        value={x.referencia}

                        onChange={e => alterarItem(

                          x.item.id,

                          'referencia',

                          e.target.value

                        )}

                      />

                    </label>

                    <label className="flex items-center
                      gap-2 text-sm">

                      <input type="checkbox"

                        checked={x.revisado}

                        onChange={e => alterarItem(

                          x.item.id,

                          'revisado',

                          e.target.checked

                        )}

                      />

                      Movimentação e evidências conferidas

                    </label>

                    <button type="button"

                      className="text-xs text-red-700"

                      onClick={() => selecionar(x.item)}

                    >

                      Remover da seleção

                    </button>

                  </div>

                ))}


                <label className="flex items-start gap-2
                  rounded-lg border bg-white p-3 text-sm">

                  <input type="checkbox"

                    checked={conferido}

                    onChange={e => setConferido(e.target.checked)}

                    className="mt-1"

                  />

                  Autorizo a validação de todas as
                  movimentações selecionadas.

                </label>


                <button type="button"

                  className={botao +
                    ' bg-green-700 text-white'}

                  disabled={

                    bloqueio ||

                    !dadosValidos ||

                    !conferido

                  }

                  onClick={confirmar}

                >

                  <CheckCircle2 size={18}/>

                  Confirmar {quantidade} tratamentos

                </button>

              </>

            )}

          </fieldset>


          {ocupado && (

            <p className="flex items-center gap-2 text-sm">

              <Loader2 size={18} className="animate-spin"/>

              Validando lote...

            </p>

          )}

          <p className="text-xs text-slate-500">

            A validação coletiva não altera saldos
            financeiros nem cria conciliações de títulos.

          </p>



          </div>

        </ModalOperacional>

      )}

    </section>


  );

}
