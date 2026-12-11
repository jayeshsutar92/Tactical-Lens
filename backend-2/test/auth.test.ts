import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { Server } from 'http';
import { createApp } from '../src/app.js';
import { db, users, scenarios, passwordResetTokens } from '../src/db/index.js';
import { eq, or, like, desc } from 'drizzle-orm';
import { authRateLimiter, globalApiLimiter } from '../src/middleware/rateLimiters.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../src/utils/cookies.js';
import { EmailService } from '../src/services/emailService.js';
import { hashToken } from '../src/utils/auth.js';
import { config } from '../src/config/env.js';

describe('Authentication & Authorization Integration Suite', () => {
  let server: Server;
  let baseUrl: string;

  const testUserA = {
    email: `test_user_a_${Date.now()}@tacticallens.io`,
    password: 'Tactical@Passw0rd2026!',
    name: 'Tactical Analyst A',
  };

  const testUserB = {
    email: `test_user_b_${Date.now()}@tacticallens.io`,
    password: 'Tactical@Passw0rd2026!',
    name: 'Tactical Analyst B',
  };

  let userATokens: { accessToken: string; refreshToken: string; userId: string };
  let userBTokens: { accessToken: string; refreshToken: string; userId: string };
  let userAScenarioId: string;
  let csrfToken = '';

  const csrfFetch = (url: string, init: RequestInit = {}) => {
    const method = (init.method ?? 'GET').toUpperCase();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      return globalThis.fetch(url, init);
    }

    const headers = new Headers(init.headers);
    const existingCookie = headers.get('Cookie');
    const csrfCookie = `csrf_token=${csrfToken}`;
    headers.set('Cookie', existingCookie ? `${existingCookie}; ${csrfCookie}` : csrfCookie);
    if (!headers.has('X-CSRF-Token')) {
      headers.set('X-CSRF-Token', csrfToken);
    }
    return globalThis.fetch(url, { ...init, headers });
  };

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

    // Reset rate limiters for fresh test environment
    authRateLimiter.resetKey('127.0.0.1');
    globalApiLimiter.resetKey('127.0.0.1');

    const csrfRes = await globalThis.fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const csrfData = await csrfRes.json();
    csrfToken = csrfData.csrfToken;
  });

  afterAll(async () => {
    // Clean up created test scenarios and users
    try {
      if (userAScenarioId) {
        await db.delete(scenarios).where(eq(scenarios.id, userAScenarioId));
      }
      await db
        .delete(users)
        .where(
          or(
            eq(users.email, testUserA.email),
            eq(users.email, testUserB.email),
            like(users.email, 'test_%@tacticallens.io')
          )
        );
    } catch {
      // Ignore teardown errors
    }

    authRateLimiter.resetKey('127.0.0.1');
    globalApiLimiter.resetKey('127.0.0.1');

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  // =========================================================================
  // 1. REGISTRATION VALIDATION & CREATION
  // =========================================================================
  describe('User Registration (POST /api/v1/auth/register)', () => {
    it('rejects registration with weak passwords (< 10 chars, missing special symbol)', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'weakpass@example.com',
          password: 'simplepassword',
          name: 'Weak Pass',
        }),
      });

      expect(res.status).toBe(422);
      const data = await res.json();
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects registration with invalid email format', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'not-an-email',
          password: 'Tactical@Passw0rd2026!',
          name: 'Invalid Email',
        }),
      });

      expect(res.status).toBe(422);
      const data = await res.json();
      expect(data.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects registration with unexpected injected fields (.strict)', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'injected@example.com',
          password: 'Tactical@Passw0rd2026!',
          name: 'Injected Field',
          role: 'admin', // Injected forbidden field
        }),
      });

      expect(res.status).toBe(422);
      const data = await res.json();
      expect(data.error.code).toBe('VALIDATION_ERROR');
      expect(data.detail).toContain('Unrecognized key(s) in object');
    });

    it('successfully registers User A with 201, safe user object, tokens, and HttpOnly cookies', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testUserA),
      });

      expect(res.status).toBe(201);
      const data = await res.json();

      expect(data.user).toBeDefined();
      expect(data.user.id).toBeDefined();
      expect(data.user.email).toBe(testUserA.email.toLowerCase());
      expect(data.user.name).toBe(testUserA.name);
      expect(data.user.role).toBe('user');
      expect(data.user.is_active).toBe(true);

      // CRITICAL: password_hash must NEVER be returned
      expect(data.user.password_hash).toBeUndefined();

      expect(data.access_token).toBeDefined();
      expect(data.refresh_token).toBeDefined();

      // Check HttpOnly cookies
      const setCookies = res.headers.get('set-cookie') || '';
      expect(setCookies).toContain(ACCESS_COOKIE_NAME);
      expect(setCookies).toContain('HttpOnly');
      expect(setCookies).toContain('SameSite=Strict');

      userATokens = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        userId: data.user.id,
      };
    });

    it('rejects duplicate email registration with 409 Conflict', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testUserA),
      });

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.error.code).toBe('CONFLICT_ERROR');
      expect(data.error.message).toContain('already exists');
    });

    it('registers User B for cross-user permission tests', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testUserB),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      userBTokens = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        userId: data.user.id,
      };
    });
  });

  // =========================================================================
  // 2. LOGIN & USER ENUMERATION PROTECTION
  // =========================================================================
  describe('User Login (POST /api/v1/auth/login)', () => {
    it('rejects wrong password with HTTP 401 and generic error message', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testUserA.email,
          password: 'WrongPassword123!',
        }),
      });

      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error.message).toBe('Invalid email or password.');
    });

    it('rejects non-existent email with identical HTTP 401 generic message to prevent enumeration', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'nonexistent_analyst@nowhere.io',
          password: 'AnyPassword123!',
        }),
      });

      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error.message).toBe('Invalid email or password.');
    });

    it('successfully logs in with valid credentials and sets cookies', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testUserA.email,
          password: testUserA.password,
        }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.user.email).toBe(testUserA.email.toLowerCase());
      expect(data.user.password_hash).toBeUndefined();
      expect(data.access_token).toBeDefined();

      const setCookies = res.headers.get('set-cookie') || '';
      expect(setCookies).toContain(ACCESS_COOKIE_NAME);
    });
  });

  // =========================================================================
  // 3. AUTHENTICATED PROFILE & GUARDS (GET /api/v1/auth/me)
  // =========================================================================
  describe('Auth Middleware Guard (GET /api/v1/auth/me)', () => {
    it('rejects unauthenticated request with HTTP 401 Unauthorized', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/me`);
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error.code).toBe('UNAUTHORIZED');
      expect(data.error.message).toContain('Missing access token');
    });

    it('rejects forged/tampered JWT with HTTP 401', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: 'Bearer forged.token.signature' },
      });
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error.code).toBe('UNAUTHORIZED');
    });

    it('accepts valid Bearer token in Authorization header', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${userATokens.accessToken}` },
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.user.id).toBe(userATokens.userId);
      expect(data.user.email).toBe(testUserA.email.toLowerCase());
      expect(data.user.role).toBe('user');
    });

    it('accepts valid access token from HttpOnly cookie', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/me`, {
        headers: {
          Cookie: `${ACCESS_COOKIE_NAME}=${userATokens.accessToken}`,
        },
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.user.id).toBe(userATokens.userId);
    });
  });

  // =========================================================================
  // 4. REFRESH TOKEN ROTATION & REUSE PROTECTION
  // =========================================================================
  describe('Token Refresh (POST /api/v1/auth/refresh)', () => {
    it('refreshes token successfully and returns new rotated token pair', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${REFRESH_COOKIE_NAME}=${userATokens.refreshToken}`,
        },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.access_token).toBeDefined();
      expect(data.refresh_token).toBeDefined();
      expect(data.refresh_token).not.toBe(userATokens.refreshToken);

      // Store updated tokens
      userATokens.accessToken = data.access_token;
      const oldRefreshToken = userATokens.refreshToken;
      userATokens.refreshToken = data.refresh_token;

      // Attempting to reuse old refresh token should be rejected
      const reuseRes = await csrfFetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${REFRESH_COOKIE_NAME}=${oldRefreshToken}`,
        },
      });
      expect(reuseRes.status).toBe(401);
    });
  });

  // =========================================================================
  // 5. LOGOUT
  // =========================================================================
  describe('Logout (POST /api/v1/auth/logout)', () => {
    it('clears auth cookies and revokes session', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${REFRESH_COOKIE_NAME}=${userATokens.refreshToken}`,
        },
      });

      expect(res.status).toBe(200);
      const setCookies = res.headers.get('set-cookie') || '';
      expect(setCookies).toContain(`${ACCESS_COOKIE_NAME}=;`);
      expect(setCookies).toContain('csrf_token=;');
      expect(setCookies).toContain('Max-Age=0');

      // Subsequent refresh with revoked token should fail
      const refreshAfterLogout = await csrfFetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${REFRESH_COOKIE_NAME}=${userATokens.refreshToken}`,
        },
      });
      expect(refreshAfterLogout.status).toBe(401);

      // Re-login User A for remaining tests
      const loginRes = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testUserA.email,
          password: testUserA.password,
        }),
      });
      const loginData = await loginRes.json();
      userATokens.accessToken = loginData.access_token;
      userATokens.refreshToken = loginData.refresh_token;
    });
  });

  // =========================================================================
  // 6. PASSWORD RESET FLOW
  // =========================================================================
  describe('Password Reset Flow (forgot-password & reset-password)', () => {
    it('sends reset email via EmailService without exposing tokens, stores SHA-256 hash, enforces single-use', async () => {
      authRateLimiter.resetKey('127.0.0.1');
      const emailSpy = vi
        .spyOn(EmailService, 'sendPasswordResetEmail')
        .mockResolvedValue({ messageId: 'mock-brevo-id' });

      try {
        // Non-existent email
        const resNonExistent = await csrfFetch(`${baseUrl}/api/v1/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody_here@example.com' }),
        });
        expect(resNonExistent.status).toBe(200);
        const nonExistentData = await resNonExistent.json();
        expect(nonExistentData.message).toBe(
          'If an account with that email exists, a password reset link has been sent.'
        );
        expect(nonExistentData.resetToken).toBeUndefined();
        expect(emailSpy).not.toHaveBeenCalled();

        // Valid email
        const resValid = await csrfFetch(`${baseUrl}/api/v1/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: testUserA.email }),
        });
        expect(resValid.status).toBe(200);
        const validData = await resValid.json();
        expect(validData.message).toBe(
          'If an account with that email exists, a password reset link has been sent.'
        );
        expect(validData.resetToken).toBeUndefined();
        expect(emailSpy).toHaveBeenCalledTimes(1);

        const dispatched = emailSpy.mock.calls[0][0];
        expect(dispatched.to).toBe(testUserA.email);
        expect(dispatched.resetUrl.startsWith(`${config.frontendUrl}/reset-password?token=`)).toBe(true);

        const rawToken = new URL(dispatched.resetUrl).searchParams.get('token');
        expect(rawToken).toBeTruthy();

        const [storedToken] = await db
          .select()
          .from(passwordResetTokens)
          .where(eq(passwordResetTokens.user_id, userATokens.userId))
          .orderBy(desc(passwordResetTokens.created_at))
          .limit(1);

        expect(storedToken).toBeDefined();
        expect(storedToken.is_used).toBe(false);
        expect(storedToken.token_hash).toBe(hashToken(rawToken!));
        expect(storedToken.token_hash).not.toBe(rawToken);

        const newPassword = 'NewTactical@Password2026!';

        // Test reset password with weak password
        const weakReset = await csrfFetch(`${baseUrl}/api/v1/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: rawToken, new_password: 'short' }),
        });
        expect(weakReset.status).toBe(422);

        // Successfully reset password
        const successReset = await csrfFetch(`${baseUrl}/api/v1/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: rawToken, new_password: newPassword }),
        });
        expect(successReset.status).toBe(200);

        // Reusing a consumed token must be rejected (single-use)
        const reusedReset = await csrfFetch(`${baseUrl}/api/v1/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: rawToken, new_password: 'AnotherValid@Password2026!' }),
        });
        expect(reusedReset.status).toBe(400);

        // Verify old password fails
        const oldLogin = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: testUserA.email, password: testUserA.password }),
        });
        expect(oldLogin.status).toBe(401);

        // Verify new password succeeds
        const newLogin = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: testUserA.email, password: newPassword }),
        });
        expect(newLogin.status).toBe(200);
        const newLoginData = await newLogin.json();
        userATokens.accessToken = newLoginData.access_token;
        userATokens.refreshToken = newLoginData.refresh_token;
        testUserA.password = newPassword;
      } finally {
        emailSpy.mockRestore();
      }
    });

    it('rejects expired password reset tokens with 400', async () => {
      authRateLimiter.resetKey('127.0.0.1');
      const emailSpy = vi
        .spyOn(EmailService, 'sendPasswordResetEmail')
        .mockResolvedValue({ messageId: 'mock-brevo-id' });

      try {
        const res = await csrfFetch(`${baseUrl}/api/v1/auth/forgot-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: testUserA.email }),
        });
        expect(res.status).toBe(200);

        const rawToken = new URL(emailSpy.mock.calls[0][0].resetUrl).searchParams.get('token')!;
        const tokenHash = hashToken(rawToken);

        await db
          .update(passwordResetTokens)
          .set({ expires_at: new Date(Date.now() - 60_000).toISOString() })
          .where(eq(passwordResetTokens.token_hash, tokenHash));

        const expiredRes = await csrfFetch(`${baseUrl}/api/v1/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: rawToken, new_password: 'ExpiredAttempt@Password2026!' }),
        });
        expect(expiredRes.status).toBe(400);
      } finally {
        emailSpy.mockRestore();
      }
    });
  });

  // =========================================================================
  // 7. BRUTE-FORCE RATE LIMITING ON AUTH
  // =========================================================================
  describe('Auth Rate Limiting (5 attempts / 15 min on /login)', () => {
    it('blocks repeated login attempts from same IP after 5 attempts with 429', async () => {
      authRateLimiter.resetKey('127.0.0.1');

      // Execute 5 attempts
      for (let i = 0; i < 5; i++) {
        await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'bruteforce@example.com',
            password: 'wrongpassword',
          }),
        });
      }

      // 6th attempt should be blocked with 429
      const blockedRes = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'bruteforce@example.com',
          password: 'wrongpassword',
        }),
      });

      expect(blockedRes.status).toBe(429);
      const data = await blockedRes.json();
      expect(data.error.code).toBe('AUTH_RATE_LIMIT_EXCEEDED');

      // Reset limiter key
      authRateLimiter.resetKey('127.0.0.1');
    });
  });

  // =========================================================================
  // 8. DATA ISOLATION & 3-STARTER-SCENARIO ONBOARDING
  // =========================================================================
  describe('Data Isolation & 3-Starter-Scenario Onboarding', () => {
    it('rejects unauthenticated requests to /api/v1/scenarios and /api/v1/analysis with 401', async () => {
      const scenRes = await csrfFetch(`${baseUrl}/api/v1/scenarios`);
      expect(scenRes.status).toBe(401);

      const analRes = await csrfFetch(`${baseUrl}/api/v1/analysis`);
      expect(analRes.status).toBe(401);
    });

    it('seeds strictly 3 starter scenarios for newly registered User A without exposing Admin Parker library', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios`, {
        headers: {
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
      });

      expect(res.status).toBe(200);
      const list = (await res.json()) as Array<{ id: string; title: string; is_prepared: boolean }>;

      expect(Array.isArray(list)).toBe(true);
      expect(list.length).toBe(3);

      const titles = list.map((s) => s.title);
      expect(titles).toContain('4-3-3 High Press Trap vs Goal Kick Build-Up');
      expect(titles).toContain('3-2 Rest Defense & Immediate Counter-Press (5-Second Rule)');
      expect(titles).toContain('4-4-2 Compact Mid-Block with Touchline Pressing Net');

      // Must NEVER include Admin Parker's pre-built library
      expect(titles).not.toContain("Behind Luis Enrique's 4-3-3");
      expect(titles).not.toContain('Inter VS Barcelona 2010');
    });

    it('attaches user_id to scenario when created by authenticated User A', async () => {
      const scenarioPayload = {
        title: 'User A Custom Pressing Scenario',
        match_phase: 'high_press',
        tactical_situation: 'Attacking 3rd Press',
        attacking_team: {
          name: 'Arsenal FC',
          formation: '4-3-3',
          players: [
            { id: 'p1', number: 7, name: 'Saka', role: 'RW', position: { x: 75.0, y: 55.0 } },
            { id: 'p2', number: 29, name: 'Havertz', role: 'CF', position: { x: 80.0, y: 34.0 } },
          ],
        },
        defending_team: {
          name: 'Manchester City',
          formation: '4-3-3',
          players: [
            { id: 'd1', number: 3, name: 'Dias', role: 'CB', position: { x: 82.0, y: 35.0 } },
            { id: 'd2', number: 24, name: 'Gvardiol', role: 'LB', position: { x: 74.0, y: 56.0 } },
          ],
        },
        ball_position: { x: 76.0, y: 54.0 },
      };

      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
        body: JSON.stringify(scenarioPayload),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.id).toBeDefined();
      expect(data.user_id).toBe(userATokens.userId);
      userAScenarioId = data.id;
    });

    it('hides User A custom scenario from User B scenario list', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios`, {
        headers: {
          Authorization: `Bearer ${userBTokens.accessToken}`,
        },
      });

      expect(res.status).toBe(200);
      const list = (await res.json()) as Array<{ id: string; title: string }>;
      expect(list.length).toBe(3); // Only User B's 3 starter scenarios
      expect(list.some((s) => s.id === userAScenarioId)).toBe(false);
    });

    it('forbids User B from viewing User A scenario by ID with 403 Forbidden', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios/${userAScenarioId}`, {
        headers: {
          Authorization: `Bearer ${userBTokens.accessToken}`,
        },
      });

      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error.code).toBe('FORBIDDEN');
    });

    it('allows User A to update their own scenario', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios/${userAScenarioId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
        body: JSON.stringify({
          title: 'User A Updated Scenario Title',
        }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.title).toBe('User A Updated Scenario Title');
    });

    it('forbids User B from modifying User A scenario with 403 Forbidden', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios/${userAScenarioId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userBTokens.accessToken}`,
        },
        body: JSON.stringify({
          title: 'Hacked by User B',
        }),
      });

      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error.code).toBe('FORBIDDEN');
      expect(data.error.message).toContain('permission');
    });

    it('forbids User B from analyzing User A scenario with 403 Forbidden', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/analysis`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userBTokens.accessToken}`,
        },
        body: JSON.stringify({
          scenario_id: userAScenarioId,
        }),
      });

      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error.code).toBe('FORBIDDEN');
    });

    it('forbids User B from deleting User A scenario with 403 Forbidden', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios/${userAScenarioId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${userBTokens.accessToken}`,
        },
      });

      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error.code).toBe('FORBIDDEN');
    });

    it('allows User A to delete their own scenario', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/scenarios/${userAScenarioId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
      });

      expect(res.status).toBe(204);
      userAScenarioId = '';
    });
  });

  // =========================================================================
  // 9. USER PROFILE DETAILS (GET /me & PATCH /profile)
  // =========================================================================
  describe('User Profile Details (PATCH /api/v1/auth/profile)', () => {
    it('rejects unauthenticated profile update with 401 Unauthorized', async () => {
      const res = await csrfFetch(`${baseUrl}/api/v1/auth/profile`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite_club: 'Arsenal FC' }),
      });

      expect(res.status).toBe(401);
    });

    it('rejects empty payload or unexpected fields via .strict() Zod validation with 422', async () => {
      const emptyRes = await csrfFetch(`${baseUrl}/api/v1/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
        body: JSON.stringify({}),
      });
      expect(emptyRes.status).toBe(422);

      const injectedRes = await csrfFetch(`${baseUrl}/api/v1/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
        body: JSON.stringify({
          favorite_club: 'Liverpool FC',
          role: 'admin',
        }),
      });
      expect(injectedRes.status).toBe(422);
    });

    it('updates profile fields for User A and persists across GET /api/v1/auth/me', async () => {
      const updateRes = await csrfFetch(`${baseUrl}/api/v1/auth/profile`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
        body: JSON.stringify({
          name: 'Updated Tactical Analyst A',
          mobile_number: '+44 7700 900077',
          favorite_club: 'FC Barcelona',
          preferred_role: 'Tactical Analyst',
          tactical_style: 'High Press',
        }),
      });

      expect(updateRes.status).toBe(200);
      const updateData = await updateRes.json();
      expect(updateData.user.name).toBe('Updated Tactical Analyst A');
      expect(updateData.user.mobile_number).toBe('+44 7700 900077');
      expect(updateData.user.favorite_club).toBe('FC Barcelona');
      expect(updateData.user.preferred_role).toBe('Tactical Analyst');
      expect(updateData.user.tactical_style).toBe('High Press');
      expect(updateData.user.password_hash).toBeUndefined();

      // Verify persistence via /me
      const meRes = await csrfFetch(`${baseUrl}/api/v1/auth/me`, {
        headers: {
          Authorization: `Bearer ${userATokens.accessToken}`,
        },
      });
      expect(meRes.status).toBe(200);
      const meData = await meRes.json();
      expect(meData.user.name).toBe('Updated Tactical Analyst A');
      expect(meData.user.favorite_club).toBe('FC Barcelona');
      expect(meData.user.preferred_role).toBe('Tactical Analyst');
      expect(meData.user.tactical_style).toBe('High Press');
      expect(meData.user.password_hash).toBeUndefined();
    });
  });
});
