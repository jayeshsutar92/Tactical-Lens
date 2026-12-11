import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config/env.js';
import { CSRF_COOKIE_NAME } from '../utils/cookies.js';
import { ForbiddenError } from '../utils/errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function getAllowedOrigins(): string[] {
  const allowed = new Set(config.corsOrigins);
  if (config.frontendUrl) {
    try {
      allowed.add(new URL(config.frontendUrl).origin);
    } catch {
      // Ignore malformed frontendUrl fallback
    }
  }
  return Array.from(allowed);
}

function isOriginWhitelisted(candidateOrigin: string, allowedOrigins: string[]): boolean {
  if (allowedOrigins.includes('*')) {
    return true;
  }
  return allowedOrigins.includes(candidateOrigin);
}

function constantTimeTokenMatch(cookieToken: string, headerToken: string): boolean {
  const bufA = Buffer.from(cookieToken, 'utf8');
  const bufB = Buffer.from(headerToken, 'utf8');

  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }

  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Layered, stateless CSRF protection combining:
 * 1. Fetch Metadata (`Sec-Fetch-Site`) + `Origin` / `Referer` perimeter verification
 * 2. Constant-time Double-Submit Cookie verification (`csrf_token` cookie vs. `X-CSRF-Token` header)
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  const allowedOrigins = getAllowedOrigins();
  const secFetchSite = req.header('sec-fetch-site')?.trim().toLowerCase();
  const originHeader = req.header('origin')?.trim();
  const refererHeader = req.header('referer')?.trim();

  // 1a. Fetch Metadata Check: cross-site requests MUST present a strictly whitelisted Origin
  if (secFetchSite === 'cross-site') {
    if (!originHeader || !isOriginWhitelisted(originHeader, allowedOrigins)) {
      return next(
        new ForbiddenError('CSRF protection blocked unauthorized cross-site request origin.')
      );
    }
  }

  // 1b. Origin / Referer Perimeter Check
  if (originHeader) {
    if (!isOriginWhitelisted(originHeader, allowedOrigins)) {
      return next(new ForbiddenError(`Origin '${originHeader}' is not permitted.`));
    }
  } else if (refererHeader) {
    let refererOrigin: string | null = null;
    try {
      refererOrigin = new URL(refererHeader).origin;
    } catch {
      return next(new ForbiddenError('Invalid Referer header for state-changing request.'));
    }

    if (!refererOrigin || !isOriginWhitelisted(refererOrigin, allowedOrigins)) {
      return next(new ForbiddenError(`Referer origin '${refererOrigin}' is not permitted.`));
    }
  }

  // 2. Double-Submit Cookie Verification (csrf_token cookie vs X-CSRF-Token header)
  const cookieToken =
    typeof req.cookies?.[CSRF_COOKIE_NAME] === 'string'
      ? req.cookies[CSRF_COOKIE_NAME].trim()
      : '';
  const headerRaw = req.header('x-csrf-token');
  const headerToken = typeof headerRaw === 'string' ? headerRaw.trim() : '';

  if (!cookieToken || !headerToken || !constantTimeTokenMatch(cookieToken, headerToken)) {
    return next(
      new ForbiddenError('Invalid or missing CSRF token. Please refresh and retry your request.')
    );
  }

  next();
}
