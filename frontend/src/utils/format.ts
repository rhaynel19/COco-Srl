export function formatMoney(amount: number, currency = 'RD$'): string {
  const formatted = Math.abs(amount).toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${currency} ${formatted}` : `${currency} ${formatted}`;
}

export function formatQty(val: number): string {
  return val.toLocaleString('es-DO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('es-DO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('es-DO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrador',
  OPERATOR: 'Operador',
  VIEWER: 'Consulta',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CARD: 'Tarjeta',
  CREDIT: 'Crédito',
};

export const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  ENTRY: 'Entrada',
  EXIT: 'Salida',
  ADJUSTMENT: 'Ajuste',
  PURCHASE: 'Compra Mercancía',
  SALE: 'Venta',
  RETURN_IN: 'Devolución',
  VOID_IN: 'Anulación (+)',
  VOID_OUT: 'Anulación (-)',
};

export const SALE_STATUS_LABELS: Record<string, string> = {
  CONFIRMED: 'Confirmada',
  VOIDED: 'Anulada',
  RETURNED: 'Devuelta',
};
