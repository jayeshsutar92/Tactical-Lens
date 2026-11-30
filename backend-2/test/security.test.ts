import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'http';
import { createApp } from '../src/app.js';
import { globalApiLimiter, aiComputeLimiter } from '../src/middleware/rateLimiters.js';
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
        'X-Admin-Secret': 'wrong-secret',
      },
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
    expect(body.error.message).toContain('valid admin seed secret header required');
  });
});

describe('Security Controls: Rate Limiters Middleware', () => {
  afterAll(() => {
    // Reset key counts so subsequent test runs remain clean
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
