import { pool } from './index.js';
import { logger } from '../utils/logger.js';

/**
 * Migration script that ensures authentication tables and scenario schema updates exist in PostgreSQL.
 * Executes idempotent DDL statements safely.
 */
export async function runMigrations(): Promise<void> {
  const client = await pool.connect();
  try {
    logger.info('Running database migration for user authentication...');

    // 1. Users Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY,
        email VARCHAR(255) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        name VARCHAR(100) NOT NULL,
        role VARCHAR(50) NOT NULL DEFAULT 'user',
        mobile_number VARCHAR(30),
        favorite_club VARCHAR(100),
        preferred_role VARCHAR(50),
        tactical_style VARCHAR(60),
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS ix_users_email ON users(email);
    `);

    // 1b. Idempotently add role & user profile columns to existing users table
    await client.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'user';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile_number VARCHAR(30);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS favorite_club VARCHAR(100);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_role VARCHAR(50);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS tactical_style VARCHAR(60);
    `);

    // 2. Refresh Tokens Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS refresh_tokens (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash VARCHAR(255) NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        is_revoked BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS ix_refresh_tokens_user_id ON refresh_tokens(user_id);
      CREATE INDEX IF NOT EXISTS ix_refresh_tokens_token_hash ON refresh_tokens(token_hash);
    `);

    // 3. Password Reset Tokens Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash VARCHAR(255) NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        is_used BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_user_id ON password_reset_tokens(user_id);
      CREATE INDEX IF NOT EXISTS ix_password_reset_tokens_token_hash ON password_reset_tokens(token_hash);
    `);

    // 4. Update Scenarios Table to include user_id
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'scenarios' AND column_name = 'user_id'
        ) THEN
          ALTER TABLE scenarios ADD COLUMN user_id UUID REFERENCES users(id) ON DELETE CASCADE;
          CREATE INDEX IF NOT EXISTS ix_scenarios_user_id ON scenarios(user_id);
        END IF;
      END $$;
    `);

    // 5. Tactical Presets Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS tactical_presets (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name VARCHAR(120) NOT NULL,
        formation VARCHAR(30) NOT NULL,
        description TEXT,
        players JSONB NOT NULL,
        ball_position JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS ix_tactical_presets_user_id ON tactical_presets(user_id);
      CREATE INDEX IF NOT EXISTS ix_tactical_presets_name ON tactical_presets(name);
    `);

    logger.info('Database migration completed successfully.');
  } catch (err) {
    logger.error('Database migration failed:', err);
    throw err;
  } finally {
    client.release();
  }
}

// Allow standalone execution via `tsx src/db/migrate.ts`
if (process.argv[1]?.endsWith('migrate.ts') || process.argv[1]?.endsWith('migrate.js')) {
  runMigrations()
    .then(() => {
      logger.info('Standalone migration finished.');
      process.exit(0);
    })
    .catch((err) => {
      logger.error('Standalone migration exited with error:', err);
      process.exit(1);
    });
}
