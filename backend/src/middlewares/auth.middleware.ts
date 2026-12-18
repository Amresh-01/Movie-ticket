import { Request, Response, NextFunction } from 'express';
import { Role } from '@prisma/client';
import { verifyToken, TokenPayload } from '../utils/jwt';
import db from '../utils/db';

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

export const authenticate = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      success: false,
      error: {
        message: 'Authentication token required',
        code: 'UNAUTHORIZED',
      },
    });
    return;
  }

  const token = authHeader.split(' ')[1];

  let payload: TokenPayload;
  try { payload = verifyToken(token); } catch {
    res.status(401).json({
      success: false,
      error: {
        message: 'Invalid or expired authentication token',
        code: 'TOKEN_INVALID',
      },
    });
    return;
  }
  try {
    if (!payload || typeof payload.userId !== 'string') {
      res.status(401).json({ success: false, error: { code: 'TOKEN_INVALID', message: 'Invalid authentication token' } });
      return;
    }
    const user = await db.user.findUnique({ where: { id: payload.userId }, select: { id: true, email: true, role: true, authVersion: true } });
    if (!user || user.authVersion !== (payload.authVersion ?? 0)) {
      res.status(401).json({ success: false, error: { code: 'TOKEN_INVALID', message: 'Session expired. Sign in again.' } });
      return;
    }
    req.user = { ...payload, email: user.email, role: user.role, authVersion: user.authVersion };
    next();
  } catch (error) { next(error); }
};

export const requireRole = (role: Role) => {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        success: false,
        error: {
          message: 'Authentication required',
          code: 'UNAUTHORIZED',
        },
      });
      return;
    }

    if (req.user.role !== role) {
      res.status(403).json({
        success: false,
        error: {
          message: 'Forbidden: Insufficient privileges',
          code: 'FORBIDDEN',
        },
      });
      return;
    }

    next();
  };
};

export const requireAdmin = requireRole(Role.ADMIN);
