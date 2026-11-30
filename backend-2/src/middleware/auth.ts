import type { Request, Response, NextFunction } from 'express';
import { ACCESS_COOKIE_NAME } from '../utils/cookies.js';
import { verifyAccessToken, type AuthTokenPayload } from '../utils/auth.js';
import { UnauthorizedError } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}

/**
 * Extracts bearer token from Authorization header or HttpOnly access cookie.
 */
export function extractAccessToken(req: Request): string | null {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }

  if (req.cookies && req.cookies[ACCESS_COOKIE_NAME]) {
    return req.cookies[ACCESS_COOKIE_NAME];
  }

  return null;
}

/**
 * Middleware requiring a valid authenticated user session.
 * Rejects unauthenticated requests with HTTP 401 Unauthorized.
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractAccessToken(req);
  if (!token) {
    throw new UnauthorizedError('Authentication required. Missing access token.');
  }

  const payload = verifyAccessToken(token);
  if (!payload) {
    throw new UnauthorizedError('Invalid or expired access token.');
  }

  req.user = payload;
  next();
}

/**
 * Optional authentication middleware that attaches user identity if a valid token is present,
 * but allows unauthenticated requests to proceed.
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = extractAccessToken(req);
  if (token) {
    const payload = verifyAccessToken(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}
