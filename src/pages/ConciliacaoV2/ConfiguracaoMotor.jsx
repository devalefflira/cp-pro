import ModalOperacional from './ModalOperacional';
import { useEffect, useRef, useState } from 'react';

import {
  Settings,
  ShieldCheck,
  Save,
  RefreshCw,
  Loader2,
} from 'lucide-react';

import { supabase } from '../../services/supabase.js';

const MODALIDADES = [
  ['habilitar_1_1', '1:1', 'Correspondência direta'],
  ['habilitar_1_n', '1:N', 'Pagamento agrupado'],
  ['habilitar_n_1', 'N:1', 'Pagamento fracionado'],
  ['habilitar_n_m', 'N:M', 'Correspondência múltipla'],
];

const NUMERICOS = [
  ['janela_dias_anterior', 'Dias anteriores', 0, 30, 1],
  ['janela_dias_posterior', 'Dias posteriores', 0, 30, 1],
  ['pontuacao_minima_sugestao', 'Pontuação mínima', 0, 100, 0.01],
  ['max_candidatos_por_registro', 'Candidatos por registro', 1, 500, 1],
  ['max_extratos_por_grupo', 'Extratos por grupo', 1, 20, 1],
  ['max_titulos_por_grupo', 'Títulos por grupo', 1, 20, 1],
  ['max_combinacoes_por_busca', 'Limite de combinações', 1, 100000, 1],
  ['tamanho_lote', 'Registros por lote de pesquisa', 1, 1000, 1],
];

const campo = `
  w-full rounded-lg border border-slate-300
  bg-white px-3 py-2.5 text-sm
  disabled:bg-slate-100 disabled:opacity-60
`;

const botao = `
  flex items-center justify-center gap-2
  rounded-lg border px-4 py-2.5 text-sm
  font-medium disabled:opacity-40
`;

export default function ConfiguracaoMotor({
  sessao,
  dados,
  bloqueado,
  onAlterar,
}) {
  const [aberto, setAberto] = useState(false);

  const [ciente, setCiente] = useState(false);

  const [descartarAoFechar, setDescartarAoFechar] =
    useState(false);

  const [requerRecarga, setRequerRecarga] =
    useState(false);


  const [original, setOriginal] = useState(null);
  const [formulario, setFormulario] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  const trava = useRef(false);
  const montado = useRef(true);

  const administrador =
    dados?.permissoes?.administrador === true &&
    dados?.permissoes?.editar === true;

  useEffect(() => {
    montado.current = true;

    return () => {
      montado.current = false;
    };
  }, []);

  const alterado = Boolean(
    original &&
    formulario &&
    JSON.stringify(original) !==
      JSON.stringify(formulario)
  );

  const contextoValido =
    original?.empresa_id === sessao.empresa_id &&
    formulario?.empresa_id === sessao.empresa_id;

  function fecharPainel() {

    if (trava.current || ocupado) return;

    if (alterado) {

      setDescartarAoFechar(true);
      setCiente(false);

      return;

    }

    setAberto(false);
    setDescartarAoFechar(false);
    setCiente(false);

  }

  async function carregar() {
    if (trava.current || bloqueado) return;

    trava.current = true;
    setOcupado(true);
    setErro('');
    setSucesso('');
    setCiente(false);
    setDescartarAoFechar(false);

    try {
      const { data, error } = await supabase
        .from('cb_config_motor')
        .select('*')
        .eq('empresa_id', sessao.empresa_id)
        .single();

      if (error) throw error;

      if (
        data?.empresa_id !== sessao.empresa_id ||
        !Number.isInteger(data?.versao)
      ) {
        throw new Error('Configuração inválida.');
      }

      if (montado.current) {
        setOriginal(data);
        setFormulario({ ...data });
        setRequerRecarga(false);
      }

    } catch (e) {
      if (montado.current) {
        setOriginal(null);
        setFormulario(null);
        setErro(e.message || 'Erro ao consultar o motor.');
      }
    } finally {
      trava.current = false;

      if (montado.current) {
        setOcupado(false);
      }
    }
  }

  function alterar(chave, valor) {
    if (!administrador || trava.current || bloqueado) {
      return;
    }

    setCiente(false);
    setDescartarAoFechar(false);

    setFormulario(atual => ({
      ...atual,
      [chave]: valor,
    }));

    setSucesso('');
  }

  function abrirPainel() {
    if (aberto) {
      fecharPainel();
      return;
    }

    setAberto(true);
    carregar();
  }

  async function salvar(evento) {
    evento.preventDefault();

    if (
      !administrador ||
      !original ||
      !formulario ||
      !contextoValido ||
      !ciente ||
      descartarAoFechar ||
      requerRecarga ||
      trava.current ||
      bloqueado
    ) {
      return;
    }

    setErro('');
    setSucesso('');

    const parametros = {
      motor_habilitado: formulario.motor_habilitado,
      gerar_sugestoes: formulario.gerar_sugestoes,
      confirmar_automaticamente: false,
      exigir_identidade_confirmada: true,
      exigir_classificacao_confirmada: true,
      tolerancia_monetaria: 0,
    };

    for (const [chave] of MODALIDADES) {
      parametros[chave] = formulario[chave];
    }

    for (const [chave, titulo, min, max, passo] of NUMERICOS) {
      const bruto = formulario[chave];
      const valor = Number(bruto);

      if (
        bruto === '' ||
        bruto === null ||
        bruto === undefined ||
        !Number.isFinite(valor) ||
        valor < min ||
        valor > max ||
        (passo === 1 && !Number.isInteger(valor))
      ) {
        setErro('Parâmetro inválido: ' + titulo);
        return;
      }

      parametros[chave] = valor;
    }

    if (
      parametros.motor_habilitado &&
      parametros.gerar_sugestoes &&
      !MODALIDADES.some(([chave]) => parametros[chave])
    ) {
      setErro('Habilite pelo menos uma modalidade.');
      return;
    }

    // A ciencia registrada no formulario modal
    // substitui a confirmacao nativa.

    setCiente(false);

    trava.current = true;
    setOcupado(true);

    try {
      const { data, error } = await supabase.rpc(
        'cppro_cb_atualizar_config_motor',
        {
          p_versao_esperada: original.versao,
          p_parametros: parametros,
        }
      );

      if (error) throw error;

      const config = data?.configuracao;

      if (
        data?.status !== 'sucesso' ||
        config?.empresa_id !== sessao.empresa_id ||
        !Number.isInteger(config?.versao) ||
        config.confirmar_automaticamente !== false ||
        config.exigir_identidade_confirmada !== true ||
        config.exigir_classificacao_confirmada !== true ||
        Number(config.tolerancia_monetaria) !== 0
      ) {
        throw new Error(
          'Resposta inesperada. Recarregue a configuração.'
        );
      }

      if (montado.current) {
        setOriginal(config);
        setFormulario({ ...config });

        setSucesso(
          data.alterado
            ? 'Configuração salva com sucesso.'
            : 'Nenhuma alteração necessária.'
        );

        if (data.alterado) onAlterar?.();
      }

    } catch (e) {
      if (montado.current) {

        setRequerRecarga(true);
        setCiente(false);

        setErro(
          e.code === '40001'
            ? 'Configuração desatualizada. Recarregue antes de salvar.'
            : e.message || 'Erro ao salvar configuração.'
        );
      }
    } finally {
      trava.current = false;

      if (montado.current) {
        setOcupado(false);
      }
    }
  }

  function checkbox(chave, titulo, descricao) {
    return (
      <label className="flex items-start gap-3
        rounded-lg border bg-white p-3">

        <input
          type="checkbox"
          checked={formulario[chave] === true}
          onChange={e =>
            alterar(chave, e.target.checked)
          }
          className="mt-1 h-4 w-4 text-blue-700"
        />

        <span>
          <span className="block text-sm font-medium">
            {titulo}
          </span>

          <span className="mt-1 block text-xs text-slate-500">
            {descricao}
          </span>
        </span>

      </label>
    );
  }

  return (
    <section className="space-y-4 rounded-xl
      border bg-white p-4">

      <div className="flex flex-wrap items-center
        justify-between gap-3">

        <div>
          <h3 className="flex items-center gap-2
            font-semibold text-blue-950">
            <Settings size={20}/>
            Configuração do motor de conciliação
          </h3>

          <p className="mt-1 text-xs text-slate-500">
            Parâmetros de correspondência da empresa atual.
          </p>
        </div>

        <button
          type="button"
          className={botao}
          disabled={ocupado || bloqueado}
          onClick={abrirPainel}
        >
          Configurar motor
        </button>

      </div>


      {aberto && (

        <ModalOperacional

          titulo="Configuração do motor inteligente"

          tamanho="grande"

          ocupado={ocupado}

          fecharComEscape={false}

          rodape={
            <div className="flex flex-wrap
              items-center justify-between gap-2">

              <p className="text-xs text-slate-500">

                {alterado
                  ? 'Existem alterações não salvas.'
                  : 'Configuração da empresa atual.'}

              </p>

              <button type="button"

                className={botao}

                disabled={ocupado}

                onClick={fecharPainel}

              >

                Fechar configuração

              </button>

            </div>
}

        >

          <div className="space-y-4">

            <h3 className="text-lg font-bold
              text-blue-950">

              Configuração do motor inteligente

            </h3>

            <p className="rounded-lg bg-blue-50
            p-3 text-xs text-blue-900">
            Configuração compartilhada por todos os bancos
            e sessões da empresa operacional atual.
          </p>

          <button
            type="button"
            disabled={
              ocupado ||
              bloqueado ||
              descartarAoFechar ||
              (alterado && !requerRecarga)
            }
            className={botao}
            onClick={carregar}
          >
            <RefreshCw size={16}/>
            Recarregar configuração
          </button>

          {!administrador && (
            <p className="rounded-lg bg-amber-50
              p-3 text-sm text-amber-800">
              Somente o administrador principal
              pode alterar os parâmetros do motor.
            </p>
          )}

          {erro && (
            <p role="alert" className="rounded-lg
              bg-red-50 p-3 text-sm text-red-700">
              {erro}
            </p>
          )}

          {sucesso && (
            <p role="status" className="rounded-lg
              bg-green-50 p-3 text-sm text-green-800">
              {sucesso}
            </p>
          )}

          {ocupado && (
            <Loader2 className="animate-spin text-blue-900"/>
          )}


          {descartarAoFechar && (

            <div role="alert"
              className="space-y-3 rounded-xl
                border border-amber-200
                bg-amber-50 p-4">

              <h4 className="font-semibold
                text-amber-950">

                Existem alterações não salvas

              </h4>

              <p className="text-sm text-amber-900">

                Deseja descartar os parâmetros
                modificados e fechar a configuração?

              </p>

              <div className="flex flex-wrap gap-2">

                <button type="button"

                  className={botao}

                  onClick={() =>
                    setDescartarAoFechar(false)
                  }

                >

                  Continuar editando

                </button>

                <button type="button"

                  className={botao +
                    ' border-red-200 text-red-700'}

                  disabled={ocupado}

                  onClick={() => {

                    if (trava.current) return;

                    setFormulario({ ...original });
                    setCiente(false);
                    setDescartarAoFechar(false);
                    setAberto(false);

                  }}

                >

                  Descartar e fechar

                </button>

              </div>

            </div>

          )}

          {formulario &&
            contextoValido && (


            <form onSubmit={salvar} className="space-y-4">

              <p className="text-xs text-slate-500">
                Versão vigente: {original.versao}
                {' | Motor: '}
                {original.motor_habilitado
                  ? 'Habilitado'
                  : 'Desabilitado'}
              </p>

              <fieldset
                disabled={
                  !administrador ||
                  ocupado ||
                  bloqueado ||
                  requerRecarga ||
                  descartarAoFechar
                }
                className="space-y-4"
              >

                <div className="grid gap-3 md:grid-cols-2">

                  {checkbox(
                    'motor_habilitado',
                    'Habilitar motor',
                    'Autoriza a utilização do motor.'
                  )}

                  {checkbox(
                    'gerar_sugestoes',
                    'Gerar sugestões',
                    'Pesquisar correspondências financeiras.'
                  )}

                </div>

                <h4 className="font-semibold text-blue-950">
                  Modalidades de correspondência
                </h4>

                <div className="grid gap-3
                  sm:grid-cols-2 lg:grid-cols-4">

                  {MODALIDADES.map(([chave, titulo, descricao]) => (
                    <div key={chave}>
                      {checkbox(chave, titulo, descricao)}
                    </div>
                  ))}

                </div>

                <p className="text-xs text-amber-700">
                  Durante a homologação, habilite as
                  modalidades combinatórias progressivamente.
                </p>

                <h4 className="font-semibold text-blue-950">
                  Parâmetros de pesquisa
                </h4>

                <div className="grid gap-3
                  sm:grid-cols-2 lg:grid-cols-4">

                  {NUMERICOS.map(
                    ([chave, titulo, min, max, passo]) => (

                      <label key={chave}
                        className="block space-y-1">

                        <span className="text-xs font-medium">
                          {titulo}
                        </span>

                        <input
                          type="number"
                          required
                          min={min}
                          max={max}
                          step={passo}
                          className={campo}
                          value={formulario[chave] ?? ''}
                          onChange={e =>
                            alterar(chave, e.target.value)
                          }
                        />

                      </label>

                    )
                  )}

                </div>

                <div className="space-y-2 rounded-xl
                  border bg-slate-50 p-4">

                  <h4 className="flex items-center gap-2
                    font-semibold text-blue-950">
                    <ShieldCheck size={19}/>
                    Proteções obrigatórias
                  </h4>

                  {[
                    'Identidade confirmada',
                    'Classificação confirmada',
                    'Tolerância monetária: R$ 0,00',
                    'Confirmação automática desabilitada',
                  ].map(titulo => (
                    <p key={titulo}
                      className="flex items-center gap-2
                        text-sm text-slate-700">
                      <ShieldCheck
                        size={15}
                        className="text-emerald-700"
                      />
                      {titulo}
                    </p>
                  ))}

                </div>


                <label className="flex items-start
                  gap-3 rounded-xl border
                  border-amber-200 bg-amber-50 p-4">

                  <input

                    type="checkbox"

                    checked={ciente}

                    onChange={e =>
                      setCiente(e.target.checked)
                    }

                    className="mt-1"

                  />

                  <span className="text-sm
                    text-amber-950">

                    Confirmo os parâmetros informados
                    e estou ciente de que a alteração
                    valerá para toda a empresa atual,
                    abrangendo todos os seus bancos
                    e sessões.

                  </span>

                </label>

                <div className="flex flex-wrap gap-2">

                  <button
                    type="submit"
                    disabled={
                      !ciente ||
                      !contextoValido ||
                      requerRecarga
                    }
                    className={botao +
                      ' bg-[#00365e] text-white'}
                  >
                    <Save size={17}/>
                    Salvar configuração
                  </button>

                  <button
                    type="button"
                    className={botao}
                    onClick={() => {
                      setFormulario({ ...original });
                      setCiente(false);
                      setErro('');
                      setSucesso('');
                    }}
                  >
                    Descartar alterações
                  </button>

                </div>

              </fieldset>

              <p className="text-xs text-slate-500">
                Salvar parâmetros não cria grupos,
                não executa pesquisas e não confirma
                conciliações financeiras.
              </p>

            </form>
          )}



          </div>

        </ModalOperacional>

      )}

    </section>

  );
}
