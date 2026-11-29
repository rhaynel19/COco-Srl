import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { authenticate } from '../../middleware/auth';
import { asyncHandler } from '../../utils/errors';
import { D, round2, toNum } from '../../utils/decimal';

const router = Router();

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const startDate =
      typeof req.query.startDate === 'string' && req.query.startDate
        ? new Date(req.query.startDate)
        : undefined;
    const endDate =
      typeof req.query.endDate === 'string' && req.query.endDate
        ? new Date(`${req.query.endDate}T23:59:59.999Z`)
        : undefined;
    const productId =
      typeof req.query.productId === 'string' && req.query.productId !== 'ALL'
        ? req.query.productId
        : undefined;
    const modality =
      typeof req.query.modality === 'string' && req.query.modality !== 'ALL'
        ? req.query.modality
        : undefined;

    const dateFilter =
      startDate || endDate
        ? {
            ...(startDate && { gte: startDate }),
            ...(endDate && { lte: endDate }),
          }
        : undefined;

    const [products, confirmedSales, financialTxs] = await Promise.all([
      prisma.product.findMany({
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
      }),
      prisma.sale.findMany({
        where: {
          status: 'CONFIRMED',
          ...(dateFilter && { date: dateFilter }),
          ...(modality && { modality }),
        },
        include: {
          items: {
            include: {
              product: {
                select: { id: true, code: true, name: true, category: true, unit: true },
              },
            },
          },
        },
        orderBy: { date: 'asc' },
      }),
      prisma.financialTransaction.findMany({
        where: {
          status: 'CONFIRMED',
          ...(dateFilter && { date: dateFilter }),
        },
        include: {
          category: { select: { name: true } },
        },
        orderBy: { date: 'asc' },
      }),
    ]);

    // Inventory KPIs (live current inventory, optionally filtered by product)
    const activeProducts = products.filter(
      (p) => p.status === 'ACTIVE' && (!productId || p.id === productId)
    );
    const inventoryValue = round2(
      activeProducts.reduce(
        (acc, p) => acc.plus(D(p.stock).times(D(p.unitCost))),
        D(0)
      )
    );
    const lowStockProducts = activeProducts
      .filter((p) => D(p.stock).lte(D(p.minStock)))
      .map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        category: p.category,
        unit: p.unit,
        stock: toNum(p.stock, 3),
        minStock: toNum(p.minStock, 3),
        unitCost: toNum(p.unitCost, 4),
      }));

    const unitsByProduct = activeProducts.map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      category: p.category,
      unit: p.unit,
      stock: toNum(p.stock, 3),
      minStock: toNum(p.minStock, 3),
      inventoryValue: toNum(D(p.stock).times(D(p.unitCost)), 2),
      isLowStock: D(p.stock).lte(D(p.minStock)),
    }));

    // Sales & Profitability metrics (respecting productId and modality filters)
    let netSalesTotal = D(0);
    let cogsTotal = D(0);
    let retailSales = D(0);
    let retailCount = 0;
    let wholesaleSales = D(0);
    let wholesaleCount = 0;

    const productAgg = new Map<
      string,
      {
        productId: string;
        code: string;
        name: string;
        category: string;
        unit: string;
        unitsSold: ReturnType<typeof D>;
        netSales: ReturnType<typeof D>;
        totalCost: ReturnType<typeof D>;
        grossProfit: ReturnType<typeof D>;
      }
    >();

    const seriesMap = new Map<
      string,
      {
        date: string;
        income: ReturnType<typeof D>;
        expenses: ReturnType<typeof D>;
        cogs: ReturnType<typeof D>;
      }
    >();

    for (const sale of confirmedSales) {
      const matchingItems = productId
        ? sale.items.filter((i) => i.productId === productId)
        : sale.items;

      if (matchingItems.length === 0) continue;

      let saleFilteredNet = D(0);
      let saleFilteredCost = D(0);

      if (!productId) {
        // Use exact sale header totals (includes any global discount)
        saleFilteredNet = D(sale.netSales);
        saleFilteredCost = D(sale.totalCost);
      } else {
        for (const item of matchingItems) {
          saleFilteredNet = saleFilteredNet.plus(D(item.lineNet));
          saleFilteredCost = saleFilteredCost.plus(D(item.lineCost));
        }
      }

      netSalesTotal = netSalesTotal.plus(saleFilteredNet);
      cogsTotal = cogsTotal.plus(saleFilteredCost);

      if (sale.modality === 'RETAIL') {
        retailSales = retailSales.plus(saleFilteredNet);
        retailCount += 1;
      } else {
        wholesaleSales = wholesaleSales.plus(saleFilteredNet);
        wholesaleCount += 1;
      }

      const dayKey = sale.date.toISOString().slice(0, 10);
      const entry = seriesMap.get(dayKey) || {
        date: dayKey,
        income: D(0),
        expenses: D(0),
        cogs: D(0),
      };
      // If product or modality filter is active, use filtered sales for chart income
      if (productId || modality) {
        entry.income = entry.income.plus(saleFilteredNet);
      }
      entry.cogs = entry.cogs.plus(saleFilteredCost);
      seriesMap.set(dayKey, entry);

      for (const item of matchingItems) {
        const cur = productAgg.get(item.productId) || {
          productId: item.productId,
          code: item.product.code,
          name: item.product.name,
          category: item.product.category,
          unit: item.product.unit,
          unitsSold: D(0),
          netSales: D(0),
          totalCost: D(0),
          grossProfit: D(0),
        };
        cur.unitsSold = cur.unitsSold.plus(D(item.quantity));
        cur.netSales = cur.netSales.plus(D(item.lineNet));
        cur.totalCost = cur.totalCost.plus(D(item.lineCost));
        cur.grossProfit = cur.grossProfit.plus(D(item.lineGrossProfit));
        productAgg.set(item.productId, cur);
      }
    }

    // Operating income & expenses from FinancialTransaction
    let otherIncomeTotal = D(0);
    let operatingExpensesTotal = D(0);
    let totalRecordedIncome = D(0);
    const expensesByCategoryMap = new Map<string, ReturnType<typeof D>>();

    for (const tx of financialTxs) {
      const dayKey = tx.date.toISOString().slice(0, 10);
      const entry = seriesMap.get(dayKey) || {
        date: dayKey,
        income: D(0),
        expenses: D(0),
        cogs: D(0),
      };

      if (tx.type === 'INCOME') {
        if (!tx.saleId) {
          otherIncomeTotal = otherIncomeTotal.plus(D(tx.amount));
        }
        totalRecordedIncome = totalRecordedIncome.plus(D(tx.amount));
        if (!productId && !modality) {
          entry.income = entry.income.plus(D(tx.amount));
        }
      } else if (tx.type === 'EXPENSE' && tx.countsAsOperatingExpense) {
        operatingExpensesTotal = operatingExpensesTotal.plus(D(tx.amount));
        entry.expenses = entry.expenses.plus(D(tx.amount));
        const catSum = expensesByCategoryMap.get(tx.category.name) || D(0);
        expensesByCategoryMap.set(tx.category.name, catSum.plus(D(tx.amount)));
      }

      seriesMap.set(dayKey, entry);
    }

    // Rule 3 & 4:
    // Beneficio Bruto = Ventas Netas - Costo de Productos Vendidos (COGS)
    // Beneficio Neto Estimado = Beneficio Bruto (+ otros ingresos si no filtrado) - Gastos Operativos
    const grossProfit = round2(netSalesTotal.minus(cogsTotal));
    const effectiveTotalIncome =
      productId || modality
        ? round2(netSalesTotal)
        : round2(netSalesTotal.plus(otherIncomeTotal));
    const estimatedNetProfit =
      productId || modality
        ? round2(grossProfit.minus(operatingExpensesTotal))
        : round2(grossProfit.plus(otherIncomeTotal).minus(operatingExpensesTotal));

    const profitabilityList = Array.from(productAgg.values())
      .map((p) => ({
        productId: p.productId,
        code: p.code,
        name: p.name,
        category: p.category,
        unit: p.unit,
        unitsSold: toNum(p.unitsSold, 3),
        netSales: toNum(round2(p.netSales)),
        totalCost: toNum(round2(p.totalCost)),
        grossProfit: toNum(round2(p.grossProfit)),
        marginPct: p.netSales.gt(0)
          ? toNum(p.grossProfit.div(p.netSales).times(100))
          : 0,
      }))
      .sort((a, b) => b.netSales - a.netSales);

    const evolutionSeries = Array.from(seriesMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        income: toNum(round2(d.income)),
        expenses: toNum(round2(d.expenses)),
        cogs: toNum(round2(d.cogs)),
      }));

    const expensesByCategory = Array.from(expensesByCategoryMap.entries())
      .map(([category, amount]) => ({
        category,
        amount: toNum(round2(amount)),
      }))
      .sort((a, b) => b.amount - a.amount);

    res.json({
      kpis: {
        totalIncome: toNum(effectiveTotalIncome),
        salesRevenue: toNum(round2(netSalesTotal)),
        otherIncome: toNum(round2(otherIncomeTotal)),
        totalExpenses: toNum(round2(operatingExpensesTotal)),
        cogs: toNum(round2(cogsTotal)),
        grossProfit: toNum(grossProfit),
        grossMarginPct: netSalesTotal.gt(0)
          ? toNum(grossProfit.div(netSalesTotal).times(100))
          : 0,
        netProfit: toNum(estimatedNetProfit),
        inventoryValue: toNum(inventoryValue),
        lowStockCount: lowStockProducts.length,
        activeProductsCount: activeProducts.length,
      },
      retailVsWholesale: [
        {
          modality: 'RETAIL',
          label: 'Detalle',
          sales: toNum(round2(retailSales)),
          count: retailCount,
        },
        {
          modality: 'WHOLESALE',
          label: 'Por Mayor',
          sales: toNum(round2(wholesaleSales)),
          count: wholesaleCount,
        },
      ],
      unitsByProduct,
      lowStockProducts,
      evolutionSeries,
      topSellingProducts: profitabilityList.slice(0, 6),
      productProfitability: profitabilityList,
      expensesByCategory,
    });
  })
);

export default router;
