export function formatarCnpj(cnpj) {
  return cnpj.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
}

export function identificarEmpresa(empresa) {
  return `${empresa.nome_fantasia} · CNPJ ${formatarCnpj(empresa.cnpj)}`;
}

export function identificarEmpresaNoPdf(doc, empresa, exibir = true) {
  if (!empresa) return;
  const identificacao = identificarEmpresa(empresa);
  doc.setProperties({ subject: identificacao });
  if (exibir) {
    const largura = doc.internal.pageSize.getWidth();
    doc.setFontSize(8);
    doc.text(identificacao, largura / 2, 7, { align: 'center', maxWidth: largura - 28 });
  }
}
