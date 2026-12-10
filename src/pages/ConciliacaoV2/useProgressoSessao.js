import { useEffect, useState } from 'react';

import { supabase } from '../../services/supabase.js';

const CAMPOS_CONTAGEM = [

  'total_extratos',
  'total_titulos',
  'identificacao_pendente',
  'classificacao_pendente',
  'extratos_pendentes',
  'titulos_pendentes',
  'titulos_sem_conta',
  'tratamentos_pendentes',
  'grupos_pendentes',
  'origens_invalidas',

];

function quantidade(valor, campo) {

  if (
    valor === null ||
    valor === undefined ||
    !Number.isSafeInteger(Number(valor)) ||
    Number(valor) < 0
  ) {

    throw new Error('Indicador inválido: ' + campo);

  }

  return Number(valor);

}

function monetario(valor, campo) {

  if (
    valor === null ||
    valor === undefined ||
    !Number.isFinite(Number(valor)) ||
    Number(valor) < 0
  ) {

    throw new Error('Valor financeiro inválido: ' + campo);

  }

  return Number(valor);

}

function percentual(parte, total) {

  if (total === 0) return null;

  return Math.max(
    0,
    Math.min(100, parte / total * 100)
  );

}

async function rpc(nome, sessaoId) {

  const { data, error } = await supabase.rpc(
    nome,
    { p_sessao_id: sessaoId }
  );

  if (error) throw error;

  if (data?.status !== 'sucesso') {

    throw new Error('Resposta inválida: ' + nome);

  }

  return data;

}

function definirEtapas(sessao, i, diagnostico) {

  const concluida =
    sessao.status_sessao === 'concluida';

  const cancelada =
    sessao.status_sessao === 'cancelada';

  const emRevisao =
    sessao.status_sessao === 'em_revisao';

  const classificacaoOk =
    i.total_extratos > 0 &&
    i.identificacao_pendente === 0 &&
    i.classificacao_pendente === 0;

  const conciliacaoOk =
    i.extratos_pendentes === 0 &&
    i.titulos_pendentes === 0 &&
    i.titulos_sem_conta === 0 &&
    i.saldo_extratos_pendente === 0 &&
    i.saldo_titulos_pendente === 0;

  const tratamentosOk =
    classificacaoOk &&
    i.tratamentos_pendentes === 0;

  const apta =
    diagnostico.encerramento_definitivo_disponivel === true;

  const etapas = {

    classificacao: {

      estado: classificacaoOk
        ? 'concluida'
        : 'pendente',

      texto: i.identificacao_pendente > 0

        ? `${i.identificacao_pendente} a identificar`

        : i.classificacao_pendente > 0

          ? `${i.classificacao_pendente} pendentes`

          : i.total_extratos === 0

            ? 'Sem extratos'

            : 'Regularizada',

    },

    conciliacao: {

      estado: conciliacaoOk
        ? classificacaoOk
          ? 'concluida'
          : 'aguardando'
        : 'pendente',

      texto: i.titulos_sem_conta > 0

        ? `${i.titulos_sem_conta} sem conta`

        : i.titulos_pendentes > 0

          ? `${i.titulos_pendentes} títulos pendentes`

          : i.extratos_pendentes > 0

            ? `${i.extratos_pendentes} extratos pendentes`

            : conciliacaoOk && classificacaoOk

              ? 'Regularizada'

              : 'Aguardando',

    },

    tratamentos: {

      estado: tratamentosOk
        ? 'concluida'
        : i.tratamentos_pendentes > 0
          ? 'pendente'
          : 'aguardando',

      texto: i.tratamentos_pendentes > 0

        ? `${i.tratamentos_pendentes} pendentes`

        : tratamentosOk

          ? 'Regularizados'

          : 'Aguardando classificação',

    },

    revisao: {

      estado: concluida

        ? 'concluida'

        : emRevisao

          ? apta
            ? 'concluida'
            : 'pendente'

          : 'aguardando',

      texto: concluida

        ? 'Concluída'

        : emRevisao

          ? apta
            ? 'Revisada'
            : 'Com pendências'

          : 'Aguardando revisão',

    },

    encerramento: {

      estado: concluida

        ? 'concluida'

        : apta

          ? 'disponivel'

          : 'bloqueada',

      texto: concluida

        ? 'Encerrada'

        : apta

          ? 'Apto a concluir'

          : 'Bloqueado',

    },

    relatorios: {

      estado: 'disponivel',

      texto: 'Disponíveis',

    },

  };

  if (cancelada) {

    for (const id of Object.keys(etapas)) {

      if (id !== 'relatorios') {

        etapas[id] = {
          estado: 'bloqueada',
          texto: 'Sessão cancelada',
        };

      }

    }

  }

  return etapas;

}

function recomendar(sessao, i, diagnostico) {

  if (sessao.status_sessao === 'cancelada') {

    return {

      etapa: 'relatorios',
      titulo: 'Sessão cancelada',
      descricao:
        'Consulte os registros e relatórios disponíveis.',

    };

  }

  if (sessao.status_sessao === 'concluida') {

    return {

      etapa: 'relatorios',
      titulo: 'Emitir relatórios',
      descricao:
        'O período foi encerrado. Consulte e arquive os relatórios.',

    };

  }

  if (sessao.status_sessao === 'pausada') {

    return {

      etapa: null,
      titulo: 'Sessão pausada',
      descricao:
        'Retome a sessão pela área de sessões antes de operar.',

    };

  }

  if (sessao.status_sessao === 'aberta') {

    return {

      etapa: null,
      titulo: 'Iniciar sessão',
      descricao:
        'Inicie a sessão pela área de gerenciamento de sessões.',

    };

  }

  if (sessao.status_sessao === 'em_revisao') {

    if (
      diagnostico.encerramento_definitivo_disponivel === true
    ) {

      return {

        etapa: 'encerramento',
        titulo: 'Encerramento disponível',
        descricao:
          'Confira o diagnóstico e solicite a conclusão da sessão.',

      };

    }

    return {

      etapa: 'revisao',
      titulo: 'Revisar pendências',
      descricao:
        'Retorne à operação para regularizar os impedimentos.',

    };

  }

  if (i.total_extratos === 0) {

    return {

      etapa: null,
      titulo: 'Importar movimentações',
      descricao:
        'Consulte a aba Importação para incluir os extratos do período.',

    };

  }

  if (i.identificacao_pendente > 0) {

    return {

      etapa: null,
      titulo: 'Regularizar identificações',
      descricao:
        `${i.identificacao_pendente} registros aguardam identificação. ` +
        'Consulte a área de importações e identificação.',

    };

  }

  if (i.origens_invalidas > 0) {

    return {

      etapa: null,
      titulo: 'Verificar origens financeiras',
      descricao:
        `${i.origens_invalidas} registros possuem origens inválidas. ` +
        'Confira as importações correspondentes.',

    };

  }

  if (i.classificacao_pendente > 0) {

    return {

      etapa: 'classificacao',
      titulo: 'Regularizar classificações',
      descricao:
        `${i.classificacao_pendente} movimentações aguardam ` +
        'regularização da classificação financeira.',

    };

  }

  if (
    i.titulos_sem_conta > 0 ||
    i.extratos_pendentes > 0 ||
    i.titulos_pendentes > 0 ||
    i.saldo_extratos_pendente !== 0 ||
    i.saldo_titulos_pendente !== 0
  ) {

    return {

      etapa: 'conciliacao',
      titulo: 'Realizar conciliações',
      descricao:
        'Confira as contas bancárias, os extratos e os títulos pendentes.',

    };

  }

  if (i.tratamentos_pendentes > 0) {

    return {

      etapa: 'tratamentos',
      titulo: 'Validar tratamentos financeiros',
      descricao:
        `${i.tratamentos_pendentes} tratamentos aguardam regularização.`,

    };

  }

  if (i.grupos_pendentes > 0) {

    return {

      etapa: 'conciliacao',
      titulo: 'Revisar grupos pendentes',
      descricao:
        `${i.grupos_pendentes} grupos aguardam resolução.`,

    };

  }

  return {

    etapa: 'revisao',
    titulo: 'Encaminhar para revisão',
    descricao:
      'Confira os indicadores e os requisitos de encerramento.',

  };

}

function consolidar(sessao, resumo, diagnostico) {

  if (
    resumo.sessao?.id !== sessao.id ||
    resumo.sessao?.empresa_id !== sessao.empresa_id ||
    String(resumo.sessao?.versao) !== String(sessao.versao) ||
    resumo.sessao?.status_sessao !== sessao.status_sessao ||
    diagnostico.sessao_id !== sessao.id ||
    diagnostico.empresa_id !== sessao.empresa_id ||
    String(diagnostico.versao_sessao) !== String(sessao.versao) ||
    diagnostico.status_sessao !== sessao.status_sessao ||
    !diagnostico.indicadores ||
    !Array.isArray(diagnostico.motivos_bloqueio) ||
    typeof diagnostico.encerramento_definitivo_disponivel !== 'boolean'
  ) {

    throw new Error(
      'Sessão desatualizada. Recarregue a página.'
    );

  }

  const i = {};

  for (const campo of CAMPOS_CONTAGEM) {

    i[campo] = quantidade(
      diagnostico.indicadores[campo],
      campo
    );

  }

  i.saldo_extratos_pendente = monetario(
    diagnostico.indicadores.saldo_extratos_pendente,
    'saldo_extratos_pendente'
  );

  i.saldo_titulos_pendente = monetario(
    diagnostico.indicadores.saldo_titulos_pendente,
    'saldo_titulos_pendente'
  );

  const valorConciliado = monetario(
    resumo.grupos?.total_conciliado,
    'total_conciliado'
  );

  if (
    i.classificacao_pendente > i.total_extratos ||
    i.titulos_pendentes > i.total_titulos
  ) {

    throw new Error(
      'Os indicadores de progresso estão inconsistentes.'
    );

  }

  const extratosSemPendencia =
    i.total_extratos - i.classificacao_pendente;

  const titulosSemPendencia =
    i.total_titulos - i.titulos_pendentes;

  return {

    indicadores: i,

    valorConciliado,

    extratosSemPendencia,

    titulosSemPendencia,

    progresso: {

      classificacao: percentual(
        extratosSemPendencia,
        i.total_extratos
      ),

      financeiro: percentual(
        valorConciliado,
        valorConciliado + i.saldo_titulos_pendente
      ),

      titulos: percentual(
        titulosSemPendencia,
        i.total_titulos
      ),

    },

    etapas: definirEtapas(
      sessao,
      i,
      diagnostico
    ),

    recomendacao: recomendar(
      sessao,
      i,
      diagnostico
    ),

    motivosBloqueio:
      diagnostico.motivos_bloqueio,

    encerramentoDisponivel:
      diagnostico.encerramento_definitivo_disponivel,

    consultadoEm: new Date().toISOString(),

  };

}

export default function useProgressoSessao(
  sessao,
  atualizacao,
  ocupado = false
) {

  const [estado, setEstado] = useState({

    chave: '',
    dados: null,
    carregando: true,
    erro: '',

  });

  const chave = [

    sessao.empresa_id,
    sessao.id,
    sessao.versao,
    sessao.status_sessao,
    atualizacao,

  ].join(':');

  useEffect(() => {

    if (ocupado) return;

    let vigente = true;

    setEstado({

      chave,
      dados: null,
      carregando: true,
      erro: '',

    });

    async function carregar() {

      try {

        const [resumo, diagnostico] = await Promise.all([

          rpc(
            'cppro_cb_resumo_sessao',
            sessao.id
          ),

          rpc(
            'cppro_cb_prevalidar_encerramento',
            sessao.id
          ),

        ]);

        const resultado = consolidar(
          sessao,
          resumo,
          diagnostico
        );

        if (vigente) {

          setEstado({

            chave,
            dados: resultado,
            carregando: false,
            erro: '',

          });

        }

      } catch (e) {

        if (vigente) {

          setEstado({

            chave,
            dados: null,
            carregando: false,
            erro:
              e?.message ||
              'Não foi possível consultar o progresso.',

          });

        }

      }

    }

    carregar();

    return () => {

      vigente = false;

    };

  }, [chave, ocupado]);

  if (
    ocupado ||
    estado.chave !== chave
  ) {

    return {

      dados: null,
      carregando: true,
      erro: '',

    };

  }

  return estado;

}
