import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../utils/errors';
import { D, round2, toNum } from '../../utils/decimal';

const router = Router();

function buildDedupeKey(
  type: string,
  categoryId: string,
  date: Date,
  amount: string,
  reference: string,
  description: string
): string {
  const day = date.toISOString().slice(0, 10);
  const normRef = reference.trim().toLowerCase();
  const normDesc = description.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${type}|${categoryId}|${day}|${amount}|${normRef}|${normDesc}`;
}

router.get(
  '/categories',
  authenticate,
  asyncHandler(async (_req, res) => {
    const categories = await prisma.financialCategory.findMany({
      where: { active: true },
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });
    res.json({ categories });
  })
);

const createCategorySchema = z.object({
  name: z.string().min(2, 'Nombre requerido.').max(60),
  type: z.enum(['INCOME', 'EXPENSE']),
});

router.post(
  '/categories',
  authenticate,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const data = createCategorySchema.parse(req.body);
    const name = data.name.trim();

    const exists = await prisma.financialCategory.findUnique({
      where: { name_type: { name, type: data.type } },
    });
    if (exists) {
      if (!exists.active) {
        const reactivated = await prisma.financialCategory.update({
          where: { id: exists.id },
          data: { active: true },
        });
        res.status(201).json({ category: reactivated });
        return;
      }
      throw new AppError(
        `La categoría "${name}" ya existe para este tipo de operación.`,
        409,
        'DUPLICATE_CATEGORY'
      );
    }

    const category = await prisma.financialCategory.create({
      data: { name, type: data.type, isSystem: false },
    });
    res.status(201).json({ category });
  })
);

router.get(
  '/transactions',
  authenticate,
  asyncHandler(async (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const categoryId =
      typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const startDate =
      typeof req.query.startDate === 'string' && req.query.startDate
        ? new Date(req.query.startDate)
        : undefined;
    const endDate =
      typeof req.query.endDate === 'string' && req.query.endDate
        ? new Date(`${req.query.endDate}T23:59:59.999Z`)
        : undefined;

    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));

    const where: Record<string, unknown> = {};
    if (type && type !== 'ALL') where.type = type;
    if (categoryId && categoryId !== 'ALL') where.categoryId = categoryId;
    if (status && status !== 'ALL') where.status = status;
    if (startDate || endDate) {
      where.date = {
        ...(startDate && { gte: startDate }),
        ...(endDate && { lte: endDate }),
      };
    }
    if (q) {
      where.OR = [
        { description: { contains: q } },
        { reference: { contains: q } },
        { category: { name: { contains: q } } },
      ];
    }

    const [total, rows, allConfirmedInRange] = await Promise.all([
      prisma.financialTransaction.count({ where }),
      prisma.financialTransaction.findMany({
        where,
        orderBy: { date: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          category: { select: { id: true, name: true, type: true } },
          user: { select: { id: true, name: true } },
          voidedBy: { select: { id: true, name: true } },
        },
      }),
      prisma.financialTransaction.findMany({
        where: { ...where, status: 'CONFIRMED' },
        select: { type: true, amount: true, countsAsOperatingExpense: true },
      }),
    ]);

    let totalIncome = D(0);
    let totalOperatingExpenses = D(0);
    let totalInventoryPurchases = D(0);

    for (const row of allConfirmedInRange) {
      if (row.type === 'INCOME') {
        totalIncome = totalIncome.plus(D(row.amount));
      } else if (row.type === 'EXPENSE' && row.countsAsOperatingExpense) {
        totalOperatingExpenses = totalOperatingExpenses.plus(D(row.amount));
      } else if (row.type === 'INVENTORY_PURCHASE' || !row.countsAsOperatingExpense) {
        totalInventoryPurchases = totalInventoryPurchases.plus(D(row.amount));
      }
    }

    res.json({
      transactions: rows.map((t) => ({
        id: t.id,
        date: t.date,
        type: t.type,
        categoryId: t.categoryId,
        categoryName: t.category.name,
        description: t.description,
        amount: toNum(t.amount),
        paymentMethod: t.paymentMethod,
        reference: t.reference,
        saleId: t.saleId,
        inventoryMovementId: t.inventoryMovementId,
        isAutoGenerated: t.isAutoGenerated,
        countsAsOperatingExpense: t.countsAsOperatingExpense,
        status: t.status,
        userName: t.user.name,
        voidedBy: t.voidedBy?.name || null,
        voidedAt: t.voidedAt,
        voidReason: t.voidReason,
        isDemo: t.isDemo,
        createdAt: t.createdAt,
      })),
      summary: {
        totalIncome: toNum(round2(totalIncome)),
        totalOperatingExpenses: toNum(round2(totalOperatingExpenses)),
        totalInventoryPurchases: toNum(round2(totalInventoryPurchases)),
        netCashOperating: toNum(round2(totalIncome.minus(totalOperatingExpenses))),
      },
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  })
);

const createTxSchema = z.object({
  date: z.string().optional(),
  type: z.enum(['INCOME', 'EXPENSE']),
  categoryId: z.string().min(1, 'Categoría requerida.'),
  description: z.string().min(3, 'Descripción requerida.').max(300),
  amount: z.number().positive('El monto debe ser mayor a cero.'),
  paymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD', 'CREDIT']),
  reference: z.string().max(80).optional().default(''),
  confirmNotDuplicate: z.boolean().optional().default(false),
});

router.post(
  '/transactions',
  authenticate,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const data = createTxSchema.parse(req.body);
    const category = await prisma.financialCategory.findUnique({
      where: { id: data.categoryId },
    });
    if (!category || !category.active) {
      throw new AppError('Categoría financiera no encontrada.', 404, 'CATEGORY_NOT_FOUND');
    }

    if (category.type !== data.type) {
      throw new AppError(
        'La categoría seleccionada no corresponde al tipo de operación.',
        400,
        'CATEGORY_TYPE_MISMATCH'
      );
    }

    // Evitar duplicidad de ingresos provenientes de ventas
    if (
      data.type === 'INCOME' &&
      (category.name === 'Ventas al Detalle' ||
        category.name === 'Ventas al Por Mayor')
    ) {
      throw new AppError(
        'Los ingresos por ventas se generan automáticamente desde el módulo de Ventas para evitar duplicidad.',
        400,
        'AUTO_SALES_INCOME_ONLY'
      );
    }

    const txDate = data.date ? new Date(data.date) : new Date();
    const amount = round2(D(data.amount));
    const reference = data.reference.trim();
    const dedupeKey = buildDedupeKey(
      data.type,
      data.categoryId,
      txDate,
      amount.toFixed(2),
      reference,
      data.description
    );

    if (!data.confirmNotDuplicate) {
      if (reference) {
        const refDup = await prisma.financialTransaction.findFirst({
          where: {
            status: 'CONFIRMED',
            type: data.type,
            reference,
            amount,
          },
        });
        if (refDup) {
          throw new AppError(
            `Posible registro duplicado: ya existe una transacción confirmada con la referencia "${reference}" y el mismo monto.`,
            409,
            'DUPLICATE_TRANSACTION',
            { existingId: refDup.id }
          );
        }
      }

      const keyDup = await prisma.financialTransaction.findFirst({
        where: {
          status: 'CONFIRMED',
          dedupeKey,
        },
      });
      if (keyDup) {
        throw new AppError(
          'Posible registro duplicado: ya existe un movimiento idéntico en la misma fecha, categoría y monto.',
          409,
          'DUPLICATE_TRANSACTION',
          { existingId: keyDup.id }
        );
      }
    }

    // Regla 5: si se registra manualmente bajo "Compras de Mercancía", no contabilizar como gasto operativo
    const isMerchandisePurchase = category.name === 'Compras de Mercancía';
    const effectiveType = isMerchandisePurchase ? 'INVENTORY_PURCHASE' : data.type;
    const countsAsOperatingExpense =
      data.type === 'EXPENSE' && !isMerchandisePurchase;

    const created = await prisma.financialTransaction.create({
      data: {
        date: txDate,
        type: effectiveType,
        categoryId: category.id,
        description: data.description.trim(),
        amount,
        paymentMethod: data.paymentMethod,
        reference,
        isAutoGenerated: false,
        countsAsOperatingExpense,
        status: 'CONFIRMED',
        dedupeKey,
        userId: req.user!.id,
        isDemo: false,
      },
      include: {
        category: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
      },
    });

    res.status(201).json({
      transaction: {
        id: created.id,
        date: created.date,
        type: created.type,
        categoryId: created.categoryId,
        categoryName: created.category.name,
        description: created.description,
        amount: toNum(created.amount),
        paymentMethod: created.paymentMethod,
        reference: created.reference,
        isAutoGenerated: created.isAutoGenerated,
        countsAsOperatingExpense: created.countsAsOperatingExpense,
        status: created.status,
        userName: created.user.name,
        createdAt: created.createdAt,
      },
    });
  })
);

const updateTxSchema = z.object({
  date: z.string().optional(),
  categoryId: z.string().optional(),
  description: z.string().min(3).max(300).optional(),
  amount: z.number().positive().optional(),
  paymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD', 'CREDIT']).optional(),
  reference: z.string().max(80).optional(),
});

router.patch(
  '/transactions/:id',
  authenticate,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const txId = String(req.params.id);
    const data = updateTxSchema.parse(req.body);
    const existing = await prisma.financialTransaction.findUnique({
      where: { id: txId },
      include: { category: true },
    });

    if (!existing) {
      throw new AppError('Transacción no encontrada.', 404, 'TX_NOT_FOUND');
    }
    if (existing.status !== 'CONFIRMED') {
      throw new AppError(
        'No se puede editar una transacción anulada.',
        400,
        'TX_VOIDED'
      );
    }
    if (existing.isAutoGenerated) {
      throw new AppError(
        'Los registros generados automáticamente desde Ventas o Compras de Inventario no pueden editarse manualmente. Anule la operación de origen si requiere corrección.',
        400,
        'AUTO_TX_READONLY'
      );
    }

    if (data.amount !== undefined && req.user!.role !== 'ADMIN') {
      throw new AppError(
        'Solo un Administrador puede modificar el monto de una transacción confirmada.',
        403,
        'ADMIN_REQUIRED_FOR_AMOUNT_EDIT'
      );
    }

    let nextCategory = existing.category;
    if (data.categoryId && data.categoryId !== existing.categoryId) {
      const cat = await prisma.financialCategory.findUnique({
        where: { id: data.categoryId },
      });
      if (!cat) {
        throw new AppError('Categoría no encontrada.', 404, 'CATEGORY_NOT_FOUND');
      }
      if (
        cat.name === 'Ventas al Detalle' ||
        cat.name === 'Ventas al Por Mayor'
      ) {
        throw new AppError(
          'No puede asignar manualmente categorías exclusivas de ventas automáticas.',
          400,
          'AUTO_SALES_INCOME_ONLY'
        );
      }
      nextCategory = cat;
    }

    const nextDate = data.date ? new Date(data.date) : existing.date;
    const nextAmount =
      data.amount !== undefined ? round2(D(data.amount)) : D(existing.amount);
    const nextRef =
      data.reference !== undefined ? data.reference.trim() : existing.reference;
    const nextDesc =
      data.description !== undefined
        ? data.description.trim()
        : existing.description;

    const updated = await prisma.financialTransaction.update({
      where: { id: existing.id },
      data: {
        date: nextDate,
        categoryId: nextCategory.id,
        description: nextDesc,
        amount: nextAmount,
        paymentMethod: data.paymentMethod ?? existing.paymentMethod,
        reference: nextRef,
        dedupeKey: buildDedupeKey(
          existing.type,
          nextCategory.id,
          nextDate,
          nextAmount.toFixed(2),
          nextRef,
          nextDesc
        ),
      },
      include: {
        category: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
      },
    });

    res.json({
      transaction: {
        id: updated.id,
        date: updated.date,
        type: updated.type,
        categoryId: updated.categoryId,
        categoryName: updated.category.name,
        description: updated.description,
        amount: toNum(updated.amount),
        paymentMethod: updated.paymentMethod,
        reference: updated.reference,
        isAutoGenerated: updated.isAutoGenerated,
        countsAsOperatingExpense: updated.countsAsOperatingExpense,
        status: updated.status,
        userName: updated.user.name,
        createdAt: updated.createdAt,
      },
    });
  })
);

const voidTxSchema = z.object({
  reason: z.string().min(4, 'Debe indicar el motivo de anulación.').max(300),
});

router.post(
  '/transactions/:id/void',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const txId = String(req.params.id);
    const { reason } = voidTxSchema.parse(req.body);
    const existing = await prisma.financialTransaction.findUnique({
      where: { id: txId },
    });

    if (!existing) {
      throw new AppError('Transacción no encontrada.', 404, 'TX_NOT_FOUND');
    }
    if (existing.status !== 'CONFIRMED') {
      throw new AppError('La transacción ya fue anulada.', 400, 'ALREADY_VOIDED');
    }
    if (existing.saleId) {
      throw new AppError(
        'Esta transacción proviene de una venta. Debe anular la venta desde el módulo de Ventas para revertir inventario e ingreso de forma atómica.',
        400,
        'VOID_FROM_SALE'
      );
    }

    const updated = await prisma.financialTransaction.update({
      where: { id: existing.id },
      data: {
        status: 'VOIDED',
        voidedById: req.user!.id,
        voidedAt: new Date(),
        voidReason: reason.trim(),
      },
      include: {
        category: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        voidedBy: { select: { id: true, name: true } },
      },
    });

    res.json({
      transaction: {
        id: updated.id,
        status: updated.status,
        voidedBy: updated.voidedBy?.name || null,
        voidedAt: updated.voidedAt,
        voidReason: updated.voidReason,
      },
    });
  })
);

router.delete(
  '/transactions/:id',
  authenticate,
  asyncHandler(async () => {
    throw new AppError(
      'Por integridad contable, no se permite eliminar operaciones financieras confirmadas. Utilice la función de Anulación con trazabilidad.',
      405,
      'IMMUTABLE_TRANSACTION'
    );
  })
);

export default router;
