import { Router } from 'express';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { prisma } from '../../lib/prisma';
import { authenticate } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../utils/errors';
import { D, round2, toNum } from '../../utils/decimal';

const router = Router();

export type ReportType =
  | 'income-statement'
  | 'sales-by-product'
  | 'sales-by-modality'
  | 'product-profitability'
  | 'current-inventory'
  | 'inventory-movements'
  | 'low-stock';

interface ReportColumn {
  key: string;
  label: string;
  format?: 'currency' | 'number' | 'percent' | 'text' | 'date';
  width?: number;
}

interface BuiltReport {
  title: string;
  subtitle: string;
  columns: ReportColumn[];
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}

function fmtMoney(currency: string, val: number): string {
  return `${currency} ${val.toLocaleString('es-DO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function buildReport(
  type: ReportType,
  startDateStr?: string,
  endDateStr?: string
): Promise<BuiltReport> {
  const config = await prisma.systemConfig.findUnique({ where: { id: 1 } });
  const currency = config?.currencySymbol || 'RD$';
  const company = config?.companyName || 'CoCo S.R.L.';

  const startDate = startDateStr ? new Date(startDateStr) : undefined;
  const endDate = endDateStr ? new Date(`${endDateStr}T23:59:59.999Z`) : undefined;
  const dateFilter =
    startDate || endDate
      ? {
          ...(startDate && { gte: startDate }),
          ...(endDate && { lte: endDate }),
        }
      : undefined;

  const periodLabel =
    startDateStr || endDateStr
      ? `Período: ${startDateStr || 'Inicio'} al ${endDateStr || 'Actual'}`
      : 'Período: Histórico completo';

  if (type === 'income-statement') {
    const [sales, txs] = await Promise.all([
      prisma.sale.findMany({
        where: { status: 'CONFIRMED', ...(dateFilter && { date: dateFilter }) },
      }),
      prisma.financialTransaction.findMany({
        where: { status: 'CONFIRMED', ...(dateFilter && { date: dateFilter }) },
        include: { category: true },
      }),
    ]);

    const netSales = round2(sales.reduce((a, s) => a.plus(D(s.netSales)), D(0)));
    const cogs = round2(sales.reduce((a, s) => a.plus(D(s.totalCost)), D(0)));
    const grossProfit = round2(netSales.minus(cogs));

    let otherIncome = D(0);
    const expenseByCategory = new Map<string, ReturnType<typeof D>>();
    let totalOpEx = D(0);

    for (const tx of txs) {
      if (tx.type === 'INCOME' && !tx.saleId) {
        otherIncome = otherIncome.plus(D(tx.amount));
      } else if (tx.type === 'EXPENSE' && tx.countsAsOperatingExpense) {
        totalOpEx = totalOpEx.plus(D(tx.amount));
        const cur = expenseByCategory.get(tx.category.name) || D(0);
        expenseByCategory.set(tx.category.name, cur.plus(D(tx.amount)));
      }
    }

    const netProfit = round2(
      grossProfit.plus(otherIncome).minus(totalOpEx)
    );

    const rows: Array<Record<string, string | number>> = [
      { section: 'Ingresos', concept: 'Ventas Netas (Detalle y Mayor)', amount: toNum(netSales) },
      { section: 'Ingresos', concept: 'Otros Ingresos Operativos', amount: toNum(round2(otherIncome)) },
      { section: 'Costo de Ventas', concept: 'Costo de Productos Vendidos (COGS)', amount: -toNum(cogs) },
      { section: 'Resultado', concept: 'Beneficio Bruto', amount: toNum(grossProfit) },
      ...Array.from(expenseByCategory.entries()).map(([cat, amt]) => ({
        section: 'Gastos Operativos',
        concept: cat,
        amount: -toNum(round2(amt)),
      })),
      { section: 'Gastos Operativos', concept: 'Total Gastos Operativos', amount: -toNum(round2(totalOpEx)) },
      { section: 'Resultado Final', concept: 'Beneficio Neto Estimado', amount: toNum(netProfit) },
    ];

    return {
      title: `${company} — Estado de Ingresos y Gastos`,
      subtitle: periodLabel,
      columns: [
        { key: 'section', label: 'Sección', format: 'text', width: 22 },
        { key: 'concept', label: 'Concepto / Categoría', format: 'text', width: 38 },
        { key: 'amount', label: `Monto (${currency})`, format: 'currency', width: 20 },
      ],
      rows,
      summary: [
        { label: 'Ventas Netas', value: fmtMoney(currency, toNum(netSales)) },
        { label: 'Beneficio Bruto', value: fmtMoney(currency, toNum(grossProfit)) },
        { label: 'Gastos Operativos', value: fmtMoney(currency, toNum(round2(totalOpEx))) },
        { label: 'Beneficio Neto Estimado', value: fmtMoney(currency, toNum(netProfit)) },
      ],
    };
  }

  if (type === 'sales-by-product' || type === 'product-profitability') {
    const items = await prisma.saleItem.findMany({
      where: {
        sale: { status: 'CONFIRMED', ...(dateFilter && { date: dateFilter }) },
      },
      include: {
        product: true,
      },
    });

    const agg = new Map<
      string,
      {
        code: string;
        name: string;
        category: string;
        unit: string;
        qty: ReturnType<typeof D>;
        netSales: ReturnType<typeof D>;
        cost: ReturnType<typeof D>;
        profit: ReturnType<typeof D>;
      }
    >();

    for (const item of items) {
      const cur = agg.get(item.productId) || {
        code: item.product.code,
        name: item.product.name,
        category: item.product.category,
        unit: item.product.unit,
        qty: D(0),
        netSales: D(0),
        cost: D(0),
        profit: D(0),
      };
      cur.qty = cur.qty.plus(D(item.quantity));
      cur.netSales = cur.netSales.plus(D(item.lineNet));
      cur.cost = cur.cost.plus(D(item.lineCost));
      cur.profit = cur.profit.plus(D(item.lineGrossProfit));
      agg.set(item.productId, cur);
    }

    const rows = Array.from(agg.values())
      .map((r) => ({
        code: r.code,
        name: r.name,
        category: r.category,
        unit: r.unit,
        quantity: toNum(r.qty, 3),
        netSales: toNum(round2(r.netSales)),
        cost: toNum(round2(r.cost)),
        grossProfit: toNum(round2(r.profit)),
        marginPct: r.netSales.gt(0)
          ? toNum(r.profit.div(r.netSales).times(100))
          : 0,
      }))
      .sort((a, b) => b.netSales - a.netSales);

    const totalNet = round2(rows.reduce((a, r) => a.plus(D(r.netSales)), D(0)));
    const totalCost = round2(rows.reduce((a, r) => a.plus(D(r.cost)), D(0)));
    const totalProfit = round2(rows.reduce((a, r) => a.plus(D(r.grossProfit)), D(0)));

    return {
      title:
        type === 'sales-by-product'
          ? `${company} — Reporte de Ventas por Producto`
          : `${company} — Reporte de Rentabilidad por Producto`,
      subtitle: periodLabel,
      columns: [
        { key: 'code', label: 'Código', format: 'text', width: 14 },
        { key: 'name', label: 'Producto', format: 'text', width: 28 },
        { key: 'category', label: 'Categoría', format: 'text', width: 16 },
        { key: 'quantity', label: 'Cant. Vendida', format: 'number', width: 15 },
        { key: 'netSales', label: `Ventas Netas (${currency})`, format: 'currency', width: 18 },
        { key: 'cost', label: `Costo (${currency})`, format: 'currency', width: 16 },
        { key: 'grossProfit', label: `Beneficio (${currency})`, format: 'currency', width: 18 },
        { key: 'marginPct', label: 'Margen %', format: 'percent', width: 12 },
      ],
      rows,
      summary: [
        { label: 'Productos con Ventas', value: String(rows.length) },
        { label: 'Ventas Netas', value: fmtMoney(currency, toNum(totalNet)) },
        { label: 'Costo Total', value: fmtMoney(currency, toNum(totalCost)) },
        { label: 'Beneficio Bruto', value: fmtMoney(currency, toNum(totalProfit)) },
      ],
    };
  }

  if (type === 'sales-by-modality') {
    const sales = await prisma.sale.findMany({
      where: { status: 'CONFIRMED', ...(dateFilter && { date: dateFilter }) },
      orderBy: { date: 'desc' },
    });

    const groups = ['RETAIL', 'WHOLESALE'].map((mod) => {
      const subset = sales.filter((s) => s.modality === mod);
      const net = round2(subset.reduce((a, s) => a.plus(D(s.netSales)), D(0)));
      const tax = round2(subset.reduce((a, s) => a.plus(D(s.taxAmount)), D(0)));
      const total = round2(subset.reduce((a, s) => a.plus(D(s.total)), D(0)));
      const cost = round2(subset.reduce((a, s) => a.plus(D(s.totalCost)), D(0)));
      const profit = round2(net.minus(cost));
      return {
        modality: mod === 'RETAIL' ? 'Al Detalle' : 'Al Por Mayor',
        count: subset.length,
        netSales: toNum(net),
        taxAmount: toNum(tax),
        total: toNum(total),
        cost: toNum(cost),
        grossProfit: toNum(profit),
        marginPct: net.gt(0) ? toNum(profit.div(net).times(100)) : 0,
      };
    });

    const grandNet = round2(groups.reduce((a, g) => a.plus(D(g.netSales)), D(0)));
    const grandTotal = round2(groups.reduce((a, g) => a.plus(D(g.total)), D(0)));

    return {
      title: `${company} — Ventas al Detalle vs. Al Por Mayor`,
      subtitle: periodLabel,
      columns: [
        { key: 'modality', label: 'Modalidad', format: 'text', width: 18 },
        { key: 'count', label: 'Facturas', format: 'number', width: 12 },
        { key: 'netSales', label: `Ventas Netas (${currency})`, format: 'currency', width: 18 },
        { key: 'taxAmount', label: `Impuestos (${currency})`, format: 'currency', width: 16 },
        { key: 'total', label: `Total Facturado (${currency})`, format: 'currency', width: 18 },
        { key: 'cost', label: `Costo (${currency})`, format: 'currency', width: 16 },
        { key: 'grossProfit', label: `Beneficio Bruto (${currency})`, format: 'currency', width: 18 },
        { key: 'marginPct', label: 'Margen %', format: 'percent', width: 12 },
      ],
      rows: groups,
      summary: [
        { label: 'Total Facturas', value: String(sales.length) },
        { label: 'Ventas Netas Totales', value: fmtMoney(currency, toNum(grandNet)) },
        { label: 'Total Facturado', value: fmtMoney(currency, toNum(grandTotal)) },
      ],
    };
  }

  if (type === 'current-inventory' || type === 'low-stock') {
    const products = await prisma.product.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    const filtered =
      type === 'low-stock'
        ? products.filter((p) => D(p.stock).lte(D(p.minStock)))
        : products;

    const rows = filtered.map((p) => ({
      code: p.code,
      name: p.name,
      category: p.category,
      unit: p.unit,
      stock: toNum(p.stock, 3),
      minStock: toNum(p.minStock, 3),
      unitCost: toNum(p.unitCost, 4),
      inventoryValue: toNum(round2(D(p.stock).times(D(p.unitCost)))),
      retailPrice: toNum(p.retailPrice),
      wholesalePrice: toNum(p.wholesalePrice),
    }));

    const totalVal = round2(rows.reduce((a, r) => a.plus(D(r.inventoryValue)), D(0)));

    return {
      title:
        type === 'low-stock'
          ? `${company} — Reporte de Productos con Existencias Bajas`
          : `${company} — Reporte de Inventario Actual`,
      subtitle: `Corte al: ${new Date().toLocaleDateString('es-DO')}`,
      columns: [
        { key: 'code', label: 'Código', format: 'text', width: 13 },
        { key: 'name', label: 'Producto', format: 'text', width: 26 },
        { key: 'category', label: 'Categoría', format: 'text', width: 15 },
        { key: 'unit', label: 'Unidad', format: 'text', width: 11 },
        { key: 'stock', label: 'Existencia', format: 'number', width: 12 },
        { key: 'minStock', label: 'Mínimo', format: 'number', width: 12 },
        { key: 'unitCost', label: `Costo Unit. (${currency})`, format: 'currency', width: 15 },
        { key: 'inventoryValue', label: `Valor Inv. (${currency})`, format: 'currency', width: 16 },
      ],
      rows,
      summary: [
        { label: 'Productos Listados', value: String(rows.length) },
        { label: 'Valor Total del Inventario', value: fmtMoney(currency, toNum(totalVal)) },
      ],
    };
  }

  // inventory-movements
  const movements = await prisma.inventoryMovement.findMany({
    where: { ...(dateFilter && { createdAt: dateFilter }) },
    include: {
      product: { select: { code: true, name: true, unit: true } },
      user: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });

  const movTypeLabels: Record<string, string> = {
    ENTRY: 'Entrada',
    EXIT: 'Salida',
    ADJUSTMENT: 'Ajuste',
    PURCHASE: 'Compra',
    SALE: 'Venta',
    RETURN_IN: 'Devolución',
    VOID_IN: 'Anulación (+)',
    VOID_OUT: 'Anulación (-)',
  };

  const rows = movements.map((m) => ({
    date: m.createdAt.toISOString().slice(0, 16).replace('T', ' '),
    code: m.product.code,
    product: m.product.name,
    type: movTypeLabels[m.type] || m.type,
    direction: m.direction === 'IN' ? 'Entrada (+)' : 'Salida (-)',
    quantity: toNum(m.quantity, 3),
    newStock: toNum(m.newStock, 3),
    totalCost: toNum(m.totalCost),
    reference: m.reference || '—',
    user: m.user.name,
  }));

  return {
    title: `${company} — Historial de Movimientos de Inventario`,
    subtitle: periodLabel,
    columns: [
      { key: 'date', label: 'Fecha/Hora', format: 'text', width: 18 },
      { key: 'code', label: 'Código', format: 'text', width: 12 },
      { key: 'product', label: 'Producto', format: 'text', width: 24 },
      { key: 'type', label: 'Tipo', format: 'text', width: 13 },
      { key: 'direction', label: 'Flujo', format: 'text', width: 13 },
      { key: 'quantity', label: 'Cantidad', format: 'number', width: 12 },
      { key: 'newStock', label: 'Saldo', format: 'number', width: 12 },
      { key: 'totalCost', label: `Costo Total (${currency})`, format: 'currency', width: 16 },
      { key: 'reference', label: 'Referencia', format: 'text', width: 15 },
      { key: 'user', label: 'Responsable', format: 'text', width: 18 },
    ],
    rows,
    summary: [{ label: 'Total Movimientos', value: String(rows.length) }],
  };
}

const VALID_TYPES = new Set<ReportType>([
  'income-statement',
  'sales-by-product',
  'sales-by-modality',
  'product-profitability',
  'current-inventory',
  'inventory-movements',
  'low-stock',
]);

router.get(
  '/:type',
  authenticate,
  asyncHandler(async (req, res) => {
    const type = req.params.type as ReportType;
    if (!VALID_TYPES.has(type)) {
      throw new AppError('Tipo de reporte no válido.', 400, 'INVALID_REPORT_TYPE');
    }
    const startDate =
      typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate =
      typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const report = await buildReport(type, startDate, endDate);
    res.json({ report });
  })
);

router.get(
  '/:type/export',
  authenticate,
  asyncHandler(async (req, res) => {
    const type = req.params.type as ReportType;
    if (!VALID_TYPES.has(type)) {
      throw new AppError('Tipo de reporte no válido.', 400, 'INVALID_REPORT_TYPE');
    }
    const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
    const startDate =
      typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate =
      typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const report = await buildReport(type, startDate, endDate);

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'TrinAlize - CoCo S.R.L.';
      workbook.created = new Date();
      const sheet = workbook.addWorksheet('Reporte');

      sheet.addRow([report.title]);
      sheet.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
      sheet.addRow([report.subtitle]);
      sheet.getRow(2).font = { italic: true, size: 10, color: { argb: 'FF475569' } };
      sheet.addRow([]);

      const headerRow = sheet.addRow(report.columns.map((c) => c.label));
      headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF0F172A' },
        };
      });

      report.columns.forEach((col, i) => {
        sheet.getColumn(i + 1).width = col.width || 18;
      });

      for (const row of report.rows) {
        const added = sheet.addRow(report.columns.map((c) => row[c.key] ?? ''));
        report.columns.forEach((col, idx) => {
          const cell = added.getCell(idx + 1);
          if (col.format === 'currency') {
            cell.numFmt = '#,##0.00';
          } else if (col.format === 'percent') {
            cell.numFmt = '0.00"%"';
          } else if (col.format === 'number') {
            cell.numFmt = '#,##0.###';
          }
        });
      }

      if (report.summary.length) {
        sheet.addRow([]);
        for (const s of report.summary) {
          const r = sheet.addRow([s.label, s.value]);
          r.getCell(1).font = { bold: true };
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="coco-srl-${type}.xlsx"`
      );
      res.send(Buffer.from(buffer));
      return;
    }

    // PDF Export
    const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="coco-srl-${type}.pdf"`
    );
    doc.pipe(res);

    // Header banner
    doc.rect(36, 32, doc.page.width - 72, 46).fill('#0F172A');
    doc
      .fillColor('#FFFFFF')
      .fontSize(14)
      .text(report.title, 48, 42, { width: doc.page.width - 180 });
    doc
      .fillColor('#10B981')
      .fontSize(9)
      .text('TrinAlize Intelligence', doc.page.width - 170, 44, {
        width: 120,
        align: 'right',
      });
    doc
      .fillColor('#CBD5E1')
      .fontSize(9)
      .text(report.subtitle, 48, 60);

    let y = 94;
    const tableWidth = doc.page.width - 72;
    const colCount = report.columns.length;
    const colWidth = tableWidth / colCount;

    // Summary pills
    if (report.summary.length) {
      doc.fillColor('#0F172A').fontSize(9);
      const summaryText = report.summary
        .map((s) => `${s.label}: ${s.value}`)
        .join('   |   ');
      doc.text(summaryText, 36, y);
      y += 20;
    }

    const drawHeader = () => {
      doc.rect(36, y, tableWidth, 20).fill('#E2E8F0');
      doc.fillColor('#0F172A').fontSize(8);
      report.columns.forEach((col, i) => {
        doc.text(col.label, 40 + i * colWidth, y + 6, {
          width: colWidth - 8,
          ellipsis: true,
        });
      });
      y += 22;
    };

    drawHeader();

    for (const row of report.rows) {
      if (y > doc.page.height - 50) {
        doc.addPage({ margin: 36, size: 'A4', layout: 'landscape' });
        y = 40;
        drawHeader();
      }
      doc.fillColor('#1E293B').fontSize(8);
      report.columns.forEach((col, i) => {
        const raw = row[col.key];
        let text = String(raw ?? '');
        if (col.format === 'currency' && typeof raw === 'number') {
          text = raw.toLocaleString('es-DO', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          });
        } else if (col.format === 'percent' && typeof raw === 'number') {
          text = `${raw.toFixed(2)}%`;
        }
        doc.text(text, 40 + i * colWidth, y + 3, {
          width: colWidth - 8,
          ellipsis: true,
        });
      });
      doc
        .moveTo(36, y + 16)
        .lineTo(36 + tableWidth, y + 16)
        .strokeColor('#E2E8F0')
        .lineWidth(0.5)
        .stroke();
      y += 18;
    }

    doc.end();
  })
);

export default router;
