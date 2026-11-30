import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'http';
import { createApp } from '../src/app.js';
import { globalApiLimiter, aiComputeLimiter } from '../src/middleware/rateLimiters.js';
import express from 'express';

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

describe('Security Controls: Rate Limiters Middleware', () => {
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
