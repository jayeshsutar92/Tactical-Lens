import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'http';
import { createApp } from '../src/app.js';
import { authRateLimiter, globalApiLimiter } from '../src/middleware/rateLimiters.js';
import { CSRF_COOKIE_NAME } from '../src/utils/cookies.js';
import { generateAccessToken } from '../src/utils/auth.js';

function extractCookieValue(setCookieHeader: string | null, name: string): string | null {
  if (!setCookieHeader) return null;
  const regex = new RegExp(`${name}=([^;]+)`);
  const match = setCookieHeader.match(regex);
  return match ? match[1] : null;
}

describe('Blended Double-Submit Cookie & Origin/Sec-Fetch-Site CSRF Protection', () => {
  let server: Server;
  let baseUrl: string;
  let authAccessToken: string;

  beforeAll(async () => {
    authAccessToken = generateAccessToken({
      userId: '33333333-3333-4333-8333-333333333333',
      email: 'csrf-test@tacticallens.io',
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

    authRateLimiter.resetKey('127.0.0.1');
    globalApiLimiter.resetKey('127.0.0.1');
  });

  afterAll(async () => {
    authRateLimiter.resetKey('127.0.0.1');
    globalApiLimiter.resetKey('127.0.0.1');
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('issues a non-HttpOnly 64-char hex csrf_token cookie on GET /api/v1/auth/csrf-token', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    expect(res.status).toBe(200);

    const data = (await res.json()) as { csrfToken: string };
    expect(data.csrfToken).toMatch(/^[a-f0-9]{64}$/);

    const setCookies = res.headers.get('set-cookie') || '';
    const cookieVal = extractCookieValue(setCookies, CSRF_COOKIE_NAME);
    expect(cookieVal).toBe(data.csrfToken);
    expect(setCookies).not.toMatch(/csrf_token=[^;]+;[^]*HttpOnly/i);
  });

  it('allows safe GET requests without CSRF headers', async () => {
    const res = await fetch(`${baseUrl}/api/v1/knowledge?skip=0&limit=5`);
    expect(res.status).toBe(200);
  });

  it('blocks state-changing POST, PATCH, and DELETE requests missing X-CSRF-Token with 403 Forbidden', async () => {
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

    const postRes = await fetch(`${baseUrl}/api/v1/scenarios`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authAccessToken}`,
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
      },
      body: JSON.stringify({ title: 'Missing Header Test' }),
    });
    expect(postRes.status).toBe(403);
    const postBody = await postRes.json();
    expect(postBody.error.code).toBe('FORBIDDEN');

    const patchRes = await fetch(`${baseUrl}/api/v1/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authAccessToken}`,
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
      },
      body: JSON.stringify({ favorite_club: 'Arsenal' }),
    });
    expect(patchRes.status).toBe(403);

    const deleteRes = await fetch(
      `${baseUrl}/api/v1/scenarios/11111111-1111-1111-1111-111111111111`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${authAccessToken}`,
          Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        },
      }
    );
    expect(deleteRes.status).toBe(403);
  });

  it('blocks state-changing requests with mismatched csrf_token cookie and X-CSRF-Token header', async () => {
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
    const wrongToken = 'b'.repeat(64);

    const res = await fetch(`${baseUrl}/api/v1/scenarios`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authAccessToken}`,
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        'X-CSRF-Token': wrongToken,
      },
      body: JSON.stringify({ title: 'Mismatched Token' }),
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('blocks requests with Sec-Fetch-Site: cross-site when Origin is unlisted or absent with 403 Forbidden', async () => {
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

    // 1. Cross-site + unlisted Origin
    const unlistedRes = await fetch(`${baseUrl}/api/v1/scenarios`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authAccessToken}`,
        Origin: 'https://evil-attacker.example',
        'Sec-Fetch-Site': 'cross-site',
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ title: 'Cross-site Attack' }),
    });
    expect(unlistedRes.status).toBe(403);

    // 2. Cross-site + missing Origin header
    const noOriginRes = await fetch(`${baseUrl}/api/v1/scenarios`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authAccessToken}`,
        'Sec-Fetch-Site': 'cross-site',
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ title: 'Missing Origin Cross-Site' }),
    });
    expect(noOriginRes.status).toBe(403);
    const noOriginBody = await noOriginRes.json();
    expect(noOriginBody.error.code).toBe('FORBIDDEN');
  });

  it('allows state-changing requests with whitelisted Origin and matching Double-Submit CSRF token', async () => {
    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };

    // Using an invalid body triggers 422 Zod validation AFTER passing CSRF + CORS + auth
    const res = await fetch(`${baseUrl}/api/v1/scenarios`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authAccessToken}`,
        Origin: 'http://localhost:5173',
        'Sec-Fetch-Site': 'same-site',
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(422);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
  });

  it('includes X-CSRF-Token in CORS Access-Control-Allow-Headers preflight', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, X-CSRF-Token',
      },
    });

    expect(res.status).toBe(204);
    const allowHeaders = res.headers.get('access-control-allow-headers') || '';
    expect(allowHeaders).toContain('X-CSRF-Token');
  });
});
