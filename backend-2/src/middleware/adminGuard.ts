import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

/**
 * Middleware protecting administrative database seeding routes from unauthorized external invocation.
 * Checks the 'X-Admin-Secret' request header against process.env.ADMIN_SEED_SECRET.
 * Returns HTTP 403 Forbidden if the secret is not configured, the header is missing, or values do not match.
 */
export function requireSeedSecret(req: Request, res: Response, next: NextFunction): void {
  const configuredSecret = process.env.ADMIN_SEED_SECRET;
  const providedSecret = req.header('X-Admin-Secret');

  if (!configuredSecret || !providedSecret) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Access denied: valid admin seed secret header required.',
      },
      detail: 'Access denied: valid admin seed secret header required.',
    });
    return;
  }

  const bufConfigured = Buffer.from(configuredSecret);
  const bufProvided = Buffer.from(providedSecret);

  if (bufConfigured.length !== bufProvided.length || !crypto.timingSafeEqual(bufConfigured, bufProvided)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Access denied: valid admin seed secret header required.',
      },
      detail: 'Access denied: valid admin seed secret header required.',
    });
    return;
  }

  next();
}
