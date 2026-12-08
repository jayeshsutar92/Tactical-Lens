import crypto from 'crypto';
import { eq, ilike, or } from 'drizzle-orm';
import { config } from '../config/env.js';
import { closeDb, db, users } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { hashPassword } from '../utils/auth.js';
import { logger } from '../utils/logger.js';

const DEFAULT_ADMIN_EMAILS = ['adminoftactics10@gmail.com', 'adminparker@example.com'];

function parseEmailArg(): string | null {
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--email=')) {
      const value = arg.slice('--email='.length).trim().toLowerCase();
      if (value) return value;
    }
  }
  return null;
}

async function grantAdminPrivileges(): Promise<void> {
  await runMigrations();

  const argEmail = parseEmailArg();
  const envEmail = config.adminEmail.trim().toLowerCase();
  const targetEmail = argEmail || envEmail || null;
  const now = new Date().toISOString();

  const matchingUsers = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      is_active: users.is_active,
    })
    .from(users)
    .where(
      targetEmail
        ? eq(users.email, targetEmail)
        : or(
            eq(users.email, DEFAULT_ADMIN_EMAILS[0]),
            eq(users.email, DEFAULT_ADMIN_EMAILS[1]),
            ilike(users.name, 'adminparker'),
            ilike(users.name, 'admin parker')
          )
    );

  if (matchingUsers.length === 0) {
    if (!targetEmail || !config.adminPassword || config.adminPassword.length < 10) {
      throw new Error(
        'No matching Admin Parker user found in database. Set ADMIN_EMAIL and ADMIN_PASSWORD (min 10 chars) to provision one, or register the account first.'
      );
    }

    const passwordHash = await hashPassword(config.adminPassword);
    const adminName = config.adminName.trim() || 'Admin Parker';
    const [created] = await db
      .insert(users)
      .values({
        id: crypto.randomUUID(),
        email: targetEmail,
        password_hash: passwordHash,
        name: adminName,
        role: 'admin',
        is_active: true,
        created_at: now,
        updated_at: now,
      })
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        is_active: users.is_active,
      });

    logger.info('Created and granted admin privileges to account:', created);
    return;
  }

  for (const account of matchingUsers) {
    const [updated] = await db
      .update(users)
      .set({
        role: 'admin',
        is_active: true,
        updated_at: now,
      })
      .where(eq(users.id, account.id))
      .returning({
        id: users.id,
        email: users.email,
        name: users.name,
        role: users.role,
        is_active: users.is_active,
      });

    logger.info('Verified/promoted account to admin:', updated);
  }
}

if (
  process.argv[1]?.endsWith('grantAdminPrivileges.ts') ||
  process.argv[1]?.endsWith('grantAdminPrivileges.js')
) {
  grantAdminPrivileges()
    .then(async () => {
      await closeDb();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('Failed to grant admin privileges:', err);
      await closeDb();
      process.exit(1);
    });
}

export { grantAdminPrivileges };
