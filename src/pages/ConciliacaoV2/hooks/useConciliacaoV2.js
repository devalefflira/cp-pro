import {
  useEffect,
  useState,
  useCallback,
} from 'react';

import {
  inicializarModulo,
  mensagemErroConciliacao,
} from '../../../services/conciliacaoV2Service';

export function useConciliacaoV2(empresaId) {
  const [tentativa, setTentativa] = useState(0);

  const [estado, setEstado] = useState(null);

  const recarregar = useCallback(() => {
    setTentativa(valor => valor + 1);
  }, []);

  useEffect(() => {
    if (!empresaId) return undefined;

    const controller = new AbortController();
    let ativo = true;

    inicializarModulo(
      empresaId,
      controller.signal
    )
      .then(dados => {
        if (ativo) {
          setEstado({
            empresaId,
            tentativa,
            dados,
            erro: null,
          });
        }
      })
      .catch(error => {
        if (ativo && !controller.signal.aborted) {
          setEstado({
            empresaId,
            tentativa,
            dados: null,
            erro: mensagemErroConciliacao(error),
          });
        }
      });

    return () => {
      ativo = false;
      controller.abort();
    };
  }, [empresaId, tentativa]);

  const atual =
    estado?.empresaId === empresaId &&
    estado?.tentativa === tentativa;

  return {
    dados: atual ? estado.dados : null,
    erro: atual ? estado.erro : null,
    carregando: Boolean(empresaId) && !atual,
    recarregar,
  };
}
