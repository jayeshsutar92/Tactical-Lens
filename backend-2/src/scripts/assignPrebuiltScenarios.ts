import crypto from 'crypto';
import { eq, isNull } from 'drizzle-orm';
import { config } from '../config/env.js';
import { analyses, closeDb, db, scenarios, users } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { buildPrebuiltLowBlockScenariosForAdmin } from '../db/prebuiltLowBlockScenarios.js';
import { buildStarterScenariosForUser } from '../db/starterScenarios.js';
import { hashPassword } from '../utils/auth.js';
import { logger } from '../utils/logger.js';

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}

async function assignPrebuiltScenarios(): Promise<void> {
  const adminEmail = config.adminEmail.trim().toLowerCase();
  const adminPassword = config.adminPassword;
  const adminName = config.adminName.trim() || 'Admin Parker';

  if (!adminEmail) {
    throw new Error('ADMIN_EMAIL environment variable is required to run pre-built scenario assignment.');
  }
  if (!adminPassword || adminPassword.length < 10) {
    throw new Error(
      'ADMIN_PASSWORD environment variable (minimum 10 characters) is required to create or update the admin account.'
    );
  }

  await runMigrations();

  const passwordHash = await hashPassword(adminPassword);
  const now = new Date().toISOString();

  const summary = await db.transaction(async (tx) => {
    const existingUsers = await tx
      .select()
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1);

    let adminUserId: string;
    let adminAction: 'created' | 'updated';

    if (existingUsers.length > 0) {
      adminUserId = existingUsers[0].id;
      await tx
        .update(users)
        .set({
          name: adminName,
          password_hash: passwordHash,
          role: 'admin',
          is_active: true,
          updated_at: now,
        })
        .where(eq(users.id, adminUserId));
      adminAction = 'updated';
    } else {
      adminUserId = crypto.randomUUID();
      await tx.insert(users).values({
        id: adminUserId,
        email: adminEmail,
        password_hash: passwordHash,
        name: adminName,
        role: 'admin',
        is_active: true,
        created_at: now,
        updated_at: now,
      });
      adminAction = 'created';
    }

    // Load scenarios already owned by Admin Parker to prevent duplicate titles
    const existingAdminScenarios = await tx
      .select({ id: scenarios.id, title: scenarios.title })
      .from(scenarios)
      .where(eq(scenarios.user_id, adminUserId));

    const ownedByTitle = new Map<string, string>();
    for (const item of existingAdminScenarios) {
      ownedByTitle.set(normalizeTitle(item.title), item.id);
    }

    // Locate all unowned / global scenarios (user_id IS NULL)
    const unownedScenarios = await tx
      .select({ id: scenarios.id, title: scenarios.title })
      .from(scenarios)
      .where(isNull(scenarios.user_id));

    let transferredCount = 0;
    let duplicatesRemoved = 0;

    for (const unowned of unownedScenarios) {
      const key = normalizeTitle(unowned.title);
      const existingAdminScenarioId = ownedByTitle.get(key);

      if (existingAdminScenarioId) {
        // Re-point any analyses attached to duplicate row before removing unowned duplicate
        await tx
          .update(analyses)
          .set({ scenario_id: existingAdminScenarioId, updated_at: now })
          .where(eq(analyses.scenario_id, unowned.id));

        await tx.delete(scenarios).where(eq(scenarios.id, unowned.id));
        duplicatesRemoved += 1;
      } else {
        await tx
          .update(scenarios)
          .set({ user_id: adminUserId, updated_at: now })
          .where(eq(scenarios.id, unowned.id));

        ownedByTitle.set(key, unowned.id);
        transferredCount += 1;
      }
    }

    // Ensure core starter scenarios + classic low-block pre-built library are present for Admin Parker
    const starterTemplates = buildStarterScenariosForUser(adminUserId, now);
    const lowBlockTemplates = buildPrebuiltLowBlockScenariosForAdmin(adminUserId, now);
    const missingPrebuilts = [...starterTemplates, ...lowBlockTemplates].filter(
      (prebuilt) => !ownedByTitle.has(normalizeTitle(prebuilt.title))
    );

    if (missingPrebuilts.length > 0) {
      await tx.insert(scenarios).values(missingPrebuilts);
      for (const item of missingPrebuilts) {
        if (item.id) {
          ownedByTitle.set(normalizeTitle(item.title), item.id);
        }
      }
    }

    const totalAdminRows = await tx
      .select({ id: scenarios.id })
      .from(scenarios)
      .where(eq(scenarios.user_id, adminUserId));

    const remainingUnownedRows = await tx
      .select({ id: scenarios.id })
      .from(scenarios)
      .where(isNull(scenarios.user_id));

    return {
      adminUserId,
      adminAction,
      transferredCount,
      duplicatesRemoved,
      missingStartersSeeded: missingPrebuilts.length,
      totalAdminScenarios: totalAdminRows.length,
      remainingUnowned: remainingUnownedRows.length,
    };
  });

  logger.info('Pre-built scenario assignment completed successfully.', {
    adminEmail,
    adminName,
    ...summary,
  });
}

assignPrebuiltScenarios()
  .catch((err) => {
    logger.error('Failed to assign pre-built scenarios to admin account:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
