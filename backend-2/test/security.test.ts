import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'http';
import { createApp } from '../src/app.js';
import { globalApiLimiter, aiComputeLimiter } from '../src/middleware/rateLimiters.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { validateProductionConfig } from '../src/config/env.js';
import { generateAccessToken } from '../src/utils/auth.js';
import express from 'express';

describe('Security Controls: Helmet HTTP Security Headers', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('sets standard security headers including Cross-Origin-Resource-Policy and nosniff', async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });
});

describe('Security Controls: Strict CORS Whitelist', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('allows requests with no Origin header (e.g. curl, server-to-server, mobile)', async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe('running');
  });

  it('allows whitelisted origins (e.g. http://localhost:5173) and returns Access-Control-Allow-Origin', async () => {
    const res = await fetch(`${baseUrl}/`, {
      headers: {
        Origin: 'http://localhost:5173',
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('blocks untrusted cross-origin requests with 403 Forbidden and CORS_ERROR code', async () => {
    const res = await fetch(`${baseUrl}/`, {
      headers: {
        Origin: 'https://malicious-attacker.com',
      },
    });

    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.error.code).toBe('CORS_ERROR');
    expect(data.error.message).toContain('not allowed by CORS policy');
  });

  it('includes PATCH in Access-Control-Allow-Methods during preflight OPTIONS', async () => {
    const res = await fetch(`${baseUrl}/api/v1/scenarios/123`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'PATCH',
      },
    });

    expect(res.status).toBe(204);
    const allowMethods = res.headers.get('access-control-allow-methods') || '';
    expect(allowMethods).toContain('PATCH');
  });
});

describe('Security Controls: Knowledge Query Validation', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('rejects negative skip parameter with HTTP 422', async () => {
    const res = await fetch(`${baseUrl}/api/v1/knowledge?skip=-5`);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.detail).toContain('Number must be greater than or equal to 0');
  });

  it('rejects excessive limit parameter with HTTP 422', async () => {
    const res = await fetch(`${baseUrl}/api/v1/knowledge?limit=500`);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.detail).toContain('Number must be less than or equal to 100');
  });

  it('accepts valid query parameters and returns 200 array', async () => {
    const res = await fetch(`${baseUrl}/api/v1/knowledge?skip=0&limit=10`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
  });
});

describe('Security Controls: Admin Guard on Knowledge Seeding', () => {
  let server: Server;
  let baseUrl: string;
  let csrfToken = '';

  beforeAll(async () => {
    process.env.ADMIN_SEED_SECRET = 'test-secret-123';
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const csrfData = await csrfRes.json();
    csrfToken = csrfData.csrfToken;
  });

  afterAll(async () => {
    delete process.env.ADMIN_SEED_SECRET;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('rejects POST /api/v1/knowledge/seed when X-Admin-Secret header is missing with HTTP 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/knowledge/seed`, {
      method: 'POST',
      headers: {
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
    expect(body.error.message).toContain('valid admin seed secret header required');
  });

  it('rejects POST /api/v1/knowledge/seed when X-Admin-Secret header is mismatched with HTTP 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/knowledge/seed`, {
      method: 'POST',
      headers: {
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
        'X-Admin-Secret': 'wrong-secret',
      },
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
    expect(body.error.message).toContain('valid admin seed secret header required');
  });
});

describe('Security Controls: Strict Zod Schemas & Non-Empty Updates', () => {
  let server: Server;
  let baseUrl: string;
  let testToken: string;
  let csrfToken = '';

  beforeAll(async () => {
    testToken = generateAccessToken({
      userId: '22222222-2222-2222-2222-222222222222',
      email: 'security-test@tacticallens.io',
      role: 'user',
    });

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const csrfData = await csrfRes.json();
    csrfToken = csrfData.csrfToken;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('rejects request with unexpected fields on POST /api/v1/scenarios', async () => {
    const res = await fetch(`${baseUrl}/api/v1/scenarios`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${testToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        title: 'Valid Scenario Title',
        match_phase: 'high_press',
        tactical_situation: '4v3 Build-up',
        unexpected_injected_field: 'malicious_content',
      }),
    });

    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.detail).toContain('Unrecognized key(s) in object');
  });

  it('rejects empty payload on PATCH /api/v1/scenarios/:id with 422', async () => {
    const res = await fetch(`${baseUrl}/api/v1/scenarios/11111111-1111-1111-1111-111111111111`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${testToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.detail).toContain('At least one field must be provided for update.');
  });

  it('rejects unexpected fields on POST /api/v1/analysis with 422', async () => {
    const res = await fetch(`${baseUrl}/api/v1/analysis`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${testToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        scenario_id: '11111111-1111-1111-1111-111111111111',
        rogue_property: 'not_allowed',
      }),
    });

    expect(res.status).toBe(422);
    const data = await res.json();
    expect(data.error.code).toBe('VALIDATION_ERROR');
    expect(data.detail).toContain('Unrecognized key(s) in object');
  });
});

describe('Security Controls: Production Database Error Sanitization', () => {
  it('omits raw pgErr.detail when NODE_ENV is production and returns safe messages', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    const testApp = express();
    testApp.get('/test-unique-err', (_req, _res, next) => {
      next({ code: '23505', detail: 'Key (title)=(High Press) already exists.' });
    });
    testApp.use(errorHandler);

    const testServer: Server = await new Promise((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = testServer.address();
    const port = addr && typeof addr === 'object' ? addr.port : 0;

    try {
      const res = await fetch(`http://127.0.0.1:${port}/test-unique-err`);
      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error.code).toBe('CONFLICT_ERROR');
      expect(data.error.details).toBeUndefined();
      expect(data.detail).toBe('A resource with conflicting unique attributes already exists.');
      expect(data.detail).not.toContain('Key (title)=(High Press)');
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      await new Promise<void>((resolve) => testServer.close(() => resolve()));
    }
  });
});

describe('Security Controls: Body Parser Limits (500kb)', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it('rejects oversized JSON payloads exceeding 500kb with HTTP 413', async () => {
    const oversizedBody = JSON.stringify({
      data: 'a'.repeat(600 * 1024),
    });

    const res = await fetch(`${baseUrl}/api/v1/scenarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: oversizedBody,
    });

    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(data.error.message).toContain('500kb');
  });
});

describe('Security Controls: Production Environment Secret Validation', () => {
  it('throws a fatal error when critical secrets are missing in production', () => {
    const origEnv = { ...process.env };
    try {
      delete process.env.DATABASE_URL;
      delete process.env.GROQ_API_KEY;
      delete process.env.GROQ_API_KEY_0;
      delete process.env.GROQ_API_KEY_1;
      delete process.env.ADMIN_SEED_SECRET;
      delete process.env.JWT_SECRET;
      delete process.env.JWT_REFRESH_SECRET;

      expect(() => validateProductionConfig('production')).toThrow(
        /Missing required production environment variables: DATABASE_URL, GROQ_API_KEY_0, GROQ_API_KEY_1, ADMIN_SEED_SECRET, JWT_SECRET, JWT_REFRESH_SECRET/
      );
    } finally {
      process.env = origEnv;
    }
  });

  it('passes validation when all production secrets are configured', () => {
    const origEnv = { ...process.env };
    try {
      process.env.DATABASE_URL = 'postgresql://user:pass@host:5432/db';
      process.env.GROQ_API_KEY_0 = 'gsk_valid_key_0';
      process.env.GROQ_API_KEY_1 = 'gsk_valid_key_1';
      process.env.ADMIN_SEED_SECRET = 'seed_secret_123';
      process.env.JWT_SECRET = 'prod_jwt_secret_key_12345';
      process.env.JWT_REFRESH_SECRET = 'prod_jwt_refresh_secret_key_67890';
      process.env.BREVO_API_KEY = 'xkeysib-valid-brevo-key';
      process.env.BREVO_SENDER_EMAIL = 'noreply@tacticallens.io';

      expect(() => validateProductionConfig('production')).not.toThrow();
    } finally {
      process.env = origEnv;
    }
  });
});

describe('Security Controls: Rate Limiters Middleware', () => {
  afterAll(() => {
    if (typeof (globalApiLimiter as any).resetKey === 'function') {
      (globalApiLimiter as any).resetKey('127.0.0.1');
    }
    if (typeof (aiComputeLimiter as any).resetKey === 'function') {
      (aiComputeLimiter as any).resetKey('127.0.0.1');
    }
  });

  it('globalApiLimiter produces structured JSON 429 payload when triggered', async () => {
    const testApp = express();
    testApp.use(globalApiLimiter);
    testApp.get('/test', (_req, res) => {
      res.json({ ok: true });
    });

    const testServer: Server = await new Promise((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = testServer.address();
    const port = addr && typeof addr === 'object' ? addr.port : 0;
    const testUrl = `http://127.0.0.1:${port}/test`;

    try {
      let lastStatus = 200;
      let lastBody: any = null;

      for (let i = 0; i < 105; i++) {
        const res = await fetch(testUrl);
        lastStatus = res.status;
        if (res.status === 429) {
          lastBody = await res.json();
          break;
        }
      }

      expect(lastStatus).toBe(429);
      expect(lastBody.success).toBe(false);
      expect(lastBody.error.code).toBe('RATE_LIMIT_EXCEEDED');
      expect(lastBody.error.message).toContain('15 minutes');
    } finally {
      await new Promise<void>((resolve) => testServer.close(() => resolve()));
    }
  });

  it('aiComputeLimiter produces structured JSON 429 payload when triggered', async () => {
    const testApp = express();
    testApp.use(aiComputeLimiter);
    testApp.post('/ai-test', (_req, res) => {
      res.json({ ok: true });
    });

    const testServer: Server = await new Promise((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = testServer.address();
    const port = addr && typeof addr === 'object' ? addr.port : 0;
    const testUrl = `http://127.0.0.1:${port}/ai-test`;

    try {
      let lastStatus = 200;
      let lastBody: any = null;

      for (let i = 0; i < 15; i++) {
        const res = await fetch(testUrl, { method: 'POST' });
        lastStatus = res.status;
        if (res.status === 429) {
          lastBody = await res.json();
          break;
        }
      }

      expect(lastStatus).toBe(429);
      expect(lastBody.success).toBe(false);
      expect(lastBody.error.code).toBe('AI_RATE_LIMIT_EXCEEDED');
      expect(lastBody.error.message).toContain('AI analysis or vector computation');
    } finally {
      await new Promise<void>((resolve) => testServer.close(() => resolve()));
    }
  });
});
