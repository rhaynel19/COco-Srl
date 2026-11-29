import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../lib/prisma';
import { AppError } from '../utils/errors';

export type UserRole = 'ADMIN' | 'OPERATOR' | 'VIEWER';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    env.JWT_SECRET,
    { expiresIn: '12h' }
  );
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.headers.authorization;
    const tokenQuery =
      typeof req.query.token === 'string' ? req.query.token : undefined;
    const token = header?.startsWith('Bearer ')
      ? header.slice(7).trim()
      : tokenQuery;

    if (!token) {
      return next(new AppError('Autenticación requerida.', 401, 'UNAUTHORIZED'));
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as {
      sub: string;
      email: string;
      name: string;
      role: UserRole;
    };

    const dbUser = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, name: true, email: true, role: true, active: true },
    });

    if (!dbUser || !dbUser.active) {
      return next(
        new AppError('Usuario inactivo o no encontrado.', 401, 'UNAUTHORIZED')
      );
    }

    req.user = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role as UserRole,
    };
    next();
  } catch {
    next(new AppError('Sesión inválida o expirada.', 401, 'INVALID_TOKEN'));
  }
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new AppError('Autenticación requerida.', 401, 'UNAUTHORIZED'));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          'No tiene permisos suficientes para ejecutar esta acción.',
          403,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}
