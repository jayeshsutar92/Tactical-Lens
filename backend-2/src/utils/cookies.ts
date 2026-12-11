import crypto from 'crypto';
import type { CookieOptions, Response } from 'express';
import { config } from '../config/env.js';

export const ACCESS_COOKIE_NAME = 'tacticallens_access_token';
export const REFRESH_COOKIE_NAME = 'tacticallens_refresh_token';
export const CSRF_COOKIE_NAME = 'csrf_token';

const isProduction = config.env === 'production';

export const accessCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' : 'strict',
  maxAge: 15 * 60 * 1000, // 15 minutes
  path: '/',
};

export const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' : 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  path: '/',
};

export const csrfCookieOptions: CookieOptions = {
  httpOnly: false, // Must be readable by frontend JavaScript for X-CSRF-Token double-submit
  secure: isProduction,
  sameSite: isProduction ? 'none' : 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  path: '/',
};

/**
 * Generates a cryptographically secure 32-byte hexadecimal CSRF token.
 */
export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Sets secure HttpOnly authentication cookies on the outgoing response.
 */
export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  res.cookie(ACCESS_COOKIE_NAME, accessToken, accessCookieOptions);
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, refreshCookieOptions);
}

/**
 * Issues or rotates the JS-readable Double-Submit CSRF token cookie.
 */
export function setCsrfCookie(res: Response, token = generateCsrfToken()): string {
  res.cookie(CSRF_COOKIE_NAME, token, csrfCookieOptions);
  return token;
}

/**
 * Clears authentication cookies upon session termination or logout.
 */
export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE_NAME, { ...accessCookieOptions, maxAge: 0 });
  res.clearCookie(REFRESH_COOKIE_NAME, { ...refreshCookieOptions, maxAge: 0 });
}

/**
 * Clears the CSRF token cookie upon logout.
 */
export function clearCsrfCookie(res: Response): void {
  res.clearCookie(CSRF_COOKIE_NAME, { ...csrfCookieOptions, maxAge: 0 });
}
