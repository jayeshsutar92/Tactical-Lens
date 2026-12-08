import { desc, eq, inArray, sql } from 'drizzle-orm';
import {
  analyses,
  db,
  passwordResetTokens,
  refreshTokens,
  scenarios,
  users,
} from '../db/index.js';
import type { AdminUserListItem, UserRole } from '../schemas/admin.js';
import {
  BadRequestError,
  EntityNotFoundError,
} from '../utils/errors.js';

export class AdminService {
  /**
   * Lists all registered users with strictly sanitized non-secret columns
   * and per-user owned scenario counts. Never exposes password_hash or reset tokens.
   */
  public static async listUsers(): Promise<AdminUserListItem[]> {
    const userRows = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        is_active: users.is_active,
        created_at: users.created_at,
        updated_at: users.updated_at,
      })
      .from(users)
      .orderBy(desc(users.created_at));

    const scenarioCounts = await db
      .select({
        user_id: scenarios.user_id,
        count: sql<number>`count(*)::int`,
      })
      .from(scenarios)
      .groupBy(scenarios.user_id);

    const countByUserId = new Map<string, number>();
    for (const row of scenarioCounts) {
      if (row.user_id) {
        countByUserId.set(row.user_id, Number(row.count));
      }
    }

    return userRows.map((u) => ({
      ...u,
      scenario_count: countByUserId.get(u.id) ?? 0,
    }));
  }

  /**
   * Promotes or demotes a target user's role.
   * Prevents an active admin from demoting their own account.
   */
  public static async updateUserRole(
    targetUserId: string,
    newRole: UserRole,
    actingAdminId: string
  ): Promise<Omit<AdminUserListItem, 'scenario_count'>> {
    if (targetUserId === actingAdminId && newRole !== 'admin') {
      throw new BadRequestError('You cannot demote your own active administrator account.');
    }

    const now = new Date().toISOString();
    const updated = await db
      .update(users)
      .set({
        role: newRole,
        updated_at: now,
      })
      .where(eq(users.id, targetUserId))
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        is_active: users.is_active,
        created_at: users.created_at,
        updated_at: users.updated_at,
      });

    if (updated.length === 0) {
      throw new EntityNotFoundError('User', targetUserId);
    }

    return updated[0];
  }

  /**
   * Deletes a target user account and cleans up their owned tokens, scenarios, and analyses
   * inside an atomic PostgreSQL transaction. Prevents self-deletion by the acting admin.
   */
  public static async deleteUser(
    targetUserId: string,
    actingAdminId: string
  ): Promise<{ deleted_user_id: string; message: string }> {
    if (targetUserId === actingAdminId) {
      throw new BadRequestError('You cannot delete your own active administrator account.');
    }

    await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);

      if (existing.length === 0) {
        throw new EntityNotFoundError('User', targetUserId);
      }

      const ownedScenarios = await tx
        .select({ id: scenarios.id })
        .from(scenarios)
        .where(eq(scenarios.user_id, targetUserId));

      const scenarioIds = ownedScenarios.map((s) => s.id);

      if (scenarioIds.length > 0) {
        await tx.delete(analyses).where(inArray(analyses.scenario_id, scenarioIds));
        await tx.delete(scenarios).where(eq(scenarios.user_id, targetUserId));
      }

      await tx.delete(refreshTokens).where(eq(refreshTokens.user_id, targetUserId));
      await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.user_id, targetUserId));
      await tx.delete(users).where(eq(users.id, targetUserId));
    });

    return {
      deleted_user_id: targetUserId,
      message: 'User account and associated tactical data have been permanently deleted.',
    };
  }
}
