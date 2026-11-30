let empresaId = null;

export function definirEmpresaOperacional(id) {
  empresaId = id;
}

export function fetchComEmpresa(input, init) {
  const endereco = new URL(input instanceof Request ? input.url : input);
  if (!empresaId || !endereco.pathname.startsWith('/rest/v1/')) {
    return globalThis.fetch(input, init);
  }

  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  const cliente = headers.get('x-client-info');
  headers.set('x-client-info', [cliente, `cppro-empresa=${empresaId}`].filter(Boolean).join('; '));
  return globalThis.fetch(input, { ...init, headers });
}

export function abrirImpressao(caminho, alvo = '_blank', recursos = '') {
  const url = new URL(caminho, window.location.origin);
  if (empresaId) url.searchParams.set('empresa', empresaId);
  window.open(url, alvo, ['noopener', recursos].filter(Boolean).join(','));
}
