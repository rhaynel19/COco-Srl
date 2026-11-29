import { Router } from 'express';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { asyncHandler } from '../../utils/errors';
import { clearDemoData, seedDemoData } from './demo.service';

const router = Router();

router.get(
  '/status',
  authenticate,
  asyncHandler(async (_req, res) => {
    const [demoProducts, demoSales, demoTransactions] = await Promise.all([
      prisma.product.count({ where: { isDemo: true } }),
      prisma.sale.count({ where: { isDemo: true } }),
      prisma.financialTransaction.count({ where: { isDemo: true } }),
    ]);

    res.json({
      hasDemoData: demoProducts > 0 || demoSales > 0 || demoTransactions > 0,
      counts: {
        products: demoProducts,
        sales: demoSales,
        transactions: demoTransactions,
      },
    });
  })
);

router.post(
  '/reset',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const result = await seedDemoData();
    res.json({
      message: 'Datos de demostración reiniciados correctamente.',
      seeded: result,
    });
  })
);

router.delete(
  '/',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    await clearDemoData();
    res.json({
      message:
        'Datos de demostración eliminados. La configuración del sistema y operaciones reales se mantienen intactas.',
    });
  })
);

export default router;
