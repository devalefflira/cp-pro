import { useEffect, useState } from 'react';

import {
  Plus,
  Search,
  Pencil,
  FlaskConical,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

import Painel from './Painel';
import EstadoModulo from './EstadoModulo';

import FormularioBancario, {
  Campo,
  classeCampo,
} from './FormularioBancario';

import {
  consultarClassificacao,
  salvarDescricaoPadrao,
  criarRegraClassificacao,
  preverRegraClassificacao,
} from '../../../services/conciliacaoV2Service';

const BOTAO =
  'inline-flex items-center gap-2 rounded-lg border ' +
  'bg-white px-3 py-2 text-xs font-semibold ' +
  'text-primary hover:bg-blue-50 disabled:opacity-40';

const NATUREZAS = [
  ['entrada', 'Entrada'],
  ['saida', 'Saída'],
  ['informativo', 'Informativo'],
];

function Natureza({ valor, onChange, disabled }) {
  return (
    <Campo titulo="Natureza" obrigatorio>
      <select
        required
        disabled={disabled}
        className={classeCampo}
        value={valor}
        onChange={e => onChange(e.target.value)}
      >
        {NATUREZAS.map(([id, nome]) => (
          <option key={id} value={id}>
            {nome}
          </option>
        ))}
      </select>
    </Campo>
  );
}

function DescricaoForm({
  empresaId,
  banco,
  registro,
  onClose,
  onSuccess,
}) {
  const [dados, setDados] = useState({
    descricao_original:
      registro?.descricao_original ?? '',
    descricao_normalizada:
      registro?.descricao_normalizada ?? '',
    natureza: registro?.natureza ?? 'saida',
    observacoes: registro?.observacoes ?? '',
  });

  function alterar(campo, valor) {
    setDados(atual => ({
      ...atual,
      [campo]: valor,
    }));
  }

  async function salvar() {
    await salvarDescricaoPadrao(
      empresaId,
      banco.id,
      dados,
      registro
    );

    onSuccess('Descrição salva com sucesso.');
  }

  return (
    <FormularioBancario
      titulo={
        registro
          ? 'Editar observações da descrição'
          : 'Nova descrição bancária'
      }
      descricao={banco.nome}
      onClose={onClose}
      onSubmit={salvar}
    >
      <Campo titulo="Descrição original" obrigatorio>
        <textarea
          required
          disabled={Boolean(registro)}
          rows={3}
          maxLength={1000}
          className={classeCampo}
          value={dados.descricao_original}
          onChange={e => alterar(
            'descricao_original',
            e.target.value
          )}
        />
      </Campo>

      <Campo titulo="Descrição padronizada" obrigatorio>
        <input
          required
          disabled={Boolean(registro)}
          maxLength={1000}
          className={classeCampo}
          value={dados.descricao_normalizada}
          onChange={e => alterar(
            'descricao_normalizada',
            e.target.value
          )}
        />
      </Campo>

      <Natureza
        valor={dados.natureza}
        disabled={Boolean(registro)}
        onChange={valor => alterar('natureza', valor)}
      />

      <Campo titulo="Observações">
        <textarea
          rows={3}
          className={classeCampo}
          value={dados.observacoes}
          onChange={e => alterar(
            'observacoes',
            e.target.value
          )}
        />
      </Campo>

      <p className="text-xs text-gray-500">
        A identidade das descrições existentes será
        preservada para evitar alterações indevidas
        em registros históricos.
      </p>
    </FormularioBancario>
  );
}

function RegraForm({
  dadosModulo,
  banco,
  descricao,
  onClose,
  onSuccess,
}) {
  const [categoriaId, setCategoriaId] = useState('');
  const [subcategoriaId, setSubcategoriaId] = useState('');

  const [dados, setDados] = useState({
    nome: '',
    padrao: descricao?.descricao_normalizada ?? '',
    tipo_correspondencia: 'exata',
    natureza: descricao?.natureza ?? 'saida',
    prioridade: 100,
  });

  const categorias = dadosModulo.categorias.filter(
    item => item.ativo
  );

  const subcategorias = dadosModulo.subcategorias.filter(
    item =>
      item.ativo &&
      item.categoria_id === categoriaId
  );

  function alterar(campo, valor) {
    setDados(atual => ({
      ...atual,
      [campo]: valor,
    }));
  }

  async function salvar() {
    await criarRegraClassificacao(
      dadosModulo.empresa.id,
      banco.id,
      dados,
      subcategorias.find(
        item => item.id === subcategoriaId
      )
    );

    onSuccess('Regra cadastrada sem aplicação automática.');
  }

  return (
    <FormularioBancario
      titulo="Nova regra de classificação"
      descricao={banco.nome}
      onClose={onClose}
      onSubmit={salvar}
    >
      <Campo titulo="Nome da regra" obrigatorio>
        <input
          required
          maxLength={150}
          className={classeCampo}
          value={dados.nome}
          onChange={e => alterar('nome', e.target.value)}
          placeholder="Ex.: Pagamentos de fornecedores"
        />
      </Campo>

      <Campo titulo="Padrão da descrição" obrigatorio>
        <textarea
          required
          rows={3}
          className={classeCampo}
          value={dados.padrao}
          onChange={e => alterar('padrao', e.target.value)}
          placeholder="Descrição encontrada no extrato"
        />
      </Campo>

      <div className="grid gap-3 sm:grid-cols-2">
        <Campo titulo="Tipo de correspondência" obrigatorio>
          <select
            className={classeCampo}
            value={dados.tipo_correspondencia}
            onChange={e => alterar(
              'tipo_correspondencia',
              e.target.value
            )}
          >
            <option value="exata">
              Correspondência exata
            </option>
            <option value="prefixo">
              Começa com
            </option>
            <option value="contem">
              Contém
            </option>
          </select>
        </Campo>

        <Natureza
          valor={dados.natureza}
          onChange={valor => alterar('natureza', valor)}
        />
      </div>

      <Campo titulo="Categoria" obrigatorio>
        <select
          required
          className={classeCampo}
          value={categoriaId}
          onChange={e => {
            setCategoriaId(e.target.value);
            setSubcategoriaId('');
          }}
        >
          <option value="">Selecione</option>

          {categorias.map(item => (
            <option key={item.id} value={item.id}>
              {item.codigo} — {item.nome}
            </option>
          ))}
        </select>
      </Campo>

      <Campo titulo="Subcategoria" obrigatorio>
        <select
          required
          className={classeCampo}
          value={subcategoriaId}
          onChange={e => setSubcategoriaId(e.target.value)}
        >
          <option value="">Selecione</option>

          {subcategorias.map(item => (
            <option key={item.id} value={item.id}>
              {item.codigo} — {item.nome}
            </option>
          ))}
        </select>
      </Campo>

      {subcategoriaId && (
        <div className="rounded-lg border bg-gray-50 p-3 text-sm">
          Tratamento: {
            subcategorias.find(
              item => item.id === subcategoriaId
            )?.tratamento
          }
        </div>
      )}

      <Campo titulo="Prioridade" obrigatorio>
        <input
          required
          type="number"
          min={1}
          max={1000}
          className={classeCampo}
          value={dados.prioridade}
          onChange={e => alterar(
            'prioridade',
            e.target.value
          )}
        />
      </Campo>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
        A regra será cadastrada sem aplicação automática.
        Sua efetividade deverá ser analisada antes da
        homologação.
      </div>
    </FormularioBancario>
  );
}

function SimulacaoForm({ regra, onClose }) {
  const [inicio, setInicio] = useState('');
  const [fim, setFim] = useState('');
  const [resultado, setResultado] = useState(null);

  async function simular() {
    const resposta = await preverRegraClassificacao(
      regra.id,
      inicio,
      fim
    );

    setResultado(resposta);
  }

  return (
    <FormularioBancario
      titulo="Simular regra de classificação"
      descricao={regra.nome}
      onClose={onClose}
      onSubmit={simular}
      submitLabel="Simular regra"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo titulo="Data inicial" obrigatorio>
          <input
            required
            type="date"
            className={classeCampo}
            value={inicio}
            onChange={e => {
              setInicio(e.target.value);
              setResultado(null);
            }}
          />
        </Campo>

        <Campo titulo="Data final" obrigatorio>
          <input
            required
            type="date"
            min={inicio || undefined}
            className={classeCampo}
            value={fim}
            onChange={e => {
              setFim(e.target.value);
              setResultado(null);
            }}
          />
        </Campo>
      </div>

      <p className="text-xs text-gray-500">
        A simulação não altera os extratos financeiros.
      </p>

      {resultado && (
        <div className="rounded-lg border bg-gray-50 p-4">
          <h4 className="mb-3 text-sm font-bold text-primary">
            Resultado da simulação
          </h4>

          <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">
            {JSON.stringify(resultado, null, 2)}
          </pre>
        </div>
      )}
    </FormularioBancario>
  );
}

function ListaClassificacao({
  dados,
  banco,
  tipo,
}) {
  const [pagina, setPagina] = useState(0);
  const [revisao, setRevisao] = useState(0);
  const [estado, setEstado] = useState(null);
  const [busca, setBusca] = useState('');
  const [formulario, setFormulario] = useState(null);
  const [mensagem, setMensagem] = useState('');

  const podeEditar =
    dados.permissoes.editar === true;

  const descricoes = tipo === 'descricoes';

  useEffect(() => {
    const controller = new AbortController();
    let ativo = true;

    consultarClassificacao({
      empresaId: dados.empresa.id,
      instituicaoId: banco.id,
      tipo,
      pagina,
      signal: controller.signal,
    })
      .then(resultado => {
        if (ativo) {
          setEstado({
            pagina,
            revisao,
            resultado,
            erro: null,
          });
        }
      })
      .catch(error => {
        if (ativo && !controller.signal.aborted) {
          setEstado({
            pagina,
            revisao,
            resultado: null,
            erro: error.message || 'Falha na consulta.',
          });
        }
      });

    return () => {
      ativo = false;
      controller.abort();
    };
  }, [
    dados.empresa.id,
    banco.id,
    tipo,
    pagina,
    revisao,
  ]);

  function atualizar() {
    setRevisao(valor => valor + 1);
  }

  function concluir(texto) {
    setFormulario(null);
    setMensagem(texto);
    setPagina(0);
    atualizar();
  }

  const carregando =
    estado?.pagina !== pagina ||
    estado?.revisao !== revisao;

  const resultado = carregando
    ? null
    : estado?.resultado;

  const termo = busca.trim().toLowerCase();

  const registros = (resultado?.registros ?? []).filter(
    item => [
      item.nome,
      item.padrao,
      item.descricao_original,
      item.descricao_normalizada,
      item.status_regra,
    ].some(
      valor => String(valor ?? '')
        .toLowerCase()
        .includes(termo)
    )
  );

  const paginas = Math.max(
    1,
    Math.ceil((resultado?.total ?? 0) / 25)
  );

  return (
    <Painel
      titulo={
        descricoes
          ? 'Dicionário de descrições bancárias'
          : 'Regras de classificação'
      }
      descricao={
        `Instituição: ${banco.nome}`
      }
    >
      <div className="space-y-4">
        {mensagem && (
          <div
            role="status"
            className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
          >
            {mensagem}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-0 flex-1">
            <Search
              size={17}
              className="absolute left-3 top-3 text-gray-400"
            />

            <input
              type="search"
              aria-label="Pesquisar nesta página"
              placeholder="Pesquisar nesta página..."
              className="w-full rounded-lg border py-2.5 pl-10 pr-3 text-sm"
              value={busca}
              onChange={e => setBusca(e.target.value)}
            />
          </div>

          <button
            type="button"
            className={BOTAO}
            onClick={atualizar}
          >
            <RefreshCw size={15} />
            Atualizar
          </button>

          {podeEditar && banco.ativo && (
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white"
              onClick={() => setFormulario({
                tipo: descricoes ? 'descricao' : 'regra',
              })}
            >
              <Plus size={16} />

              {descricoes
                ? 'Nova descrição'
                : 'Nova regra'}
            </button>
          )}
        </div>

        {carregando && (
          <EstadoModulo
            tipo="carregando"
            titulo="Consultando registros"
          />
        )}

        {!carregando && estado?.erro && (
          <EstadoModulo
            tipo="erro"
            titulo="Falha na consulta"
            descricao={estado.erro}
            onRetry={atualizar}
          />
        )}

        {resultado && (
          <>
            <p className="text-xs text-gray-500">
              {resultado.total} registro(s) no banco
              {' · '}
              {registros.length} exibido(s) nesta página
            </p>

            {!registros.length && (
              <EstadoModulo
                titulo="Nenhum registro encontrado"
                descricao="Os registros importados e cadastrados aparecerão nesta área."
              />
            )}

            <div className="space-y-3">
              {registros.map(item => {
                const categoria = dados.categorias.find(
                  c => c.id === item.categoria_id
                );

                const subcategoria = dados.subcategorias.find(
                  s => s.id === item.subcategoria_id
                );

                return (
                  <article
                    key={item.id}
                    className="rounded-xl border p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h4 className="break-words text-sm font-bold text-primary">
                          {descricoes
                            ? item.descricao_original
                            : item.nome}
                        </h4>

                        <p className="mt-2 break-words text-sm text-gray-600">
                          {descricoes
                            ? item.descricao_normalizada
                            : item.padrao}
                        </p>
                      </div>

                      <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-700">
                        {descricoes
                          ? item.status_classificacao
                          : item.status_regra}
                      </span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-3 text-xs lg:grid-cols-4">
                      <div>
                        <p className="text-gray-500">Natureza</p>
                        <p className="mt-1 font-semibold">
                          {item.natureza}
                        </p>
                      </div>

                      <div>
                        <p className="text-gray-500">Categoria</p>
                        <p className="mt-1 font-semibold">
                          {categoria?.nome || 'Não definida'}
                        </p>
                      </div>

                      <div>
                        <p className="text-gray-500">Subcategoria</p>
                        <p className="mt-1 font-semibold">
                          {subcategoria?.nome || 'Não definida'}
                        </p>
                      </div>

                      <div>
                        <p className="text-gray-500">
                          {descricoes
                            ? 'Ocorrências'
                            : 'Aplicações'}
                        </p>

                        <p className="mt-1 font-semibold">
                          {descricoes
                            ? item.quantidade_ocorrencias
                            : item.quantidade_aplicacoes}
                        </p>
                      </div>
                    </div>

                    {!descricoes && (
                      <div className="mt-3 flex flex-wrap gap-3 text-xs text-gray-600">
                        <span>
                          Tipo: {item.tipo_correspondencia}
                        </span>

                        <span>
                          Prioridade: {item.prioridade}
                        </span>

                        <span>
                          Automática: {
                            item.aplicacao_automatica
                              ? 'Sim'
                              : 'Não'
                          }
                        </span>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      {descricoes && podeEditar && (
                        <>
                          <button
                            type="button"
                            className={BOTAO}
                            onClick={() => setFormulario({
                              tipo: 'descricao',
                              registro: item,
                            })}
                          >
                            <Pencil size={14} />
                            Editar observações
                          </button>

                          <button
                            type="button"
                            className={BOTAO}
                            onClick={() => setFormulario({
                              tipo: 'regra',
                              descricao: item,
                            })}
                          >
                            <Plus size={15} />
                            Criar regra
                          </button>
                        </>
                      )}

                      {!descricoes && (
                        <button
                          type="button"
                          className={BOTAO}
                          onClick={() => setFormulario({
                            tipo: 'simulacao',
                            registro: item,
                          })}
                        >
                          <FlaskConical size={15} />
                          Simular regra
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                className={BOTAO}
                disabled={pagina === 0}
                onClick={() => setPagina(v => v - 1)}
              >
                <ChevronLeft size={16} />
                Anterior
              </button>

              <span className="text-xs text-gray-500">
                Página {pagina + 1} de {paginas}
              </span>

              <button
                type="button"
                className={BOTAO}
                disabled={pagina + 1 >= paginas}
                onClick={() => setPagina(v => v + 1)}
              >
                Próxima
                <ChevronRight size={16} />
              </button>
            </div>
          </>
        )}

        {formulario?.tipo === 'descricao' && (
          <DescricaoForm
            empresaId={dados.empresa.id}
            banco={banco}
            registro={formulario.registro}
            onClose={() => setFormulario(null)}
            onSuccess={concluir}
          />
        )}

        {formulario?.tipo === 'regra' && (
          <RegraForm
            dadosModulo={dados}
            banco={banco}
            descricao={formulario.descricao}
            onClose={() => setFormulario(null)}
            onSuccess={concluir}
          />
        )}

        {formulario?.tipo === 'simulacao' && (
          <SimulacaoForm
            regra={formulario.registro}
            onClose={() => setFormulario(null)}
          />
        )}
      </div>
    </Painel>
  );
}

export default function RegrasClassificacao({
  dados,
  tipo,
}) {
  const [instituicaoId, setInstituicaoId] = useState(
    () => dados.instituicoes.find(item => item.ativo)?.id
      ?? dados.instituicoes[0]?.id
      ?? ''
  );

  const banco = dados.instituicoes.find(
    item => item.id === instituicaoId
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-white p-4">
        <Campo titulo="Instituição bancária">
          <select
            className={classeCampo}
            value={instituicaoId}
            onChange={e => setInstituicaoId(e.target.value)}
          >
            <option value="">Selecione um banco</option>

            {dados.instituicoes.map(item => (
              <option key={item.id} value={item.id}>
                {item.codigo_compe} — {item.nome}
                {!item.ativo ? ' (Inativo)' : ''}
              </option>
            ))}
          </select>
        </Campo>
      </div>

      {banco ? (
        <ListaClassificacao
          key={`${dados.empresa.id}:${banco.id}:${tipo}`}
          dados={dados}
          banco={banco}
          tipo={tipo}
        />
      ) : (
        <EstadoModulo
          titulo="Selecione uma instituição bancária"
        />
      )}
    </div>
  );
}
