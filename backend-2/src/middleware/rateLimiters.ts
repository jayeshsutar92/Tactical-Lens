import type { Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';

/**
 * Global rate limiter protecting general API endpoints against volumetric flooding.
 * 100 requests per 15-minute window per IP.
 */
export const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 100, // 100 requests per window
  standardHeaders: true, // Return standard RateLimit headers (draft-6 / draft-7)
  legacyHeaders: false, // Disable X-RateLimit-* headers
  statusCode: 429,
  handler: (_req: Request, res: Response): void => {
    res.status(429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests from this IP. Please try again after 15 minutes.',
      },
      detail: 'Too many requests from this IP. Please try again after 15 minutes.',
    });
  },
});

/**
 * Dedicated rate limiter for computationally intensive AI and vector embedding endpoints:
 * - POST /api/v1/analysis (Groq LLM full report generation)
 * - POST /api/v1/analysis/:id/follow-up (Groq LLM follow-up conversational turn)
 * - POST /api/v1/knowledge/seed (in-process Transformer embedding and chunk persistence)
 *
 * 10 requests per 1-minute window per IP.
 */
export const aiComputeLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  limit: 10, // 10 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  handler: (_req: Request, res: Response): void => {
    res.status(429).json({
      success: false,
      error: {
        code: 'AI_RATE_LIMIT_EXCEEDED',
        message: 'Too many AI analysis or vector computation requests. Please wait 1 minute before retrying.',
      },
      detail: 'Too many AI analysis or vector computation requests. Please wait 1 minute before retrying.',
    });
  },
});

/**
 * Strict rate limiter protecting authentication endpoints against credential stuffing and brute-force attacks:
 * - POST /api/v1/auth/login
 * - POST /api/v1/auth/forgot-password
 *
 * 5 attempts per 15-minute window per IP.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5, // 5 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  handler: (_req: Request, res: Response): void => {
    res.status(429).json({
      success: false,
      error: {
        code: 'AUTH_RATE_LIMIT_EXCEEDED',
        message: 'Too many authentication attempts from this IP. Please try again after 15 minutes.',
      },
      detail: 'Too many authentication attempts from this IP. Please try again after 15 minutes.',
    });
  },
});

/**
 * Rate limiter protecting administrative user-management routes.
 * 60 requests per 15-minute window per IP.
 */
export const adminApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  handler: (_req: Request, res: Response): void => {
    res.status(429).json({
      success: false,
      error: {
        code: 'ADMIN_RATE_LIMIT_EXCEEDED',
        message: 'Too many administrative requests from this IP. Please try again later.',
      },
      detail: 'Too many administrative requests from this IP. Please try again later.',
    });
  },
});

