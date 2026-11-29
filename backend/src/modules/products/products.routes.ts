import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../utils/errors';
import { D, round2, round3, round4, toNum } from '../../utils/decimal';

const router = Router();

function serializeProduct(p: {
  id: string;
  code: string;
  barcode: string | null;
  name: string;
  description: string;
  category: string;
  unit: string;
  unitCost: unknown;
  retailPrice: unknown;
  wholesalePrice: unknown;
  stock: unknown;
  minStock: unknown;
  status: string;
  isDemo: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  const stock = toNum(p.stock as never, 3);
  const minStock = toNum(p.minStock as never, 3);
  const unitCost = toNum(p.unitCost as never, 4);
  const inventoryValue = toNum(D(p.stock as never).times(D(p.unitCost as never)), 2);

  return {
    id: p.id,
    code: p.code,
    barcode: p.barcode,
    name: p.name,
    description: p.description,
    category: p.category,
    unit: p.unit,
    unitCost,
    retailPrice: toNum(p.retailPrice as never, 2),
    wholesalePrice: toNum(p.wholesalePrice as never, 2),
    stock,
    minStock,
    inventoryValue,
    isLowStock: p.status === 'ACTIVE' && stock <= minStock,
    status: p.status,
    isDemo: p.isDemo,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const lowStockOnly = req.query.lowStockOnly === 'true';

    const where: Record<string, unknown> = {};
    if (q) {
      where.OR = [
        { code: { contains: q } },
        { barcode: { contains: q } },
        { name: { contains: q } },
        { description: { contains: q } },
      ];
    }
    if (category && category !== 'ALL') {
      where.category = category;
    }
    if (status && status !== 'ALL') {
      where.status = status;
    }

    const allProducts = await prisma.product.findMany({
      where,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    const serialized = allProducts.map(serializeProduct);
    const filtered = lowStockOnly
      ? serialized.filter((p) => p.isLowStock)
      : serialized;

    const totalInventoryValue = round2(
      serialized
        .filter((p) => p.status === 'ACTIVE')
        .reduce((acc, p) => acc.plus(D(p.inventoryValue)), D(0))
    );

    const lowStockCount = serialized.filter((p) => p.isLowStock).length;

    res.json({
      products: filtered,
      summary: {
        totalProducts: serialized.length,
        activeProducts: serialized.filter((p) => p.status === 'ACTIVE').length,
        lowStockCount,
        totalInventoryValue: toNum(totalInventoryValue),
      },
    });
  })
);

router.get(
  '/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const productId = String(req.params.id);
    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: {
        movements: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: { user: { select: { id: true, name: true } } },
        },
      },
    });

    if (!product) {
      throw new AppError('Producto no encontrado.', 404, 'PRODUCT_NOT_FOUND');
    }

    res.json({
      product: serializeProduct(product),
      movements: product.movements.map((m) => ({
        id: m.id,
        type: m.type,
        direction: m.direction,
        quantity: toNum(m.quantity, 3),
        previousStock: toNum(m.previousStock, 3),
        newStock: toNum(m.newStock, 3),
        unitCost: toNum(m.unitCost, 4),
        totalCost: toNum(m.totalCost, 2),
        reference: m.reference,
        notes: m.notes,
        userName: m.user.name,
        createdAt: m.createdAt,
      })),
    });
  })
);

const createProductSchema = z.object({
  code: z.string().min(2, 'Código requerido.').max(30),
  barcode: z.string().trim().max(80).nullable().optional(),
  name: z.string().min(2, 'Nombre requerido.').max(120),
  description: z.string().max(500).optional().default(''),
  category: z.string().min(2, 'Categoría requerida.'),
  unit: z.string().min(1, 'Unidad de medida requerida.'),
  unitCost: z.number().min(0, 'El costo no puede ser negativo.'),
  retailPrice: z.number().min(0, 'El precio detalle no puede ser negativo.'),
  wholesalePrice: z.number().min(0, 'El precio mayorista no puede ser negativo.'),
  initialStock: z.number().min(0).optional().default(0),
  minStock: z.number().min(0, 'El stock mínimo no puede ser negativo.'),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional().default('ACTIVE'),
});

router.post(
  '/',
  authenticate,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const data = createProductSchema.parse(req.body);
    const code = data.code.trim().toUpperCase();
    const barcode = data.barcode?.trim().toUpperCase() || null;

    const existing = await prisma.product.findUnique({ where: { code } });
    if (existing) {
      throw new AppError(`Ya existe un producto con el código ${code}.`, 409, 'DUPLICATE_CODE');
    }
    if (barcode) {
      const existingBarcode = await prisma.product.findUnique({ where: { barcode } });
      if (existingBarcode) {
        throw new AppError('Ese código de barras ya pertenece a otro producto.', 409, 'DUPLICATE_BARCODE');
      }
    }

    const initialStock = round3(D(data.initialStock));
    const unitCost = round4(D(data.unitCost));

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          code,
          barcode,
          name: data.name.trim(),
          description: data.description.trim(),
          category: data.category.trim(),
          unit: data.unit.trim(),
          unitCost,
          retailPrice: round2(D(data.retailPrice)),
          wholesalePrice: round2(D(data.wholesalePrice)),
          stock: initialStock,
          minStock: round3(D(data.minStock)),
          status: data.status,
          isDemo: false,
        },
      });

      if (initialStock.gt(0)) {
        await tx.inventoryMovement.create({
          data: {
            productId: created.id,
            type: 'ENTRY',
            direction: 'IN',
            quantity: initialStock,
            previousStock: D(0),
            newStock: initialStock,
            unitCost,
            totalCost: round2(initialStock.times(unitCost)),
            reference: `INI-${created.code}`,
            notes: 'Existencia inicial al crear producto',
            userId: req.user!.id,
            isDemo: false,
          },
        });
      }

      return created;
    });

    res.status(201).json({ product: serializeProduct(product) });
  })
);

const updateProductSchema = z.object({
  code: z.string().min(2).max(30).optional(),
  barcode: z.string().trim().max(80).nullable().optional(),
  name: z.string().min(2).max(120).optional(),
  description: z.string().max(500).optional(),
  category: z.string().min(2).optional(),
  unit: z.string().min(1).optional(),
  unitCost: z.number().min(0).optional(),
  retailPrice: z.number().min(0).optional(),
  wholesalePrice: z.number().min(0).optional(),
  minStock: z.number().min(0).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
});

router.put(
  '/:id',
  authenticate,
  requireRole('ADMIN', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const productId = String(req.params.id);
    const data = updateProductSchema.parse(req.body);
    const existing = await prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      throw new AppError('Producto no encontrado.', 404, 'PRODUCT_NOT_FOUND');
    }

    if (data.code) {
      const normalizedCode = data.code.trim().toUpperCase();
      if (normalizedCode !== existing.code) {
        const dup = await prisma.product.findUnique({ where: { code: normalizedCode } });
        if (dup) {
          throw new AppError(
            `El código ${normalizedCode} ya pertenece a otro producto.`,
            409,
            'DUPLICATE_CODE'
          );
        }
      }
    }

    const barcode = data.barcode?.trim().toUpperCase() || null;
    if (barcode && barcode !== existing.barcode) {
      const duplicateBarcode = await prisma.product.findUnique({
        where: { barcode },
      });
      if (duplicateBarcode) {
        throw new AppError('Ese código de barras ya pertenece a otro producto.', 409, 'DUPLICATE_BARCODE');
      }
    }

    const updated = await prisma.product.update({
      where: { id: productId },
      data: {
        ...(data.code !== undefined && { code: data.code.trim().toUpperCase() }),
        ...(data.barcode !== undefined && { barcode }),
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.description !== undefined && { description: data.description.trim() }),
        ...(data.category !== undefined && { category: data.category.trim() }),
        ...(data.unit !== undefined && { unit: data.unit.trim() }),
        ...(data.unitCost !== undefined && { unitCost: round4(D(data.unitCost)) }),
        ...(data.retailPrice !== undefined && { retailPrice: round2(D(data.retailPrice)) }),
        ...(data.wholesalePrice !== undefined && {
          wholesalePrice: round2(D(data.wholesalePrice)),
        }),
        ...(data.minStock !== undefined && { minStock: round3(D(data.minStock)) }),
        ...(data.status !== undefined && { status: data.status }),
      },
    });

    res.json({ product: serializeProduct(updated) });
  })
);

export default router;
