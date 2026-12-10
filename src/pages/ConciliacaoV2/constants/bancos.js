export const TIPOS_CONTA = [
  { value: 'corrente', label: 'Conta Corrente' },
  { value: 'poupanca', label: 'Conta Poupança' },
  { value: 'pagamento', label: 'Conta de Pagamento' },
  { value: 'investimento', label: 'Conta de Investimento' },
  { value: 'garantida', label: 'Conta Garantida' },
  { value: 'outra', label: 'Outra' },
];

export function nomeTipoConta(tipo) {
  return TIPOS_CONTA.find(
    item => item.value === tipo
  )?.label || tipo || '—';
}
