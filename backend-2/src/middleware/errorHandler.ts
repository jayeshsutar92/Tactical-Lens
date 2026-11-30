import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void {
  // 1. Handled Application Errors
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error(`Application error: ${err.message}`, err);
    } else {
      logger.warn(`Application notice: ${err.message} (${err.code})`);
    }

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
      detail: err.message,
    });
    return;
  }

  // 2. Zod Validation Errors
  if (err instanceof ZodError) {
    logger.warn('Request validation error', err.errors);
    const detailMsg = err.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ');

    res.status(422).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Input validation failed',
        details: err.errors,
      },
      detail: detailMsg || 'Input validation failed',
    });
    return;
  }

  // 3. PostgreSQL Specific Database Errors
  const pgErr = err as { code?: string; detail?: string; message?: string };
  if (pgErr && typeof pgErr.code === 'string') {
    const isProd = process.env.NODE_ENV === 'production';

    // 23505: Unique violation
    if (pgErr.code === '23505') {
      const safeDetail = isProd
        ? 'A resource with conflicting unique attributes already exists.'
        : (pgErr.detail || 'Unique constraint violation');

      res.status(409).json({
        success: false,
        error: {
          code: 'CONFLICT_ERROR',
          message: 'Resource already exists or constraint violated',
          details: isProd ? undefined : pgErr.detail,
        },
        detail: safeDetail,
      });
      return;
    }

    // 23503: Foreign key violation
    if (pgErr.code === '23503') {
      const safeDetail = isProd
        ? 'A referenced related resource does not exist.'
        : (pgErr.detail || 'Foreign key violation');

      res.status(400).json({
        success: false,
        error: {
          code: 'FOREIGN_KEY_VIOLATION',
          message: 'Referenced entity does not exist',
          details: isProd ? undefined : pgErr.detail,
        },
        detail: safeDetail,
      });
      return;
    }
  }

  // 4. CORS Origin Policy Errors
  if (err instanceof Error && err.message.includes('not allowed by CORS policy')) {
    logger.warn(`CORS access blocked: ${err.message}`);
    res.status(403).json({
      success: false,
      error: {
        code: 'CORS_ERROR',
        message: err.message,
      },
      detail: err.message,
    });
    return;
  }

  // 5. Payload Too Large Errors (from express.json / body-parser limits)
  const httpErr = err as { status?: number; statusCode?: number; type?: string; message?: string };
  if (httpErr && (httpErr.status === 413 || httpErr.statusCode === 413 || httpErr.type === 'entity.too.large')) {
    logger.warn('Request payload exceeded maximum size limit (413)');
    res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds the maximum allowed size limit of 500kb.',
      },
      detail: 'Request payload exceeds the maximum allowed size limit of 500kb.',
    });
    return;
  }

  // 6. Fallback for unhandled internal server errors
  logger.error('Unhandled server exception:', err);

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal server error occurred',
    },
    detail: 'An unexpected internal server error occurred',
  });
}
