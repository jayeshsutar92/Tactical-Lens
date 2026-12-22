import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load .env from backend-2 root
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseCorsOrigins(raw?: string): string[] {
  if (!raw) return ['http://localhost:5173', 'http://localhost:3000'];
  if (raw.startsWith('[') && raw.endsWith(']')) {
    try {
      return JSON.parse(raw);
    } catch {
      // fallback to comma separated
    }
  }
  return raw.split(',').map((o) => o.trim()).filter(Boolean);
}

function sanitizeDatabaseUrl(url?: string): string {
  if (!url) {
    return 'postgresql://postgres:postgres@localhost:5432/presslens';
  }
  // Convert python asyncpg format if user copies directly from backend/.env
  if (url.startsWith('postgresql+asyncpg://')) {
    return url.replace('postgresql+asyncpg://', 'postgresql://');
  }
  return url;
}

export const config = {
  env: process.env.NODE_ENV || process.env.APP_ENV || 'development',
  port: parseInt(process.env.PORT || '8000', 10),
  projectName: process.env.PROJECT_NAME || 'PressLens API (Node.js)',
  version: process.env.VERSION || '1.0.0',
  apiPrefix: process.env.API_V1_STR || '/api/v1',
  databaseUrl: sanitizeDatabaseUrl(process.env.DATABASE_URL),
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS),
  logLevel: process.env.LOG_LEVEL || 'info',
  groqApiKey: process.env.GROQ_API_KEY_0 || process.env.GROQ_API_KEY || '',
  groqAnalysisApiKey: process.env.GROQ_API_KEY_0 || process.env.GROQ_API_KEY || '',
  groqAgentApiKey: process.env.GROQ_API_KEY_1 || process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  groqAgentModel: process.env.GROQ_AGENT_MODEL || 'openai/gpt-oss-120b',
  groqTimeoutMs: parseInt(process.env.GROQ_TIMEOUT_MS || '30000', 10),
  groqMaxRetries: parseInt(process.env.GROQ_MAX_RETRIES || '3', 10),
  embeddingModel: process.env.EMBEDDING_MODEL || 'Xenova/bge-small-en-v1.5',
  embeddingDimension: parseInt(process.env.EMBEDDING_DIMENSION || '384', 10),
  adminSeedSecret: process.env.ADMIN_SEED_SECRET || '',
  adminName: process.env.ADMIN_NAME || 'Admin Parker',
  adminEmail: process.env.ADMIN_EMAIL || '',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-jwt-secret-tacticallens-access-token-key-32b',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-jwt-refresh-secret-tacticallens-token-key-32b',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  brevoApiKey: process.env.BREVO_API_KEY || '',
  brevoSenderEmail: process.env.BREVO_SENDER_EMAIL || '',
  brevoSenderName: process.env.BREVO_SENDER_NAME || 'TacticalLens',
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, ''),
} as const;

export type Config = typeof config;

/**
 * Validates that all required operational secrets are present in production.
 * Throws a descriptive configuration error and aborts boot if critical variables are missing.
 */
export function validateProductionConfig(targetEnv = process.env.NODE_ENV): void {
  if (targetEnv === 'production') {
    const missing: string[] = [];

    if (!process.env.DATABASE_URL || process.env.DATABASE_URL.trim() === '') {
      missing.push('DATABASE_URL');
    }
    if (!(process.env.GROQ_API_KEY_0 || process.env.GROQ_API_KEY || '').trim()) {
      missing.push('GROQ_API_KEY_0');
    }
    if (!(process.env.GROQ_API_KEY_1 || process.env.GROQ_API_KEY || '').trim()) {
      missing.push('GROQ_API_KEY_1');
    }
    if (!process.env.ADMIN_SEED_SECRET || process.env.ADMIN_SEED_SECRET.trim() === '') {
      missing.push('ADMIN_SEED_SECRET');
    }
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim() === '') {
      missing.push('JWT_SECRET');
    }
    if (!process.env.JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET.trim() === '') {
      missing.push('JWT_REFRESH_SECRET');
    }
    if (!process.env.BREVO_API_KEY || process.env.BREVO_API_KEY.trim() === '') {
      missing.push('BREVO_API_KEY');
    }
    if (!process.env.BREVO_SENDER_EMAIL || process.env.BREVO_SENDER_EMAIL.trim() === '') {
      missing.push('BREVO_SENDER_EMAIL');
    }

    if (missing.length > 0) {
      throw new Error(
        `[FATAL CONFIGURATION ERROR] Missing required production environment variables: ${missing.join(', ')}`
      );
    }
  }
}

// Execute startup validation on import
validateProductionConfig();
