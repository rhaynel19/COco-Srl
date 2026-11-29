import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { authenticate, requireRole, signToken, UserRole } from '../../middleware/auth';
import { AppError, asyncHandler } from '../../utils/errors';
import { D, round2, toNum } from '../../utils/decimal';

const router = Router();

const loginSchema = z.object({
  email: z.string().email('Correo inválido.'),
  password: z.string().min(4, 'La contraseña es requerida.'),
});

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    if (!user || !user.active) {
      throw new AppError(
        'Credenciales incorrectas o usuario inactivo.',
        401,
        'INVALID_CREDENTIALS'
      );
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError(
        'Credenciales incorrectas o usuario inactivo.',
        401,
        'INVALID_CREDENTIALS'
      );
    }

    const authUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role as UserRole,
    };

    const token = signToken(authUser);
    const config = await prisma.systemConfig.findUnique({ where: { id: 1 } });

    res.json({
      token,
      user: authUser,
      config: config
        ? {
            companyName: config.companyName,
            taxRate: toNum(config.taxRate),
            currencySymbol: config.currencySymbol,
            invoicePrefix: config.invoicePrefix,
          }
        : {
            companyName: 'CoCo S.R.L.',
            taxRate: 18,
            currencySymbol: 'RD$',
            invoicePrefix: 'FAC',
          },
    });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const config = await prisma.systemConfig.findUnique({ where: { id: 1 } });
    res.json({
      user: req.user,
      config: config
        ? {
            companyName: config.companyName,
            taxRate: toNum(config.taxRate),
            currencySymbol: config.currencySymbol,
            invoicePrefix: config.invoicePrefix,
          }
        : {
            companyName: 'CoCo S.R.L.',
            taxRate: 18,
            currencySymbol: 'RD$',
            invoicePrefix: 'FAC',
          },
    });
  })
);

router.get(
  '/users',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
      },
    });
    res.json({ users });
  })
);

const createUserSchema = z.object({
  name: z.string().min(2, 'Nombre requerido.'),
  email: z.string().email('Correo inválido.'),
  password: z.string().min(6, 'Mínimo 6 caracteres.'),
  role: z.enum(['ADMIN', 'OPERATOR', 'VIEWER']),
});

router.post(
  '/users',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const data = createUserSchema.parse(req.body);
    const email = data.email.toLowerCase().trim();
    const exists = await prisma.user.findUnique({ where: { email } });
    if (exists) {
      throw new AppError('Ya existe un usuario con ese correo.', 409, 'DUPLICATE_EMAIL');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        name: data.name.trim(),
        email,
        passwordHash,
        role: data.role,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
      },
    });
    res.status(201).json({ user });
  })
);

const updateUserSchema = z.object({
  name: z.string().min(2).optional(),
  role: z.enum(['ADMIN', 'OPERATOR', 'VIEWER']).optional(),
  active: z.boolean().optional(),
  password: z.string().min(6).optional(),
});

router.patch(
  '/users/:id',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const userId = String(req.params.id);
    const data = updateUserSchema.parse(req.body);
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      throw new AppError('Usuario no encontrado.', 404, 'NOT_FOUND');
    }

    if (target.id === req.user!.id && data.active === false) {
      throw new AppError('No puede desactivar su propio usuario.', 400, 'SELF_DEACTIVATE');
    }

    const updateData: Record<string, unknown> = {};
    if (data.name !== undefined) updateData.name = data.name.trim();
    if (data.role !== undefined) updateData.role = data.role;
    if (data.active !== undefined) updateData.active = data.active;
    if (data.password) {
      updateData.passwordHash = await bcrypt.hash(data.password, 10);
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
      },
    });
    res.json({ user });
  })
);

router.get(
  '/config',
  authenticate,
  asyncHandler(async (_req, res) => {
    const config = await prisma.systemConfig.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        companyName: 'CoCo S.R.L.',
        taxRate: D(18),
        currencySymbol: 'RD$',
        invoicePrefix: 'FAC',
      },
    });
    res.json({
      config: {
        companyName: config.companyName,
        taxRate: toNum(config.taxRate),
        currencySymbol: config.currencySymbol,
        invoicePrefix: config.invoicePrefix,
      },
    });
  })
);

const updateConfigSchema = z.object({
  companyName: z.string().min(2).optional(),
  taxRate: z.number().min(0).max(100).optional(),
  currencySymbol: z.string().min(1).max(6).optional(),
  invoicePrefix: z.string().min(1).max(8).optional(),
});

router.patch(
  '/config',
  authenticate,
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const data = updateConfigSchema.parse(req.body);
    const config = await prisma.systemConfig.upsert({
      where: { id: 1 },
      update: {
        ...(data.companyName !== undefined && { companyName: data.companyName.trim() }),
        ...(data.taxRate !== undefined && { taxRate: round2(D(data.taxRate)) }),
        ...(data.currencySymbol !== undefined && {
          currencySymbol: data.currencySymbol.trim(),
        }),
        ...(data.invoicePrefix !== undefined && {
          invoicePrefix: data.invoicePrefix.trim().toUpperCase(),
        }),
      },
      create: {
        id: 1,
        companyName: data.companyName || 'CoCo S.R.L.',
        taxRate: round2(D(data.taxRate ?? 18)),
        currencySymbol: data.currencySymbol || 'RD$',
        invoicePrefix: data.invoicePrefix || 'FAC',
      },
    });
    res.json({
      config: {
        companyName: config.companyName,
        taxRate: toNum(config.taxRate),
        currencySymbol: config.currencySymbol,
        invoicePrefix: config.invoicePrefix,
      },
    });
  })
);

export default router;
