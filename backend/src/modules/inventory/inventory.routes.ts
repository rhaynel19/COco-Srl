import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../utils/errors';
import {
  D,
  calcWeightedAverageCost,
  round2,
  round3,
  round4,
  toNum,
} from '../../utils/decimal';

const router = Router();

router.get(
  '/movements',
  authenticate,
  asyncHandler(async (req, res) => {
    const productId =
      typeof req.query.productId === 'string' ? req.query.productId : undefined;
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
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
    if (productId && productId !== 'ALL') where.productId = productId;
    if (type && type !== 'ALL') where.type = type;
    if (startDate || endDate) {
      where.createdAt = {
        ...(startDate && { gte: startDate }),
        ...(endDate && { lte: endDate }),
      };
    }
    if (q) {
      where.OR = [
        { reference: { contains: q } },
        { notes: { contains: q } },
        { product: { name: { contains: q } } },
        { product: { code: { contains: q } } },
      ];
    }

    const [total, rows] = await Promise.all([
      prisma.inventoryMovement.count({ where }),
      prisma.inventoryMovement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          product: { select: { id: true, code: true, name: true, unit: true, category: true } },
          user: { select: { id: true, name: true, role: true } },
        },
      }),
    ]);

    res.json({
      movements: rows.map((m) => ({
        id: m.id,
        productId: m.productId,
        productCode: m.product.code,
        productName: m.product.name,
        productUnit: m.product.unit,
        productCategory: m.product.category,
        type: m.type,
        direction: m.direction,
        quantity: toNum(m.quantity, 3),
        previousStock: toNum(m.previousStock, 3),
        newStock: toNum(m.newStock, 3),
        unitCost: toNum(m.unitCost, 4),
        totalCost: toNum(m.totalCost, 2),
        reference: m.reference,
        notes: m.notes,
        saleId: m.saleId,
        userName: m.user.name,
        isDemo: m.isDemo,
        createdAt: m.createdAt,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  })
);

const movementSchema = z.object({
  productId: z.string().min(1, 'Producto requerido.'),
  type: z.enum(['ENTRY', 'EXIT', 'ADJUSTMENT', 'PURCHASE']),
  direction: z.enum(['IN', 'OUT']).optional(),
  quantity: z.number().positive('La cantidad debe ser mayor a cero.'),
  unitCost: z.number().min(0).optional(),
  reference: z.string().max(80).optional().default(''),
  notes: z.string().min(3, 'Debe registrar observaciones del movimiento.').max(500),
  paymentMethod: z.enum(['CASH', 'TRANSFER', 'CARD', 'CREDIT']).optional().default('CASH'),
  recordCashOutflow: z.boolean().optional().default(true),
  allowNegativeOverride: z.boolean().optional().default(false),
});

router.post(
  '/movements',
  authenticate,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const data = movementSchema.parse(req.body);

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: data.productId },
      });

      if (!product) {
        throw new AppError('Producto no encontrado.', 404, 'PRODUCT_NOT_FOUND');
      }

      const qty = round3(D(data.quantity));
      const prevStock = round3(D(product.stock));
      let direction: 'IN' | 'OUT' = 'IN';

      if (data.type === 'ENTRY' || data.type === 'PURCHASE') {
        direction = 'IN';
      } else if (data.type === 'EXIT') {
        direction = 'OUT';
      } else {
        // ADJUSTMENT
        direction = data.direction || 'IN';
      }

      if (direction === 'OUT' && prevStock.lt(qty)) {
        if (!(req.user!.role === 'ADMIN' && data.allowNegativeOverride)) {
          throw new AppError(
            `Existencias insuficientes para ${product.name}. Disponible: ${toNum(prevStock, 3)} ${product.unit}.`,
            400,
            'INSUFFICIENT_STOCK'
          );
        }
      }

      const newStock =
        direction === 'IN'
          ? round3(prevStock.plus(qty))
          : round3(prevStock.minus(qty));

      let movementUnitCost = round4(D(product.unitCost));
      let updatedProductCost = movementUnitCost;

      if (data.type === 'PURCHASE') {
        if (data.unitCost === undefined) {
          throw new AppError(
            'Debe indicar el costo unitario de compra para actualizar el costo promedio.',
            400,
            'MISSING_PURCHASE_COST'
          );
        }
        movementUnitCost = round4(D(data.unitCost));
        updatedProductCost = calcWeightedAverageCost(
          prevStock,
          product.unitCost,
          qty,
          movementUnitCost
        );
      } else if (data.type === 'ENTRY' && data.unitCost !== undefined) {
        movementUnitCost = round4(D(data.unitCost));
      }

      const totalCost = round2(qty.times(movementUnitCost));

      await tx.product.update({
        where: { id: product.id },
        data: {
          stock: newStock,
          ...(data.type === 'PURCHASE' && { unitCost: updatedProductCost }),
        },
      });

      const movement = await tx.inventoryMovement.create({
        data: {
          productId: product.id,
          type: data.type,
          direction,
          quantity: qty,
          previousStock: prevStock,
          newStock,
          unitCost: movementUnitCost,
          totalCost,
          reference: data.reference.trim(),
          notes: data.notes.trim(),
          userId: req.user!.id,
          isDemo: false,
        },
        include: {
          product: { select: { id: true, code: true, name: true, unit: true } },
          user: { select: { id: true, name: true } },
        },
      });

      // Regla 5: Las compras de mercancía incrementan inventario y actualizan su costo;
      // se registran como salida de capital/compra de inventario (no gasto operativo).
      if (data.type === 'PURCHASE' && data.recordCashOutflow && totalCost.gt(0)) {
        const purchaseCategory = await tx.financialCategory.upsert({
          where: { name_type: { name: 'Compras de Mercancía', type: 'EXPENSE' } },
          update: {},
          create: {
            name: 'Compras de Mercancía',
            type: 'EXPENSE',
            isSystem: true,
          },
        });

        await tx.financialTransaction.create({
          data: {
            date: new Date(),
            type: 'INVENTORY_PURCHASE',
            categoryId: purchaseCategory.id,
            description: `Compra de mercancía: ${toNum(qty, 3)} ${product.unit} de ${product.name}`,
            amount: totalCost,
            paymentMethod: data.paymentMethod,
            reference: data.reference.trim() || `COMP-${movement.id.slice(-6).toUpperCase()}`,
            inventoryMovementId: movement.id,
            isAutoGenerated: true,
            countsAsOperatingExpense: false,
            status: 'CONFIRMED',
            userId: req.user!.id,
            isDemo: false,
          },
        });
      }

      return { movement, updatedUnitCost: toNum(updatedProductCost, 4) };
    });

    res.status(201).json({
      movement: {
        id: result.movement.id,
        productId: result.movement.productId,
        productCode: result.movement.product.code,
        productName: result.movement.product.name,
        type: result.movement.type,
        direction: result.movement.direction,
        quantity: toNum(result.movement.quantity, 3),
        previousStock: toNum(result.movement.previousStock, 3),
        newStock: toNum(result.movement.newStock, 3),
        unitCost: toNum(result.movement.unitCost, 4),
        totalCost: toNum(result.movement.totalCost, 2),
        updatedProductUnitCost: result.updatedUnitCost,
        reference: result.movement.reference,
        notes: result.movement.notes,
        userName: result.movement.user.name,
        createdAt: result.movement.createdAt,
      },
    });
  })
);

router.delete(
  '/movements/:id',
  authenticate,
  asyncHandler(async (_req, _res) => {
    throw new AppError(
      'Por regla contable y de auditoría, no se permite eliminar movimientos de inventario confirmados. Registre un ajuste inverso.',
      405,
      'IMMUTABLE_MOVEMENT'
    );
  })
);

export default router;
