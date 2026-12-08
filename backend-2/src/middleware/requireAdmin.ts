import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db, users } from '../db/index.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

/**
 * Middleware requiring the authenticated user to hold active administrator privileges.
 * Validates both the verified JWT role claim and live PostgreSQL user status/role,
 * never trusting client-supplied role headers or request body properties.
 */
export async function requireAdmin(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required. Missing user session.');
    }

    if (req.user.role !== 'admin') {
      throw new ForbiddenError('Administrator privileges are required to access this resource.');
    }

    const rows = await db
      .select({ role: users.role, is_active: users.is_active })
      .from(users)
      .where(eq(users.id, req.user.userId))
      .limit(1);

    const dbUser = rows[0];
    if (!dbUser || !dbUser.is_active || dbUser.role !== 'admin') {
      throw new ForbiddenError('Administrator privileges are required to access this resource.');
    }

    next();
  } catch (err) {
    next(err);
  }
}
