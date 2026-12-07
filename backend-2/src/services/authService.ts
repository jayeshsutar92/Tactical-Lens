import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import {
  db,
  users,
  refreshTokens,
  passwordResetTokens,
  scenarios,
  type UserRecord,
} from '../db/index.js';
import { buildStarterScenariosForUser } from '../db/starterScenarios.js';
import {
  dummyVerify,
  generateAccessToken,
  generateRefreshToken,
  generateRandomToken,
  hashPassword,
  hashToken,
  verifyPassword,
  verifyRefreshToken,
} from '../utils/auth.js';
import type {
  LoginInput,
  ProfileUpdateInput,
  RegisterInput,
  UserResponse,
} from '../schemas/auth.js';
import { BadRequestError, ConflictError, UnauthorizedError } from '../utils/errors.js';
import { config } from '../config/env.js';
import { EmailService } from './emailService.js';

export class AuthService {
  /**
   * Sanitizes a raw database user record into a safe, client-facing representation.
   * Strictly guarantees password_hash is never leaked.
   */
  public static sanitizeUser(user: UserRecord): UserResponse {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mobile_number: user.mobile_number ?? null,
      favorite_club: user.favorite_club ?? null,
      preferred_role: user.preferred_role ?? null,
      tactical_style: user.tactical_style ?? null,
      is_active: user.is_active,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };
  }

  /**
   * Registers a new user with bcrypt-hashed password and issues initial access + refresh tokens.
   */
  public static async register(input: RegisterInput): Promise<{
    user: UserResponse;
    accessToken: string;
    refreshToken: string;
  }> {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError('An account with this email address already exists.');
    }

    const hashedPassword = await hashPassword(input.password);
    const userId = crypto.randomUUID();
    const now = new Date().toISOString();

    const accessToken = generateAccessToken({
      userId,
      email: input.email,
      role: 'user',
    });

    const rawRefreshToken = generateRefreshToken({ userId });
    const tokenHash = hashToken(rawRefreshToken);
    const refreshExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const newUser = await db.transaction(async (tx) => {
      const [insertedUser] = await tx
        .insert(users)
        .values({
          id: userId,
          email: input.email,
          password_hash: hashedPassword,
          name: input.name,
          role: 'user',
          is_active: true,
          created_at: now,
          updated_at: now,
        })
        .returning();

      // Seed strictly the 3 core starter example scenarios scoped to this new user
      const starterScenarios = buildStarterScenariosForUser(insertedUser.id, now);
      await tx.insert(scenarios).values(starterScenarios);

      await tx.insert(refreshTokens).values({
        id: crypto.randomUUID(),
        user_id: insertedUser.id,
        token_hash: tokenHash,
        expires_at: refreshExpiry,
        is_revoked: false,
        created_at: now,
      });

      return insertedUser;
    });

    return {
      user: this.sanitizeUser(newUser),
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  /**
   * Authenticates user credentials with constant-time verification to prevent user enumeration.
   */
  public static async login(input: LoginInput): Promise<{
    user: UserResponse;
    accessToken: string;
    refreshToken: string;
  }> {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);

    const user = rows[0];

    // If user does not exist or is inactive, execute a dummy bcrypt comparison to neutralize response timing differentials
    if (!user || !user.is_active) {
      await dummyVerify(input.password);
      throw new UnauthorizedError('Invalid email or password.');
    }

    const isMatch = await verifyPassword(input.password, user.password_hash);
    if (!isMatch) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const accessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const rawRefreshToken = generateRefreshToken({ userId: user.id });
    const tokenHash = hashToken(rawRefreshToken);
    const now = new Date().toISOString();
    const refreshExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await db.insert(refreshTokens).values({
      id: crypto.randomUUID(),
      user_id: user.id,
      token_hash: tokenHash,
      expires_at: refreshExpiry,
      is_revoked: false,
      created_at: now,
    });

    return {
      user: this.sanitizeUser(user),
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  /**
   * Validates refresh token, detects reuse of revoked tokens, and issues new token pair (rotation).
   */
  public static async refreshToken(rawRefreshToken?: string): Promise<{
    user: UserResponse;
    accessToken: string;
    refreshToken: string;
  }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token required.');
    }

    const payload = verifyRefreshToken(rawRefreshToken);
    if (!payload || !payload.userId) {
      throw new UnauthorizedError('Invalid or expired refresh token.');
    }

    const tokenHash = hashToken(rawRefreshToken);

    const tokenRows = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.token_hash, tokenHash))
      .limit(1);

    const record = tokenRows[0];

    // If token not found in DB or already revoked -> Possible token theft / replay attack!
    if (!record || record.is_revoked) {
      if (record) {
        // Invalidate all tokens for this user compromised family
        await db
          .update(refreshTokens)
          .set({ is_revoked: true })
          .where(eq(refreshTokens.user_id, record.user_id));
      }
      throw new UnauthorizedError('Refresh token is invalid or has been revoked.');
    }

    // Check expiry
    if (new Date(record.expires_at) < new Date()) {
      await db
        .update(refreshTokens)
        .set({ is_revoked: true })
        .where(eq(refreshTokens.id, record.id));
      throw new UnauthorizedError('Refresh token has expired. Please log in again.');
    }

    // Mark current refresh token as revoked (one-time rotation)
    await db
      .update(refreshTokens)
      .set({ is_revoked: true })
      .where(eq(refreshTokens.id, record.id));

    // Retrieve user
    const userRows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, record.user_id), eq(users.is_active, true)))
      .limit(1);

    const user = userRows[0];
    if (!user) {
      throw new UnauthorizedError('User account not found or disabled.');
    }

    // Issue rotated tokens
    const newAccessToken = generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    const newRawRefreshToken = generateRefreshToken({ userId: user.id });
    const newTokenHash = hashToken(newRawRefreshToken);
    const now = new Date().toISOString();
    const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    await db.insert(refreshTokens).values({
      id: crypto.randomUUID(),
      user_id: user.id,
      token_hash: newTokenHash,
      expires_at: newExpiry,
      is_revoked: false,
      created_at: now,
    });

    return {
      user: this.sanitizeUser(user),
      accessToken: newAccessToken,
      refreshToken: newRawRefreshToken,
    };
  }

  /**
   * Revokes the provided refresh token.
   */
  public static async logout(rawRefreshToken?: string): Promise<void> {
    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      await db
        .update(refreshTokens)
        .set({ is_revoked: true })
        .where(eq(refreshTokens.token_hash, tokenHash));
    }
  }

  /**
   * Creates a single-use cryptographically random password reset token and saves its SHA-256 hash.
   * Always returns a generic confirmation message to prevent email enumeration.
   */
  public static async forgotPassword(email: string): Promise<{ message: string }> {
    const rows = await db
      .select({ id: users.id, name: users.name, email: users.email })
      .from(users)
      .where(and(eq(users.email, email), eq(users.is_active, true)))
      .limit(1);

    const user = rows[0];
    const genericMessage =
      'If an account with that email exists, a password reset link has been sent.';

    if (!user) {
      return { message: genericMessage };
    }

    const rawToken = generateRandomToken();
    const tokenHash = hashToken(rawToken);
    const now = new Date().toISOString();
    // Expiration: 20 minutes
    const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const tokenId = crypto.randomUUID();
    const resetUrl = `${config.frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

    await db.transaction(async (tx) => {
      // Invalidate existing unused reset tokens for this user
      await tx
        .update(passwordResetTokens)
        .set({ is_used: true })
        .where(eq(passwordResetTokens.user_id, user.id));

      await tx.insert(passwordResetTokens).values({
        id: tokenId,
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
        is_used: false,
        created_at: now,
      });
    });

    try {
      await EmailService.sendPasswordResetEmail({
        to: user.email,
        recipientName: user.name,
        resetUrl,
      });
    } catch (err) {
      // Consume the token if delivery fails so an un-delivered token does not remain valid
      await db
        .update(passwordResetTokens)
        .set({ is_used: true })
        .where(eq(passwordResetTokens.id, tokenId));
      throw err;
    }

    return { message: genericMessage };
  }

  /**
   * Resets the user's password using a valid, unexpired reset token.
   * Automatically invalidates all active sessions/refresh tokens for the account upon completion.
   */
  public static async resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
    const tokenHash = hashToken(token);

    const rows = await db
      .select()
      .from(passwordResetTokens)
      .where(and(eq(passwordResetTokens.token_hash, tokenHash), eq(passwordResetTokens.is_used, false)))
      .limit(1);

    const resetRecord = rows[0];

    if (!resetRecord || new Date(resetRecord.expires_at) < new Date()) {
      throw new BadRequestError('Password reset token is invalid or has expired.');
    }

    // Hash new password outside the database transaction to avoid holding locks during bcrypt
    const hashedPassword = await hashPassword(newPassword);
    const now = new Date().toISOString();

    await db.transaction(async (tx) => {
      // Atomically claim and burn the reset token so concurrent requests cannot reuse it
      const claimed = await tx
        .update(passwordResetTokens)
        .set({ is_used: true })
        .where(and(eq(passwordResetTokens.id, resetRecord.id), eq(passwordResetTokens.is_used, false)))
        .returning({ id: passwordResetTokens.id });

      if (claimed.length === 0) {
        throw new BadRequestError('Password reset token is invalid or has expired.');
      }

      await tx
        .update(users)
        .set({ password_hash: hashedPassword, updated_at: now })
        .where(eq(users.id, resetRecord.user_id));

      // Invalidate all active refresh tokens for the user
      await tx
        .update(refreshTokens)
        .set({ is_revoked: true })
        .where(eq(refreshTokens.user_id, resetRecord.user_id));
    });

    return {
      message: 'Password has been successfully updated. You may now log in with your new credentials.',
    };
  }

  /**
   * Retrieves the sanitized full profile for the authenticated user.
   */
  public static async getProfile(userId: string): Promise<UserResponse> {
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.is_active, true)))
      .limit(1);

    const user = rows[0];
    if (!user) {
      throw new UnauthorizedError('User session not found.');
    }

    return this.sanitizeUser(user);
  }

  /**
   * Updates editable user profile details strictly scoped to the authenticated userId.
   */
  public static async updateProfile(
    userId: string,
    input: ProfileUpdateInput
  ): Promise<UserResponse> {
    const normalizeOptional = (val: string | null | undefined): string | null | undefined => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    };

    const updateValues: Partial<typeof users.$inferInsert> = {
      updated_at: new Date().toISOString(),
    };

    if (input.name !== undefined) updateValues.name = input.name.trim();
    if (input.mobile_number !== undefined) {
      updateValues.mobile_number = normalizeOptional(input.mobile_number);
    }
    if (input.favorite_club !== undefined) {
      updateValues.favorite_club = normalizeOptional(input.favorite_club);
    }
    if (input.preferred_role !== undefined) {
      updateValues.preferred_role = normalizeOptional(input.preferred_role);
    }
    if (input.tactical_style !== undefined) {
      updateValues.tactical_style = normalizeOptional(input.tactical_style);
    }

    const updatedRows = await db
      .update(users)
      .set(updateValues)
      .where(and(eq(users.id, userId), eq(users.is_active, true)))
      .returning();

    const updatedUser = updatedRows[0];
    if (!updatedUser) {
      throw new UnauthorizedError('User account not found.');
    }

    return this.sanitizeUser(updatedUser);
  }
}
