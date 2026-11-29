import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../utils/errors';
import { D, calcSaleTotals, round3, toNum } from '../../utils/decimal';

const router = Router();

function serializeSale(s: {
  id: string;
  invoiceNumber: string;
  date: Date;
  customerName: string;
  customerDocument: string;
  modality: string;
  paymentMethod: string;
  subtotal: unknown;
  discountTotal: unknown;
  netSales: unknown;
  taxRate: unknown;
  taxAmount: unknown;
  total: unknown;
  totalCost: unknown;
  grossMargin: unknown;
  status: string;
  stockOverrideAuthorizedBy?: { id: string; name: string } | null;
  stockOverrideReason: string;
  notes: string;
  user: { id: string; name: string };
  voidedBy?: { id: string; name: string } | null;
  voidedAt: Date | null;
  voidReason: string;
  isDemo: boolean;
  createdAt: Date;
  items?: Array<{
    id: string;
    productId: string;
    product: { code: string; name: string; unit: string; category: string };
    quantity: unknown;
    unitPrice: unknown;
    discount: unknown;
    lineSubtotal: unknown;
    lineNet: unknown;
    unitCost: unknown;
    lineCost: unknown;
    lineGrossProfit: unknown;
  }>;
}) {
  return {
    id: s.id,
    invoiceNumber: s.invoiceNumber,
    date: s.date,
    customerName: s.customerName,
    customerDocument: s.customerDocument,
    modality: s.modality,
    paymentMethod: s.paymentMethod,
    subtotal: toNum(s.subtotal as never),
    discountTotal: toNum(s.discountTotal as never),
    netSales: toNum(s.netSales as never),
    taxRate: toNum(s.taxRate as never),
    taxAmount: toNum(s.taxAmount as never),
    total: toNum(s.total as never),
    totalCost: toNum(s.totalCost as never),
    grossMargin: toNum(s.grossMargin as never),
    marginPct:
      toNum(s.netSales as never) > 0
        ? toNum(
            D(s.grossMargin as never)
              .div(D(s.netSales as never))
              .times(100)
          )
        : 0,
    status: s.status,
    stockOverrideAuthorizedBy: s.stockOverrideAuthorizedBy?.name || null,
    stockOverrideReason: s.stockOverrideReason,
    notes: s.notes,
    userName: s.user.name,
    voidedBy: s.voidedBy?.name || null,
    voidedAt: s.voidedAt,
    voidReason: s.voidReason,
    isDemo: s.isDemo,
    createdAt: s.createdAt,
    items: s.items?.map((item) => ({
      id: item.id,
      productId: item.productId,
      productCode: item.product.code,
      productName: item.product.name,
      productUnit: item.product.unit,
      productCategory: item.product.category,
      quantity: toNum(item.quantity as never, 3),
      unitPrice: toNum(item.unitPrice as never),
      discount: toNum(item.discount as never),
      lineSubtotal: toNum(item.lineSubtotal as never),
      lineNet: toNum(item.lineNet as never),
      unitCost: toNum(item.unitCost as never, 4),
      lineCost: toNum(item.lineCost as never),
      lineGrossProfit: toNum(item.lineGrossProfit as never),
    })),
  };
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const modality =
      typeof req.query.modality === 'string' ? req.query.modality : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const startDate =
      typeof req.query.startDate === 'string' && req.query.startDate
        ? new Date(req.query.startDate)
        : undefined;
    const endDate =
      typeof req.query.endDate === 'string' && req.query.endDate
        ? new Date(`${req.query.endDate}T23:59:59.999Z`)
        : undefined;

    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));

    const where: Record<string, unknown> = {};
    if (modality && modality !== 'ALL') where.modality = modality;
    if (status && status !== 'ALL') where.status = status;
    if (startDate || endDate) {
      where.date = {
        ...(startDate && { gte: startDate }),
        ...(endDate && { lte: endDate }),
      };
    }
    if (q) {
      where.OR = [
        { invoiceNumber: { contains: q } },
        { customerName: { contains: q } },
        { customerDocument: { contains: q } },
      ];
    }

    const [total, sales] = await Promise.all([
      prisma.sale.count({ where }),
      prisma.sale.findMany({
        where,
        orderBy: { date: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          user: { select: { id: true, name: true } },
          stockOverrideAuthorizedBy: { select: { id: true, name: true } },
          voidedBy: { select: { id: true, name: true } },
          items: {
            include: {
              product: {
                select: { code: true, name: true, unit: true, category: true },
              },
            },
          },
        },
      }),
    ]);

    res.json({
      sales: sales.map(serializeSale),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  })
);

router.get(
  '/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const saleId = String(req.params.id);
    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        user: { select: { id: true, name: true } },
        stockOverrideAuthorizedBy: { select: { id: true, name: true } },
        voidedBy: { select: { id: true, name: true } },
        items: {
          include: {
            product: {
              select: { code: true, name: true, unit: true, category: true },
            },
          },
        },
      },
    });

    if (!sale) {
      throw new AppError('Venta no encontrada.', 404, 'SALE_NOT_FOUND');
    }

    res.json({ sale: serializeSale(sale) });
  })
);

const createSaleSchema = z.object({
  date: z.string().optional(),
  customerName: z.string().max(120).optional().default(''),
  customerDocument: z.string().max(40).optional().default(''),
  modality: z.enum(['RETAIL', 'WHOLESALE']),
  paymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD', 'CREDIT']),
  globalDiscount: z.number().min(0).optional().default(0),
  taxRate: z.number().min(0).max(100).optional(),
  notes: z.string().max(500).optional().default(''),
  authorizeStockOverride: z.boolean().optional().default(false),
  stockOverrideReason: z.string().max(250).optional().default(''),
  adminOverrideEmail: z.string().optional(),
  adminOverridePassword: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive('Cantidad debe ser mayor a cero.'),
        unitPrice: z.number().min(0).optional(),
        discount: z.number().min(0).optional().default(0),
      })
    )
    .min(1, 'Debe agregar al menos un producto a la venta.'),
});

router.post(
  '/',
  authenticate,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const data = createSaleSchema.parse(req.body);

    const sale = await prisma.$transaction(async (tx) => {
      const config = await tx.systemConfig.findUnique({ where: { id: 1 } });
      const effectiveTaxRate =
        data.taxRate !== undefined
          ? data.taxRate
          : config
          ? toNum(config.taxRate)
          : 18;
      const invoicePrefix = config?.invoicePrefix || 'FAC';

      // Aggregate quantities per product to validate stock accurately if product repeated
      const productIds = [...new Set(data.items.map((i) => i.productId))];
      const dbProducts = await tx.product.findMany({
        where: { id: { in: productIds } },
      });
      const productMap = new Map(dbProducts.map((p) => [p.id, p]));

      const qtyByProduct = new Map<string, ReturnType<typeof D>>();
      for (const item of data.items) {
        const product = productMap.get(item.productId);
        if (!product) {
          throw new AppError(
            `Producto no encontrado (${item.productId}).`,
            404,
            'PRODUCT_NOT_FOUND'
          );
        }
        if (product.status !== 'ACTIVE') {
          throw new AppError(
            `El producto ${product.name} está inactivo y no puede venderse.`,
            400,
            'INACTIVE_PRODUCT'
          );
        }
        const prev = qtyByProduct.get(item.productId) || D(0);
        qtyByProduct.set(item.productId, prev.plus(D(item.quantity)));
      }

      // Check stock sufficiency
      const shortages: Array<{
        productId: string;
        name: string;
        available: number;
        requested: number;
      }> = [];
      for (const [pid, reqQty] of qtyByProduct.entries()) {
        const product = productMap.get(pid)!;
        if (D(product.stock).lt(reqQty)) {
          shortages.push({
            productId: pid,
            name: product.name,
            available: toNum(product.stock, 3),
            requested: toNum(reqQty, 3),
          });
        }
      }

      let overrideAuthorizerId: string | null = null;
      if (shortages.length > 0) {
        if (!data.authorizeStockOverride) {
          throw new AppError(
            `Inventario insuficiente para: ${shortages
              .map((s) => `${s.name} (disp: ${s.available}, sol: ${s.requested})`)
              .join(', ')}. Se requiere autorización administrativa explícita.`,
            400,
            'INSUFFICIENT_STOCK',
            { shortages, requiresAdminOverride: true }
          );
        }

        if (data.stockOverrideReason.trim().length < 5) {
          throw new AppError(
            'Debe indicar el motivo de la autorización administrativa (mínimo 5 caracteres).',
            400,
            'MISSING_OVERRIDE_REASON'
          );
        }

        if (req.user!.role === 'ADMIN') {
          overrideAuthorizerId = req.user!.id;
        } else {
          if (!data.adminOverrideEmail || !data.adminOverridePassword) {
            throw new AppError(
              'Se requieren credenciales de Administrador para autorizar venta sin inventario suficiente.',
              403,
              'ADMIN_AUTHORIZATION_REQUIRED',
              { shortages }
            );
          }
          const adminUser = await tx.user.findUnique({
            where: { email: data.adminOverrideEmail.toLowerCase().trim() },
          });
          if (!adminUser || !adminUser.active || adminUser.role !== 'ADMIN') {
            throw new AppError(
              'El usuario autorizador no es un Administrador activo.',
              403,
              'INVALID_ADMIN_OVERRIDE'
            );
          }
          const validAdmin = await bcrypt.compare(
            data.adminOverridePassword,
            adminUser.passwordHash
          );
          if (!validAdmin) {
            throw new AppError(
              'Contraseña de Administrador incorrecta.',
              403,
              'INVALID_ADMIN_OVERRIDE'
            );
          }
          overrideAuthorizerId = adminUser.id;
        }
      }

      // Compute exact financial totals using Decimal.js
      const calcInputs = data.items.map((item) => {
        const product = productMap.get(item.productId)!;
        const defaultPrice =
          data.modality === 'WHOLESALE'
            ? product.wholesalePrice
            : product.retailPrice;
        return {
          quantity: item.quantity,
          unitPrice: item.unitPrice !== undefined ? item.unitPrice : defaultPrice,
          discount: item.discount ?? 0,
          unitCost: product.unitCost,
        };
      });

      const totals = calcSaleTotals(
        calcInputs,
        data.globalDiscount,
        effectiveTaxRate
      );

      // Generate unique sequential invoice number
      const lastSale = await tx.sale.findFirst({
        orderBy: { createdAt: 'desc' },
        select: { invoiceNumber: true },
      });
      let nextSeq = 1;
      if (lastSale?.invoiceNumber) {
        const match = lastSale.invoiceNumber.match(/(\d+)$/);
        if (match) nextSeq = Number(match[1]) + 1;
      }
      const countSales = await tx.sale.count();
      if (countSales >= nextSeq) nextSeq = countSales + 1;
      const invoiceNumber = `${invoicePrefix}-${String(nextSeq).padStart(5, '0')}`;

      const saleDate = data.date ? new Date(data.date) : new Date();

      const createdSale = await tx.sale.create({
        data: {
          invoiceNumber,
          date: saleDate,
          customerName: data.customerName.trim() || 'Cliente Contado',
          customerDocument: data.customerDocument.trim(),
          modality: data.modality,
          paymentMethod: data.paymentMethod,
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          netSales: totals.netSales,
          taxRate: totals.taxRate,
          taxAmount: totals.taxAmount,
          total: totals.total,
          totalCost: totals.totalCost,
          grossMargin: totals.grossMargin,
          status: 'CONFIRMED',
          stockOverrideAuthorizedById: overrideAuthorizerId,
          stockOverrideReason: overrideAuthorizerId
            ? data.stockOverrideReason.trim()
            : '',
          notes: data.notes.trim(),
          userId: req.user!.id,
          isDemo: false,
          items: {
            create: data.items.map((item, idx) => ({
              productId: item.productId,
              quantity: totals.lines[idx].quantity,
              unitPrice: totals.lines[idx].unitPrice,
              discount: totals.lines[idx].discount,
              lineSubtotal: totals.lines[idx].lineSubtotal,
              lineNet: totals.lines[idx].lineNet,
              unitCost: totals.lines[idx].unitCost,
              lineCost: totals.lines[idx].lineCost,
              lineGrossProfit: totals.lines[idx].lineGrossProfit,
            })),
          },
        },
        include: {
          user: { select: { id: true, name: true } },
          stockOverrideAuthorizedBy: { select: { id: true, name: true } },
          items: {
            include: {
              product: {
                select: { code: true, name: true, unit: true, category: true },
              },
            },
          },
        },
      });

      // Deduct stock and record inventory movements per line item
      for (let i = 0; i < data.items.length; i++) {
        const item = data.items[i];
        const line = totals.lines[i];
        const currentProduct = await tx.product.findUniqueOrThrow({
          where: { id: item.productId },
        });
        const prevStock = round3(D(currentProduct.stock));
        const newStock = round3(prevStock.minus(line.quantity));

        await tx.product.update({
          where: { id: item.productId },
          data: { stock: newStock },
        });

        await tx.inventoryMovement.create({
          data: {
            productId: item.productId,
            type: 'SALE',
            direction: 'OUT',
            quantity: line.quantity,
            previousStock: prevStock,
            newStock,
            unitCost: line.unitCost,
            totalCost: line.lineCost,
            reference: invoiceNumber,
            notes: `Salida automática por venta ${invoiceNumber} (${
              data.modality === 'WHOLESALE' ? 'Mayor' : 'Detalle'
            })`,
            saleId: createdSale.id,
            userId: req.user!.id,
            isDemo: false,
          },
        });
      }

      // Automatically record INCOME transaction (netSales to match Gross Profit = Net Sales - COGS)
      const categoryName =
        data.modality === 'WHOLESALE'
          ? 'Ventas al Por Mayor'
          : 'Ventas al Detalle';

      const incomeCategory = await tx.financialCategory.upsert({
        where: { name_type: { name: categoryName, type: 'INCOME' } },
        update: {},
        create: {
          name: categoryName,
          type: 'INCOME',
          isSystem: true,
        },
      });

      await tx.financialTransaction.create({
        data: {
          date: saleDate,
          type: 'INCOME',
          categoryId: incomeCategory.id,
          description: `Ingreso automático por venta ${invoiceNumber} — ${
            data.customerName.trim() || 'Cliente Contado'
          } (Total c/imp: ${toNum(totals.total)})`,
          amount: totals.netSales,
          paymentMethod: data.paymentMethod,
          reference: invoiceNumber,
          saleId: createdSale.id,
          isAutoGenerated: true,
          countsAsOperatingExpense: false,
          status: 'CONFIRMED',
          userId: req.user!.id,
          isDemo: false,
        },
      });

      return createdSale;
    });

    res.status(201).json({ sale: serializeSale(sale) });
  })
);

const voidSaleSchema = z.object({
  action: z.enum(['VOID', 'RETURN']).default('VOID'),
  reason: z.string().min(4, 'Debe indicar el motivo de la anulación o devolución.').max(300),
});

router.post(
  '/:id/void',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const saleId = String(req.params.id);
    const { action, reason } = voidSaleSchema.parse(req.body);

    const updatedSale = await prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: saleId },
        include: {
          items: true,
          financialTx: true,
        },
      });

      if (!sale) {
        throw new AppError('Venta no encontrada.', 404, 'SALE_NOT_FOUND');
      }
      if (sale.status !== 'CONFIRMED') {
        throw new AppError(
          'Esta venta ya fue anulada o devuelta anteriormente.',
          400,
          'SALE_ALREADY_VOIDED'
        );
      }

      const newStatus = action === 'RETURN' ? 'RETURNED' : 'VOIDED';
      const movType = action === 'RETURN' ? 'RETURN_IN' : 'VOID_IN';

      for (const item of sale.items) {
        const product = await tx.product.findUniqueOrThrow({
          where: { id: item.productId },
        });
        const prevStock = round3(D(product.stock));
        const qty = round3(D(item.quantity));
        const newStock = round3(prevStock.plus(qty));

        await tx.product.update({
          where: { id: item.productId },
          data: { stock: newStock },
        });

        await tx.inventoryMovement.create({
          data: {
            productId: item.productId,
            type: movType,
            direction: 'IN',
            quantity: qty,
            previousStock: prevStock,
            newStock,
            unitCost: item.unitCost,
            totalCost: item.lineCost,
            reference: sale.invoiceNumber,
            notes: `${
              action === 'RETURN' ? 'Devolución' : 'Anulación'
            } de venta ${sale.invoiceNumber}: ${reason.trim()}`,
            saleId: sale.id,
            userId: req.user!.id,
            isDemo: sale.isDemo,
          },
        });
      }

      if (sale.financialTx) {
        await tx.financialTransaction.update({
          where: { id: sale.financialTx.id },
          data: {
            status: 'VOIDED',
            voidedById: req.user!.id,
            voidedAt: new Date(),
            voidReason: reason.trim(),
          },
        });
      }

      return tx.sale.update({
        where: { id: sale.id },
        data: {
          status: newStatus,
          voidedById: req.user!.id,
          voidedAt: new Date(),
          voidReason: reason.trim(),
        },
        include: {
          user: { select: { id: true, name: true } },
          stockOverrideAuthorizedBy: { select: { id: true, name: true } },
          voidedBy: { select: { id: true, name: true } },
          items: {
            include: {
              product: {
                select: { code: true, name: true, unit: true, category: true },
              },
            },
          },
        },
      });
    });

    res.json({ sale: serializeSale(updatedSale) });
  })
);

router.delete(
  '/:id',
  authenticate,
  asyncHandler(async () => {
    throw new AppError(
      'No se permite eliminar ventas confirmadas. Utilice la opción de Anular o Devolver para conservar la trazabilidad.',
      405,
      'IMMUTABLE_SALE'
    );
  })
);

export default router;
