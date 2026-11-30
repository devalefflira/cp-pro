begin;

revoke all privileges on table
  public.bancos,
  public.centros_custo,
  public.contas_despesa,
  public.depositos_bancarios,
  public.despesas,
  public.extrato_transacoes,
  public.fornecedores,
  public.grupos_despesa,
  public.importacoes_historico,
  public.lancamentos,
  public.movimento_caixa,
  public.parcelas,
  public.permissoes_usuario,
  public.profiles,
  public.razoes,
  public.regras_correspondencia,
  public.tarefas,
  public.tipos_documento,
  public.titulos_pagos_importados
from public, anon;

revoke execute on function
  public.admin_criar_usuario(text, text, text),
  public.invalidar_sessoes_usuarios()
from public, anon;

grant execute on function
  public.admin_criar_usuario(text, text, text),
  public.invalidar_sessoes_usuarios()
to authenticated;

commit;
