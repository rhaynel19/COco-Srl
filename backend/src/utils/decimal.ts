import Decimal from 'decimal.js';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export { Decimal };

export type DecimalInput = Decimal.Value | null | undefined;

export function D(value: DecimalInput): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  return new Decimal(value.toString());
}

export function round2(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function round3(value: Decimal): Decimal {
  return value.toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

export function round4(value: Decimal): Decimal {
  return value.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export function toNum(value: DecimalInput, decimals = 2): number {
  return D(value).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Calcula el costo promedio ponderado al ingresar mercancía por compra.
 * Si el stock previo es menor o igual a 0, adopta el costo de la nueva compra.
 */
export function calcWeightedAverageCost(
  currentStock: DecimalInput,
  currentUnitCost: DecimalInput,
  purchasedQty: DecimalInput,
  purchaseUnitCost: DecimalInput
): Decimal {
  const stock = D(currentStock);
  const oldCost = D(currentUnitCost);
  const qty = D(purchasedQty);
  const newCost = D(purchaseUnitCost);

  if (qty.lte(0)) {
    throw new Error('La cantidad comprada debe ser mayor a cero.');
  }
  if (newCost.lt(0)) {
    throw new Error('El costo unitario de compra no puede ser negativo.');
  }

  if (stock.lte(0)) {
    return round4(newCost);
  }

  const totalUnits = stock.plus(qty);
  const totalValue = stock.times(oldCost).plus(qty.times(newCost));
  return round4(totalValue.div(totalUnits));
}

export interface SaleLineCalculationInput {
  quantity: DecimalInput;
  unitPrice: DecimalInput;
  discount?: DecimalInput;
  unitCost: DecimalInput;
}

export interface SaleLineCalculationResult {
  quantity: Decimal;
  unitPrice: Decimal;
  discount: Decimal;
  lineSubtotal: Decimal;
  lineNet: Decimal;
  unitCost: Decimal;
  lineCost: Decimal;
  lineGrossProfit: Decimal;
}

export function calcSaleLine(input: SaleLineCalculationInput): SaleLineCalculationResult {
  const quantity = round3(D(input.quantity));
  const unitPrice = round2(D(input.unitPrice));
  const discount = round2(D(input.discount ?? 0));
  const unitCost = round4(D(input.unitCost));

  if (quantity.lte(0)) {
    throw new Error('La cantidad de cada producto debe ser mayor a cero.');
  }
  if (unitPrice.lt(0)) {
    throw new Error('El precio unitario no puede ser negativo.');
  }
  if (discount.lt(0)) {
    throw new Error('El descuento por línea no puede ser negativo.');
  }

  const lineSubtotal = round2(quantity.times(unitPrice));
  if (discount.gt(lineSubtotal)) {
    throw new Error('El descuento no puede superar el subtotal de la línea.');
  }

  const lineNet = round2(lineSubtotal.minus(discount));
  const lineCost = round2(quantity.times(unitCost));
  const lineGrossProfit = round2(lineNet.minus(lineCost));

  return {
    quantity,
    unitPrice,
    discount,
    lineSubtotal,
    lineNet,
    unitCost,
    lineCost,
    lineGrossProfit,
  };
}

export interface SaleTotalsResult {
  lines: SaleLineCalculationResult[];
  subtotal: Decimal;
  discountTotal: Decimal;
  netSales: Decimal;
  taxRate: Decimal;
  taxAmount: Decimal;
  total: Decimal;
  totalCost: Decimal;
  grossMargin: Decimal;
}

/**
 * Reglas financieras de venta:
 * - Subtotal = suma de (cantidad * precio)
 * - Ventas netas = subtotal - descuentos totales
 * - Impuesto = ventas netas * (tasa / 100)
 * - Total = ventas netas + impuesto
 * - Beneficio bruto = ventas netas - costo total de productos vendidos
 */
export function calcSaleTotals(
  rawLines: SaleLineCalculationInput[],
  globalDiscountInput: DecimalInput = 0,
  taxRateInput: DecimalInput = 0
): SaleTotalsResult {
  if (!rawLines.length) {
    throw new Error('La venta debe incluir al menos un producto.');
  }

  const lines = rawLines.map(calcSaleLine);
  const subtotal = round2(
    lines.reduce((acc, l) => acc.plus(l.lineSubtotal), new Decimal(0))
  );
  const lineDiscounts = round2(
    lines.reduce((acc, l) => acc.plus(l.discount), new Decimal(0))
  );
  const globalDiscount = round2(D(globalDiscountInput));

  if (globalDiscount.lt(0)) {
    throw new Error('El descuento global no puede ser negativo.');
  }

  const discountTotal = round2(lineDiscounts.plus(globalDiscount));
  if (discountTotal.gt(subtotal)) {
    throw new Error('El descuento total no puede superar el subtotal de la venta.');
  }

  const netSales = round2(subtotal.minus(discountTotal));
  const taxRate = round2(D(taxRateInput));
  if (taxRate.lt(0) || taxRate.gt(100)) {
    throw new Error('La tasa de impuesto debe estar entre 0% y 100%.');
  }

  const taxAmount = round2(netSales.times(taxRate.div(100)));
  const total = round2(netSales.plus(taxAmount));
  const totalCost = round2(
    lines.reduce((acc, l) => acc.plus(l.lineCost), new Decimal(0))
  );
  const grossMargin = round2(netSales.minus(totalCost));

  return {
    lines,
    subtotal,
    discountTotal,
    netSales,
    taxRate,
    taxAmount,
    total,
    totalCost,
    grossMargin,
  };
}
