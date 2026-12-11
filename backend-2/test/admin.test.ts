import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'http';
import { eq, inArray } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { db, scenarios, users } from '../src/db/index.js';
import { authRateLimiter, globalApiLimiter, adminApiLimiter } from '../src/middleware/rateLimiters.js';

describe('Admin Role & User Management Integration Suite (/api/v1/admin)', () => {
  let server: Server;
  let baseUrl: string;

  const stamp = Date.now();
  const adminCandidate = {
    email: `admin_suite_boss_${stamp}@tacticallens.io`,
    password: 'Admin@Tactical2026!',
    name: 'Admin Parker Test',
  };
  const regularUser = {
    email: `regular_suite_user_${stamp}@tacticallens.io`,
    password: 'User@Tactical2026!',
    name: 'Standard Analyst',
  };
  const disposableUser = {
    email: `disposable_suite_user_${stamp}@tacticallens.io`,
    password: 'Target@Tactical2026!',
    name: 'Disposable Analyst',
  };

  let adminId = '';
  let adminAccessToken = '';
  let regularUserId = '';
  let regularAccessToken = '';
  let disposableUserId = '';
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
      server = app.listen(0, () => resolve());
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 8098;
    baseUrl = `http://127.0.0.1:${port}`;

    authRateLimiter.resetKey('127.0.0.1');
    globalApiLimiter.resetKey('127.0.0.1');
    adminApiLimiter.resetKey('127.0.0.1');

    const csrfRes = await globalThis.fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const csrfData = await csrfRes.json();
    csrfToken = csrfData.csrfToken;

    // Register 3 isolated accounts
    const resAdminReg = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(adminCandidate),
    });
    expect(resAdminReg.status).toBe(201);
    const adminRegData = await resAdminReg.json();
    adminId = adminRegData.user.id;

    // Promote account to admin in DB (mirrors `npm run grant:admin`) and log in cleanly for admin JWT
    await db.update(users).set({ role: 'admin' }).where(eq(users.id, adminId));

    const resAdminLogin = await csrfFetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminCandidate.email, password: adminCandidate.password }),
    });
    expect(resAdminLogin.status).toBe(200);
    const adminLoginData = await resAdminLogin.json();
    adminAccessToken = adminLoginData.access_token;
    expect(adminLoginData.user.role).toBe('admin');

    const resRegUser = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(regularUser),
    });
    expect(resRegUser.status).toBe(201);
    const regUserData = await resRegUser.json();
    regularUserId = regUserData.user.id;
    regularAccessToken = regUserData.access_token;

    const resDispUser = await csrfFetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(disposableUser),
    });
    expect(resDispUser.status).toBe(201);
    const dispUserData = await resDispUser.json();
    disposableUserId = dispUserData.user.id;
  });

  afterAll(async () => {
    const ids = [adminId, regularUserId, disposableUserId].filter(Boolean);
    if (ids.length > 0) {
      await db.delete(users).where(inArray(users.id, ids));
    }
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  it('rejects unauthenticated requests to /api/v1/admin/* with 401 Unauthorized', async () => {
    const res = await csrfFetch(`${baseUrl}/api/v1/admin/users`);
    expect(res.status).toBe(401);
  });

  it('returns 403 Forbidden for standard non-admin users even with spoofed headers', async () => {
    const listRes = await csrfFetch(`${baseUrl}/api/v1/admin/users`, {
      headers: {
        Authorization: `Bearer ${regularAccessToken}`,
        'X-User-Role': 'admin',
      },
    });
    expect(listRes.status).toBe(403);

    const roleRes = await csrfFetch(`${baseUrl}/api/v1/admin/users/${disposableUserId}/role`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${regularAccessToken}`,
        'Content-Type': 'application/json',
        'X-User-Role': 'admin',
      },
      body: JSON.stringify({ role: 'admin' }),
    });
    expect(roleRes.status).toBe(403);

    const deleteRes = await csrfFetch(`${baseUrl}/api/v1/admin/users/${disposableUserId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${regularAccessToken}`,
        'X-User-Role': 'admin',
      },
    });
    expect(deleteRes.status).toBe(403);
  });

  it('allows admin to list registered users without exposing password hashes or reset tokens', async () => {
    const res = await csrfFetch(`${baseUrl}/api/v1/admin/users`, {
      headers: { Authorization: `Bearer ${adminAccessToken}` },
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as { users: Array<Record<string, unknown>> };
    expect(Array.isArray(data.users)).toBe(true);

    const foundAdmin = data.users.find((u) => u.id === adminId);
    const foundRegular = data.users.find((u) => u.id === regularUserId);
    expect(foundAdmin).toBeDefined();
    expect(foundRegular).toBeDefined();
    expect(foundAdmin?.role).toBe('admin');
    expect(foundRegular?.role).toBe('user');
    expect(typeof foundRegular?.scenario_count).toBe('number');
    expect(foundRegular?.scenario_count).toBe(3); // 3 starter scenarios from onboarding

    for (const userRow of data.users) {
      expect(userRow).not.toHaveProperty('password_hash');
      expect(userRow).not.toHaveProperty('passwordHash');
      expect(userRow).not.toHaveProperty('token_hash');
    }
  });

  it('allows admin to promote/demote other users and enforces strict Zod validation', async () => {
    // Reject unexpected extra fields (.strict() Zod check)
    const strictFail = await csrfFetch(`${baseUrl}/api/v1/admin/users/${regularUserId}/role`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin', is_active: false }),
    });
    expect(strictFail.status).toBe(422);

    // Reject unknown role enum
    const invalidRole = await csrfFetch(`${baseUrl}/api/v1/admin/users/${regularUserId}/role`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'superadmin' }),
    });
    expect(invalidRole.status).toBe(422);

    // Promote standard user to admin
    const promoteRes = await csrfFetch(`${baseUrl}/api/v1/admin/users/${regularUserId}/role`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'admin' }),
    });
    expect(promoteRes.status).toBe(200);
    const promoted = await promoteRes.json();
    expect(promoted.user.role).toBe('admin');
    expect(promoted.user).not.toHaveProperty('password_hash');

    // Demote back to user
    const demoteRes = await csrfFetch(`${baseUrl}/api/v1/admin/users/${regularUserId}/role`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'user' }),
    });
    expect(demoteRes.status).toBe(200);
    const demoted = await demoteRes.json();
    expect(demoted.user.role).toBe('user');
  });

  it('blocks active admin from self-demotion or self-deletion', async () => {
    const selfDemote = await csrfFetch(`${baseUrl}/api/v1/admin/users/${adminId}/role`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'user' }),
    });
    expect(selfDemote.status).toBe(400);

    const selfDelete = await csrfFetch(`${baseUrl}/api/v1/admin/users/${adminId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminAccessToken}` },
    });
    expect(selfDelete.status).toBe(400);

    // Confirm admin still exists cleanly in DB
    const [adminRow] = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.id, adminId))
      .limit(1);
    expect(adminRow).toBeDefined();
    expect(adminRow.role).toBe('admin');
  });

  it('deletes non-self target user and cascades cleanup of their owned scenarios', async () => {
    const beforeScenarios = await db
      .select({ id: scenarios.id })
      .from(scenarios)
      .where(eq(scenarios.user_id, disposableUserId));
    expect(beforeScenarios.length).toBe(3);

    const deleteRes = await csrfFetch(`${baseUrl}/api/v1/admin/users/${disposableUserId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminAccessToken}` },
    });
    expect(deleteRes.status).toBe(200);
    const deleteData = await deleteRes.json();
    expect(deleteData.deleted_user_id).toBe(disposableUserId);

    const [deletedUserRow] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, disposableUserId))
      .limit(1);
    expect(deletedUserRow).toBeUndefined();

    const afterScenarios = await db
      .select({ id: scenarios.id })
      .from(scenarios)
      .where(eq(scenarios.user_id, disposableUserId));
    expect(afterScenarios.length).toBe(0);
  });

  it('enforces live DB role check even if an older admin JWT is used after demotion', async () => {
    // Temporarily demote admin in DB
    await db.update(users).set({ role: 'user' }).where(eq(users.id, adminId));

    try {
      const res = await csrfFetch(`${baseUrl}/api/v1/admin/users`, {
        headers: { Authorization: `Bearer ${adminAccessToken}` },
      });
      expect(res.status).toBe(403);
    } finally {
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, adminId));
    }
  });
});
