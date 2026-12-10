export const ETAPAS_GUIA = [

  { id: 'classificacao', nome: 'Classificação' },
  { id: 'conciliacao', nome: 'Conciliação' },
  { id: 'tratamentos', nome: 'Tratamentos' },
  { id: 'revisao', nome: 'Revisão' },
  { id: 'encerramento', nome: 'Encerramento' },
  { id: 'relatorios', nome: 'Relatórios' },

];

export const ORIENTACOES = {

  classificacao: [

    {
      id: 'classificar_lote',
      etapa: 'classificacao',
      subaba: 'lote',
      alvo: 'cb-ferramenta-classificacao-lote',
      titulo: 'Aplicar regras de classificação',
      descricao:
        'Comece aplicando as regras homologadas. ' +
        'Isso reduz a quantidade de movimentações ' +
        'que precisam ser classificadas manualmente.',
      instrucoes: [
        'Acesse a ferramenta de classificação em lote.',
        'Confira o escopo e execute o processamento.',
        'Aguarde o resultado antes de revisar as sugestões.',
      ],
    },

    {
      id: 'revisar_sugestoes',
      etapa: 'classificacao',
      subaba: 'sugestoes',
      alvo: 'cb-ferramenta-classificacao-sugestoes',
      titulo: 'Revisar classificações sugeridas',
      descricao:
        'Confira as classificações propostas pelo sistema. ' +
        'Aprove somente as sugestões corretas.',
      instrucoes: [
        'Consulte as classificações sugeridas.',
        'Confira a categoria e a subcategoria.',
        'Aprove as sugestões que estiverem corretas.',
      ],
    },

    {
      id: 'classificar_manual',
      etapa: 'classificacao',
      subaba: 'manual',
      alvo: 'cb-area-financeira',
      titulo: 'Classificar movimentações restantes',
      descricao:
        'Regularize os registros que não puderam ' +
        'ser classificados pelas regras existentes.',
      instrucoes: [
        'Utilize o filtro de classificações pendentes.',
        'Clique em Classificar na movimentação desejada.',
        'Informe a classificação adequada e confirme.',
      ],
    },

  ],

  conciliacao: [

    {
      id: 'executar_motor',
      etapa: 'conciliacao',
      subaba: 'motor',
      alvo: 'cb-ferramenta-motor',
      titulo: 'Pesquisar correspondências',
      descricao:
        'Se o motor estiver habilitado para esta empresa, ' +
        'pesquise correspondências entre os extratos ' +
        'e os títulos pagos. Caso contrário, utilize ' +
        'a conciliação manual.',
      instrucoes: [
        'Abra o motor inteligente de conciliação.',
        'Pesquise e confira as sugestões disponíveis.',
        'Confirme somente correspondências corretas.',
      ],
    },

    {
      id: 'conciliar_manual',
      etapa: 'conciliacao',
      subaba: 'manual',
      alvo: 'cb-area-financeira',
      titulo: 'Conciliar pagamentos manualmente',
      descricao:
        'Associe os débitos bancários aos títulos ' +
        'correspondentes que ainda não foram conciliados.',
      instrucoes: [
        'Selecione uma movimentação bancária elegível.',
        'Selecione o título ou os títulos correspondentes.',
        'Confira a diferença financeira e os documentos.',
        'Utilize a confirmação de conciliação existente.',
      ],
    },

    {
      id: 'revisar_grupos',
      etapa: 'conciliacao',
      subaba: 'historico',
      alvo: 'cb-ferramenta-historico',
      titulo: 'Revisar grupos de conciliação',
      descricao:
        'Consulte os grupos registrados e resolva ' +
        'eventuais grupos pendentes.',
      instrucoes: [
        'Consulte o histórico de conciliações.',
        'Confira os grupos e os respectivos valores.',
        'Resolva grupos pendentes, quando aplicável.',
      ],
    },

  ],

  tratamentos: [

    {
      id: 'validar_tratamentos',
      etapa: 'tratamentos',
      alvo: 'cb-etapa-tratamentos',
      titulo: 'Validar tratamentos financeiros',
      descricao:
        'Confira as movimentações que possuem finalidade ' +
        'diferente da conciliação de títulos pagos.',
      instrucoes: [
        'Consulte os tratamentos pendentes.',
        'Confira os documentos e a natureza da movimentação.',
        'Informe a justificativa e a referência documental.',
        'Valide individualmente ou em lote, quando aplicável.',
      ],
    },

  ],

  revisao: [

    {
      id: 'revisar_sessao',
      etapa: 'revisao',
      alvo: 'cb-etapa-revisao',
      titulo: 'Revisar a sessão',
      descricao:
        'Confira os indicadores de pendências ' +
        'antes de solicitar o encerramento.',
      instrucoes: [
        'Consulte o diagnóstico consolidado.',
        'Resolva todos os impedimentos aplicáveis.',
        'Encaminhe a sessão para revisão, quando adequado.',
      ],
    },

  ],

  encerramento: [

    {
      id: 'encerrar_sessao',
      etapa: 'encerramento',
      alvo: 'cb-etapa-revisao',
      titulo: 'Solicitar encerramento definitivo',
      descricao:
        'A sessão deve estar em revisão e atender ' +
        'a todos os critérios financeiros do banco.',
      instrucoes: [
        'Confira novamente o diagnóstico financeiro.',
        'Leia as condições do encerramento definitivo.',
        'Informe a justificativa e confirme, se estiver apta.',
      ],
    },

  ],

  relatorios: [

    {
      id: 'emitir_relatorios',
      etapa: 'relatorios',
      alvo: 'cb-etapa-relatorios',
      titulo: 'Emitir relatórios financeiros',
      descricao:
        'Gere os relatórios necessários para ' +
        'conferência, gestão e arquivamento.',
      instrucoes: [
        'Selecione o tipo de relatório.',
        'Escolha PDF ou Excel.',
        'Gere o arquivo e confira seu conteúdo.',
      ],
    },

  ],

};

function orientacaoExterna(recomendacao) {

  return {

    id: 'regularizacao_externa',
    etapa: null,
    titulo: recomendacao.titulo,
    descricao: recomendacao.descricao,
    instrucoes: [
      'Realize a regularização na área indicada.',
      'Retorne ao painel da sessão.',
      'Atualize os indicadores para receber nova orientação.',
    ],

  };

}

export function obterFluxoGuiado(sessao, dados) {

  if (!dados?.indicadores || !dados?.recomendacao) {
    return null;
  }

  const i = dados.indicadores;
  const recomendacao = dados.recomendacao;

  let etapa = recomendacao.etapa;
  let tarefas = [];
  let prioridade = 0;

  if (!etapa) {

    tarefas = [
      orientacaoExterna(recomendacao),
    ];

  } else {

    tarefas = ORIENTACOES[etapa] || [];

  }

  // Grupos pendentes podem impedir novas operacoes
  // e a revisao. Orientar sua conferencia.

  if (
    sessao.status_sessao === 'em_andamento' &&
    etapa === 'conciliacao' &&
    i.grupos_pendentes > 0
  ) {

    prioridade = 2;

  }

  // Titulos sem conta exigem regularizacao.
  // O assistente nao presume que o motor resolvera tudo.

  if (
    sessao.status_sessao === 'em_andamento' &&
    etapa === 'conciliacao' &&
    i.titulos_sem_conta > 0 &&
    i.grupos_pendentes === 0
  ) {

    prioridade = 1;

  }

  if (
    sessao.status_sessao === 'em_revisao' &&
    !dados.encerramentoDisponivel
  ) {

    etapa = 'revisao';

    tarefas = [

      {
        id: 'retornar_operacao',
        etapa: 'revisao',
        alvo: 'cb-etapa-revisao',
        titulo: 'Retornar à operação',
        descricao:
          'A sessão está em revisão, mas ainda possui ' +
          'impedimentos para o encerramento.',
        instrucoes: [
          'Confira os motivos de bloqueio.',
          'Utilize Retornar à operação.',
          'Informe a justificativa solicitada.',
          'Regularize as pendências antes de revisar novamente.',
        ],
      },

    ];

    prioridade = 0;

  }

  // O encerramento nunca e recomendado sem
  // autorizacao expressa da pre-validacao.

  if (
    etapa === 'encerramento' &&
    (
      sessao.status_sessao !== 'em_revisao' ||
      dados.encerramentoDisponivel !== true
    )
  ) {

    etapa = 'revisao';
    tarefas = ORIENTACOES.revisao;
    prioridade = 0;

  }

  return {

    etapa,
    tarefas,
    prioridade,

    recomendacao,

    chave: [

      sessao.empresa_id,
      sessao.id,
      sessao.status_sessao,
      etapa || 'externa',
      tarefas[prioridade]?.id || '',

    ].join(':'),

  };

}

export function obterIndicadoresGuia(etapa, i) {

  if (!i) return [];

  switch (etapa) {

    case 'classificacao':

      return [
        ['Identificações pendentes', i.identificacao_pendente],
        ['Classificações pendentes', i.classificacao_pendente],
      ];

    case 'conciliacao':

      return [
        ['Extratos pendentes', i.extratos_pendentes],
        ['Títulos pendentes', i.titulos_pendentes],
        ['Títulos sem conta', i.titulos_sem_conta],
        ['Grupos pendentes', i.grupos_pendentes],
      ];

    case 'tratamentos':

      return [
        ['Tratamentos pendentes', i.tratamentos_pendentes],
      ];

    case 'revisao':
    case 'encerramento':

      return [
        ['Identificações pendentes', i.identificacao_pendente],
        ['Classificações pendentes', i.classificacao_pendente],
        ['Extratos pendentes', i.extratos_pendentes],
        ['Títulos pendentes', i.titulos_pendentes],
        ['Tratamentos pendentes', i.tratamentos_pendentes],
        ['Grupos pendentes', i.grupos_pendentes],
        ['Origens inválidas', i.origens_invalidas],
      ];

    case 'relatorios':

      return [
        ['Movimentações bancárias', i.total_extratos],
        ['Títulos pagos', i.total_titulos],
      ];

    default:

      return [];

  }

}
