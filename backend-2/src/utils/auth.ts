import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const BCRYPT_ROUNDS = 12;

// Pre-computed bcrypt hash used to normalize execution time when evaluating non-existent user accounts
const DUMMY_HASH = '$2b$12$L7RkxVbS4a4oZ7/v8jR1cuxXw8QO2A4fJj4gO9w0K4C.d3lP1K2';

export interface AuthTokenPayload {
  userId: string;
  email: string;
  role: string;
}

export interface RefreshTokenPayload {
  userId: string;
}

/**
 * Hashes a plain-text password using adaptive, salted bcrypt with cost factor 12.
 */
export async function hashPassword(plainText: string): Promise<string> {
  return bcrypt.hash(plainText, BCRYPT_ROUNDS);
}

/**
 * Verifies a candidate password against an existing bcrypt hash in constant time.
 */
export async function verifyPassword(candidate: string, hash: string): Promise<boolean> {
  return bcrypt.compare(candidate, hash);
}

/**
 * Executes a constant-time dummy verification pass to prevent timing-based user enumeration.
 */
export async function dummyVerify(candidate: string): Promise<void> {
  await bcrypt.compare(candidate, DUMMY_HASH);
}

/**
 * Issues a short-lived JSON Web Token for API authorization.
 */
export function generateAccessToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as any,
  });
}

/**
 * Issues a rotating refresh token for session maintenance.
 */
export function generateRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign(payload, config.jwtRefreshSecret, {
    expiresIn: config.jwtRefreshExpiresIn as any,
  });
}

/**
 * Validates and decodes an access token.
 */
export function verifyAccessToken(token: string): AuthTokenPayload | null {
  try {
    return jwt.verify(token, config.jwtSecret) as AuthTokenPayload;
  } catch {
    return null;
  }
}

/**
 * Validates and decodes a refresh token.
 */
export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    return jwt.verify(token, config.jwtRefreshSecret) as RefreshTokenPayload;
  } catch {
    return null;
  }
}

/**
 * Generates a cryptographically secure 32-byte pseudo-random hexadecimal token.
 */
export function generateRandomToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Computes the SHA-256 hash of a raw token for secure database storage.
 */
export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
