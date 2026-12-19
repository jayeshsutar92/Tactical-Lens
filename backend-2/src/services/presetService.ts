import crypto from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  buildTeamFromFormation,
  clampPitchCoordinate,
  type CustomPlayerInput,
} from '../data/formations.js';
import { db, tacticalPresets } from '../db/index.js';
import { get18Zone } from '../engine/pitchZones.js';
import type { BallPosition, Player } from '../schemas/scenario.js';
import { EntityNotFoundError, ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export interface PresetRecordDto {
  id: string;
  user_id: string;
  name: string;
  formation: string;
  description: string | null;
  players: Player[];
  ball_position: BallPosition;
  created_at: string;
  updated_at: string;
}

export interface CreatePresetInput {
  name: string;
  formation: string;
  description?: string | null;
  side?: 'attacking' | 'defending';
  players?: CustomPlayerInput[];
  ball_position?: { x: number; y: number; z?: number; zone?: string | null };
}

export interface UpdatePresetInput {
  name?: string;
  formation?: string;
  description?: string | null;
  players?: CustomPlayerInput[];
  ball_position?: { x: number; y: number; z?: number; zone?: string | null };
}

function normalizePlayers(
  formation: string,
  side: 'attacking' | 'defending',
  rawPlayers?: CustomPlayerInput[]
): Player[] {
  const team = buildTeamFromFormation(side, formation, undefined, rawPlayers);
  return team.players;
}

function normalizeBallPosition(
  ball?: { x: number; y: number; z?: number; zone?: string | null }
): BallPosition {
  const clamped = clampPitchCoordinate(ball?.x ?? 52.5, ball?.y ?? 34.0);
  return {
    x: clamped.x,
    y: clamped.y,
    z: ball?.z ?? 0,
    zone: ball?.zone?.trim() || get18Zone(clamped.x, clamped.y).name,
  };
}

export class PresetService {
  /**
   * Lists all reusable tactical presets owned by `userId`.
   */
  public static async listPresets(userId?: string): Promise<PresetRecordDto[]> {
    if (!userId) {
      throw new UnauthorizedError('Authentication required to list tactical presets.');
    }

    const rows = await db
      .select()
      .from(tacticalPresets)
      .where(eq(tacticalPresets.user_id, userId))
      .orderBy(desc(tacticalPresets.created_at));

    return rows as unknown as PresetRecordDto[];
  }

  /**
   * Retrieves a single preset by ID and enforces strict `userId` ownership.
   */
  public static async getPresetById(
    presetId: string,
    userId?: string
  ): Promise<PresetRecordDto> {
    if (!userId) {
      throw new UnauthorizedError('Authentication required to access tactical presets.');
    }

    const [row] = await db
      .select()
      .from(tacticalPresets)
      .where(eq(tacticalPresets.id, presetId))
      .limit(1);

    if (!row) {
      throw new EntityNotFoundError('Preset', presetId);
    }

    if (row.user_id !== userId) {
      throw new ForbiddenError('You do not have permission to access this preset.');
    }

    return row as unknown as PresetRecordDto;
  }

  /**
   * Creates and persists a reusable tactical preset scoped strictly to `userId`.
   */
  public static async createPreset(
    input: CreatePresetInput,
    userId?: string
  ): Promise<PresetRecordDto> {
    if (!userId) {
      throw new UnauthorizedError('Authentication required to create tactical presets.');
    }

    const now = new Date().toISOString();
    const formation = input.formation.trim() || '4-3-3';
    const players = normalizePlayers(formation, input.side ?? 'attacking', input.players);
    const ballPosition = normalizeBallPosition(input.ball_position);

    const [created] = await db
      .insert(tacticalPresets)
      .values({
        id: crypto.randomUUID(),
        user_id: userId,
        name: input.name.trim(),
        formation,
        description: input.description?.trim() ?? null,
        players,
        ball_position: ballPosition,
        created_at: now,
        updated_at: now,
      })
      .returning();

    return created as unknown as PresetRecordDto;
  }

  /**
   * Renames or updates a user-owned preset after verifying ownership (`userId`).
   */
  public static async updatePreset(
    presetId: string,
    input: UpdatePresetInput,
    userId?: string
  ): Promise<PresetRecordDto> {
    const existing = await this.getPresetById(presetId, userId);

    const nextFormation = input.formation?.trim() || existing.formation;
    const updateValues: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (input.name !== undefined) {
      updateValues.name = input.name.trim();
    }
    if (input.formation !== undefined) {
      updateValues.formation = nextFormation;
    }
    if (input.description !== undefined) {
      updateValues.description = input.description?.trim() ?? null;
    }
    if (input.players !== undefined) {
      updateValues.players = normalizePlayers(nextFormation, 'attacking', input.players);
    }
    if (input.ball_position !== undefined) {
      updateValues.ball_position = normalizeBallPosition(input.ball_position);
    }

    const [updated] = await db
      .update(tacticalPresets)
      .set(updateValues)
      .where(and(eq(tacticalPresets.id, presetId), eq(tacticalPresets.user_id, existing.user_id)))
      .returning();

    return updated as unknown as PresetRecordDto;
  }

  /**
   * Deletes a user-owned preset after verifying ownership (`userId`).
   * Must only be invoked after HITL confirmation when called from the agent graph.
   */
  public static async deletePreset(presetId: string, userId?: string): Promise<void> {
    const existing = await this.getPresetById(presetId, userId);

    await db
      .delete(tacticalPresets)
      .where(and(eq(tacticalPresets.id, presetId), eq(tacticalPresets.user_id, existing.user_id)));
  }
}
