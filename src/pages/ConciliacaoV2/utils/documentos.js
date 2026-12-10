export function normalizarDocumento(valor, tipo) {
  const texto = String(valor ?? '').toUpperCase();

  if (tipo === 'CPF') {
    return texto.replace(/\D/g, '').slice(0, 11);
  }

  return texto
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 14);
}

export function formatarDocumento(valor, tipo) {
  let texto = normalizarDocumento(valor, tipo);

  if (tipo === 'CPF') {
    return texto
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }

  texto = texto
    .replace(/^(.{2})(.)/, '$1.$2')
    .replace(/^(.{2})\.(.{3})(.)/, '$1.$2.$3')
    .replace(/\.(.{3})(.{1,4})$/, '.$1/$2')
    .replace(/\/(.{4})(.{1,2})$/, '/$1-$2');

  return texto;
}

export function documentoValido(valor, tipo) {
  const documento = normalizarDocumento(valor, tipo);

  if (tipo === 'CPF') {
    return /^[0-9]{11}$/.test(documento);
  }

  return /^[A-Z0-9]{12}[0-9]{2}$/.test(documento);
}
