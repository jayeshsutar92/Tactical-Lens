import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import {
  SUPPORTED_FORMATIONS,
  buildTeamFromFormation,
  clampPitchCoordinate,
} from '../data/formations.js';
import { db } from '../db/index.js';
import { get18Zone } from '../engine/pitchZones.js';
import { ScenarioTool } from '../engine/scenarioTool.js';
import { TacticalEngine } from '../engine/tacticalEngine.js';
import type { Player, ScenarioResponse, ScenarioUpdateInput } from '../schemas/scenario.js';
import { KnowledgeService } from '../services/knowledgeService.js';
import { PresetService, type PresetRecordDto } from '../services/presetService.js';
import { ScenarioService } from '../services/scenarioService.js';
import { logger } from '../utils/logger.js';

export interface AgentToolContext {
  userId: string;
  getActiveScenarioId: () => string | null;
}

const playerOverrideSchema = z.object({
  matchNumber: z.number().int().min(1).max(99).optional(),
  matchRole: z.string().min(1).max(16).optional(),
  name: z.string().min(1).max(80).optional(),
  number: z.number().int().min(1).max(99).optional(),
  role: z.string().min(1).max(16).optional(),
  x: z.number().optional(),
  y: z.number().optional(),
});

const customPlayerSchema = z.object({
  id: z.string().min(1).optional(),
  number: z.number().int().min(1).max(99),
  name: z.string().min(1).max(80),
  role: z.string().min(1).max(16),
  x: z.number(),
  y: z.number(),
});

const teamInputSchema = z.object({
  name: z.string().min(2).max(100),
  formation: z.enum(SUPPORTED_FORMATIONS).default('4-3-3'),
  players: z.array(customPlayerSchema).min(1).max(11).optional(),
  playerOverrides: z.array(playerOverrideSchema).max(11).optional(),
});

const matchPhaseEnum = z.enum([
  'high_press',
  'mid_block',
  'low_block',
  'counter_press',
  'build_up',
  'transition',
  'defensive_transition',
]);

export const createScenarioToolSchema = z.object({
  title: z.string().min(3).max(255),
  description: z.string().max(1500).optional(),
  match_phase: matchPhaseEnum.default('high_press'),
  tactical_situation: z.string().min(3).max(300),
  attacking_team: teamInputSchema,
  defending_team: teamInputSchema,
  ball_position: z
    .object({
      x: z.number(),
      y: z.number(),
      z: z.number().min(0).max(30).optional(),
      zone: z.string().max(100).optional(),
    })
    .optional(),
});

export const updateScenarioToolSchema = z.object({
  scenarioId: z.string().uuid().optional(),
  title: z.string().min(3).max(200).optional(),
  description: z.string().max(1000).optional(),
  tactical_situation: z.string().min(3).max(250).optional(),
  match_phase: matchPhaseEnum.optional(),
});

export const deleteScenarioToolSchema = z.object({
  scenarioId: z.string().uuid().optional(),
});

export const updatePlayersAndBallSchema = z.object({
  scenarioId: z.string().uuid().optional(),
  playerUpdates: z
    .array(
      z.object({
        team: z.enum(['attacking', 'defending']),
        selector: z.object({
          number: z.number().int().min(1).max(99).optional(),
          role: z.string().min(1).max(16).optional(),
          name: z.string().min(1).max(80).optional(),
        }),
        changes: z.object({
          newName: z.string().min(1).max(80).optional(),
          newJerseyNumber: z.number().int().min(1).max(99).optional(),
          name: z.string().min(1).max(80).optional(),
          number: z.number().int().min(1).max(99).optional(),
          role: z.string().min(1).max(16).optional(),
          x: z.number().optional(),
          y: z.number().optional(),
        }),
      })
    )
    .max(22)
    .optional(),
  ballPosition: z
    .object({
      x: z.number(),
      y: z.number(),
      z: z.number().min(0).max(30).optional(),
      zone: z.string().max(100).optional(),
    })
    .optional(),
});

export const searchRagSchema = z.object({
  query: z.string().min(2).max(400),
  topic: z.string().min(2).max(80).optional(),
  topK: z.number().int().min(1).max(8).default(4),
});

export const runGeometryAnalysisSchema = z.object({
  scenarioId: z.string().uuid().optional(),
});

export const createPresetToolSchema = z.object({
  name: z.string().trim().min(2).max(120),
  formation: z.enum(SUPPORTED_FORMATIONS).default('4-3-3'),
  description: z.string().max(1000).optional(),
  side: z.enum(['attacking', 'defending']).default('attacking'),
  players: z.array(customPlayerSchema).min(1).max(11).optional(),
  ball_position: z
    .object({
      x: z.number(),
      y: z.number(),
      z: z.number().min(0).max(30).optional(),
      zone: z.string().max(100).optional(),
    })
    .optional(),
});

export const updatePresetToolSchema = z.object({
  presetId: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  formation: z.enum(SUPPORTED_FORMATIONS).optional(),
  description: z.string().max(1000).optional(),
  players: z.array(customPlayerSchema).min(1).max(11).optional(),
  ball_position: z
    .object({
      x: z.number(),
      y: z.number(),
      z: z.number().min(0).max(30).optional(),
      zone: z.string().max(100).optional(),
    })
    .optional(),
});

export const deletePresetToolSchema = z.object({
  presetId: z.string().uuid(),
});

export const renamePlayerToolSchema = z.object({
  scenarioId: z.string().uuid().optional().describe('Optional target scenario UUID override.'),
  target: z
    .union([z.string().min(1).max(80), z.number().int().min(1).max(99)])
    .describe('Current player name, role, or jersey number.'),
  newName: z.string().trim().min(1).max(80).optional().describe('Updated player name.'),
  newJerseyNumber: z
    .number()
    .int()
    .min(1)
    .max(99)
    .optional()
    .describe('Updated jersey number (1-99).'),
});

function applyTeamOverrides(
  players: Player[],
  overrides?: Array<z.infer<typeof playerOverrideSchema>>
): Player[] {
  if (!overrides || overrides.length === 0) return players;

  const updated = players.map((p) => ({ ...p, position: { ...p.position } }));
  for (const ov of overrides) {
    const idx = updated.findIndex(
      (p) =>
        (ov.matchNumber !== undefined && p.number === ov.matchNumber) ||
        (ov.matchRole !== undefined &&
          p.role.toLowerCase() === ov.matchRole.trim().toLowerCase())
    );
    if (idx === -1) continue;

    const target = updated[idx];
    const nextPos =
      ov.x !== undefined || ov.y !== undefined
        ? clampPitchCoordinate(ov.x ?? target.position.x, ov.y ?? target.position.y)
        : target.position;

    updated[idx] = {
      ...target,
      name: ov.name?.trim() || target.name,
      number: ov.number ?? target.number,
      role: ov.role?.trim() || target.role,
      position: nextPos,
    };
  }
  return updated;
}

const SCENARIO_TITLE_DB_MAX = 255;
const SCENARIO_SITUATION_DB_MAX = 100;
const SCENARIO_DESCRIPTION_DB_MAX = 1500;

/**
 * Collapses extra whitespace and safely truncates text to satisfy PostgreSQL column limits.
 */
export function normalizeDbString(value: string, maxLen: number): string {
  const cleaned = value.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  if (maxLen <= 3) return cleaned.slice(0, maxLen);
  return `${cleaned.slice(0, maxLen - 3).trimEnd()}...`;
}

/**
 * Pure helper persisting a new 105x68m scenario strictly under `userId`
 * with all player and ball coordinates clamped within [1..104] x [1..67].
 */
export async function executeCreateScenario(
  input: z.infer<typeof createScenarioToolSchema>,
  userId: string
): Promise<{
  ok: true;
  boardMutated: true;
  activeScenarioId: string;
  scenario: ScenarioResponse;
}> {
  const attBase = buildTeamFromFormation(
    'attacking',
    input.attacking_team.formation,
    input.attacking_team.name,
    input.attacking_team.players
  );
  const defBase = buildTeamFromFormation(
    'defending',
    input.defending_team.formation,
    input.defending_team.name,
    input.defending_team.players
  );

  const attackingTeam = {
    ...attBase,
    players: applyTeamOverrides(attBase.players, input.attacking_team.playerOverrides),
  };
  const defendingTeam = {
    ...defBase,
    players: applyTeamOverrides(defBase.players, input.defending_team.playerOverrides),
  };

  const clampedBall = clampPitchCoordinate(
    input.ball_position?.x ?? 52.5,
    input.ball_position?.y ?? 34.0
  );
  const ballZone = input.ball_position?.zone?.trim() || get18Zone(clampedBall.x, clampedBall.y).name;

  const created = await ScenarioService.createScenario(
    {
      title: normalizeDbString(input.title, SCENARIO_TITLE_DB_MAX),
      description: input.description
        ? normalizeDbString(input.description, SCENARIO_DESCRIPTION_DB_MAX)
        : null,
      match_phase: input.match_phase,
      tactical_situation: normalizeDbString(input.tactical_situation, SCENARIO_SITUATION_DB_MAX),
      attacking_team: attackingTeam,
      defending_team: defendingTeam,
      ball_position: {
        x: clampedBall.x,
        y: clampedBall.y,
        z: input.ball_position?.z ?? 0,
        zone: ballZone,
      },
      match_context: {
        pitch_dimensions: { length: 105, width: 68 },
      },
    },
    userId
  );

  return {
    ok: true,
    boardMutated: true,
    activeScenarioId: created.id,
    scenario: created,
  };
}

function findPlayerIndex(
  players: Player[],
  selector: { number?: number; role?: string; name?: string }
): number {
  if (selector.number !== undefined) {
    const byNum = players.findIndex((p) => p.number === selector.number);
    if (byNum !== -1) return byNum;
  }
  if (selector.role) {
    const roleLower = selector.role.trim().toLowerCase();
    const byRole = players.findIndex((p) => p.role.toLowerCase() === roleLower);
    if (byRole !== -1) return byRole;
  }
  if (selector.name) {
    const nameLower = selector.name.trim().toLowerCase();
    const exact = players.findIndex((p) => p.name.toLowerCase() === nameLower);
    if (exact !== -1) return exact;
    return players.findIndex((p) => p.name.toLowerCase().includes(nameLower));
  }
  return -1;
}

/**
 * Pure helper mutating specific players or the ball on `targetScenarioId`,
 * validating user ownership (`userId`) and clamping coordinates to [1..104] x [1..67].
 */
export async function executeUpdatePlayersAndBall(
  input: z.infer<typeof updatePlayersAndBallSchema>,
  userId: string,
  activeScenarioId: string | null
): Promise<{
  ok: true;
  boardMutated: true;
  activeScenarioId: string;
  updatedPlayersCount: number;
  ballPosition: ScenarioResponse['ball_position'];
  scenario: ScenarioResponse;
}> {
  const targetId = input.scenarioId || activeScenarioId;
  if (!targetId) {
    throw new Error(
      'No active scenario ID is available. Create or select a scenario before updating players or the ball.'
    );
  }

  const existing = await ScenarioService.getScenarioById(targetId, userId);

  const attackingPlayers = existing.attacking_team.players.map((p) => ({
    ...p,
    position: { ...p.position },
  }));
  const defendingPlayers = existing.defending_team.players.map((p) => ({
    ...p,
    position: { ...p.position },
  }));

  let updatedPlayersCount = 0;

  for (const upd of input.playerUpdates ?? []) {
    const roster = upd.team === 'attacking' ? attackingPlayers : defendingPlayers;
    const idx = findPlayerIndex(roster, upd.selector);
    if (idx === -1) continue;

    const current = roster[idx];
    const nextPosition =
      upd.changes.x !== undefined || upd.changes.y !== undefined
        ? clampPitchCoordinate(
            upd.changes.x ?? current.position.x,
            upd.changes.y ?? current.position.y
          )
        : current.position;

    const resolvedName = upd.changes.newName?.trim() || upd.changes.name?.trim() || current.name;
    const resolvedNumber = upd.changes.newJerseyNumber ?? upd.changes.number ?? current.number;

    roster[idx] = {
      ...current,
      name: resolvedName,
      number: resolvedNumber,
      role: upd.changes.role?.trim() || current.role,
      position: nextPosition,
    };
    updatedPlayersCount++;
  }

  const updatePayload: ScenarioUpdateInput = {};
  if ((input.playerUpdates?.length ?? 0) > 0) {
    updatePayload.attacking_team = {
      ...existing.attacking_team,
      players: attackingPlayers,
    };
    updatePayload.defending_team = {
      ...existing.defending_team,
      players: defendingPlayers,
    };
  }

  if (input.ballPosition) {
    const clampedBall = clampPitchCoordinate(input.ballPosition.x, input.ballPosition.y);
    updatePayload.ball_position = {
      x: clampedBall.x,
      y: clampedBall.y,
      z: input.ballPosition.z ?? existing.ball_position.z ?? 0,
      zone: input.ballPosition.zone?.trim() || get18Zone(clampedBall.x, clampedBall.y).name,
    };
  }

  if (Object.keys(updatePayload).length === 0) {
    throw new Error('No matching player updates or ball coordinates were provided.');
  }

  const updated = await ScenarioService.updateScenario(targetId, updatePayload, userId);

  return {
    ok: true,
    boardMutated: true,
    activeScenarioId: updated.id,
    updatedPlayersCount,
    ballPosition: updated.ball_position,
    scenario: updated,
  };
}

function findPlayerByTarget(
  attacking: Player[],
  defending: Player[],
  target: string | number
): { team: 'attacking' | 'defending'; index: number } | null {
  const raw = String(target).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const teams: Array<{ team: 'attacking' | 'defending'; roster: Player[] }> = [
    { team: 'attacking', roster: attacking },
    { team: 'defending', roster: defending },
  ];

  // 1. Exact case-insensitive player name
  for (const { team, roster } of teams) {
    const idx = roster.findIndex((p) => p.name.trim().toLowerCase() === lower);
    if (idx !== -1) return { team, index: idx };
  }

  // 2. Exact case-insensitive tactical role
  for (const { team, roster } of teams) {
    const idx = roster.findIndex((p) => p.role.trim().toLowerCase() === lower);
    if (idx !== -1) return { team, index: idx };
  }

  // 3. Exact jersey number
  if (typeof target === 'number' || /^\d+$/.test(raw)) {
    const num = Number(raw);
    for (const { team, roster } of teams) {
      const idx = roster.findIndex((p) => p.number === num);
      if (idx !== -1) return { team, index: idx };
    }
  }

  // 4. Case-insensitive partial name fallback
  for (const { team, roster } of teams) {
    const idx = roster.findIndex((p) => p.name.trim().toLowerCase().includes(lower));
    if (idx !== -1) return { team, index: idx };
  }

  return null;
}

/**
 * Pure helper renaming or renumbering a single player across either team strictly
 * scoped to `userId` without modifying player coordinates (`x`, `y`).
 */
export async function executeRenamePlayer(
  input: z.infer<typeof renamePlayerToolSchema>,
  userId: string,
  activeScenarioId: string | null
): Promise<{
  status: 'ok';
  scenarioId: string;
  updated: { team: 'attacking' | 'defending'; name: string; number: number };
  mutated: true;
}> {
  if (input.newName === undefined && input.newJerseyNumber === undefined) {
    throw new Error('Provide newName or newJerseyNumber to rename a player.');
  }

  const targetId = input.scenarioId || activeScenarioId;
  if (!targetId) {
    throw new Error(
      'No active scenario ID is available. Create or select a scenario before renaming a player.'
    );
  }

  const existing = await ScenarioService.getScenarioById(targetId, userId);

  const attackingPlayers = existing.attacking_team.players.map((p) => ({
    ...p,
    position: { ...p.position },
  }));
  const defendingPlayers = existing.defending_team.players.map((p) => ({
    ...p,
    position: { ...p.position },
  }));

  const match = findPlayerByTarget(attackingPlayers, defendingPlayers, input.target);
  if (!match) {
    throw new Error(`No player matching "${input.target}" was found in this scenario.`);
  }

  const roster = match.team === 'attacking' ? attackingPlayers : defendingPlayers;
  const current = roster[match.index];
  const nextName = input.newName?.trim() || current.name;
  const nextNumber = input.newJerseyNumber ?? current.number;

  // Preserve exact coordinates without any modification
  roster[match.index] = {
    ...current,
    name: nextName,
    number: nextNumber,
    position: { ...current.position },
  };

  const updatePayload: ScenarioUpdateInput =
    match.team === 'attacking'
      ? {
          attacking_team: {
            ...existing.attacking_team,
            players: attackingPlayers,
          },
        }
      : {
          defending_team: {
            ...existing.defending_team,
            players: defendingPlayers,
          },
        };

  const updated = await ScenarioService.updateScenario(targetId, updatePayload, userId);

  return {
    status: 'ok',
    scenarioId: updated.id,
    updated: {
      team: match.team,
      name: nextName,
      number: nextNumber,
    },
    mutated: true,
  };
}

/**
 * Pure helper renaming or updating metadata on an existing scenario strictly scoped to `userId`.
 */
export async function executeUpdateScenario(
  input: z.infer<typeof updateScenarioToolSchema>,
  userId: string,
  activeScenarioId: string | null
): Promise<{
  ok: true;
  boardMutated: true;
  activeScenarioId: string;
  scenario: ScenarioResponse;
}> {
  const targetId = input.scenarioId || activeScenarioId;
  if (!targetId) {
    throw new Error(
      'No active scenario ID is available. Create or select a scenario before updating board details.'
    );
  }

  const updatePayload: ScenarioUpdateInput = {};
  if (input.title !== undefined) {
    updatePayload.title = normalizeDbString(input.title, SCENARIO_TITLE_DB_MAX);
  }
  if (input.description !== undefined) {
    updatePayload.description = normalizeDbString(input.description, SCENARIO_DESCRIPTION_DB_MAX);
  }
  if (input.tactical_situation !== undefined) {
    updatePayload.tactical_situation = normalizeDbString(
      input.tactical_situation,
      SCENARIO_SITUATION_DB_MAX
    );
  }
  if (input.match_phase !== undefined) {
    updatePayload.match_phase = input.match_phase;
  }

  if (Object.keys(updatePayload).length === 0) {
    throw new Error('Provide at least one field (title, description, tactical_situation, or match_phase) to update.');
  }

  const updated = await ScenarioService.updateScenario(targetId, updatePayload, userId);

  return {
    ok: true,
    boardMutated: true,
    activeScenarioId: updated.id,
    scenario: updated,
  };
}

/**
 * Executes a scenario deletion ONLY after HITL interrupt confirmation has approved it.
 */
export async function executeDeleteScenarioAfterConfirmation(
  scenarioId: string,
  userId: string
): Promise<{
  ok: true;
  boardMutated: true;
  deletedScenarioId: string;
}> {
  await ScenarioService.deleteScenario(scenarioId, userId);
  return {
    ok: true,
    boardMutated: true,
    deletedScenarioId: scenarioId,
  };
}

/**
 * Pure helper running deterministic 105x68m geometry analysis on `targetScenarioId`
 * after verifying ownership (`userId`).
 */
export async function executeRunGeometryAnalysis(
  input: z.infer<typeof runGeometryAnalysisSchema>,
  userId: string,
  activeScenarioId: string | null
) {
  const targetId = input.scenarioId || activeScenarioId;
  if (!targetId) {
    throw new Error(
      'No active scenario ID is available. Create or select a scenario before running geometry analysis.'
    );
  }

  const scenario = await ScenarioService.getScenarioById(targetId, userId);
  const inspection = ScenarioTool.execute(scenario as unknown as Record<string, unknown>);
  const geometry = TacticalEngine.analyzeScenario(
    scenario as unknown as Record<string, unknown>
  );

  return {
    ok: true,
    activeScenarioId: scenario.id,
    scenarioTitle: scenario.title,
    inspectionSummary: inspection.summary,
    ballZone: inspection.ball_position.zone,
    geometry,
  };
}

/**
 * Pure helper creating a user-owned tactical preset with coordinates clamped to [1..104] x [1..67].
 */
export async function executeCreatePreset(
  input: z.infer<typeof createPresetToolSchema>,
  userId: string
): Promise<{
  ok: true;
  boardMutated: true;
  preset: PresetRecordDto;
}> {
  const created = await PresetService.createPreset(
    {
      name: input.name,
      formation: input.formation,
      description: input.description ?? null,
      side: input.side,
      players: input.players,
      ball_position: input.ball_position,
    },
    userId
  );

  return {
    ok: true,
    boardMutated: true,
    preset: created,
  };
}

/**
 * Pure helper updating/renaming a user-owned tactical preset after verifying `userId` ownership.
 */
export async function executeUpdatePreset(
  input: z.infer<typeof updatePresetToolSchema>,
  userId: string
): Promise<{
  ok: true;
  boardMutated: true;
  preset: PresetRecordDto;
}> {
  const updated = await PresetService.updatePreset(
    input.presetId,
    {
      name: input.name,
      formation: input.formation,
      description: input.description,
      players: input.players,
      ball_position: input.ball_position,
    },
    userId
  );

  return {
    ok: true,
    boardMutated: true,
    preset: updated,
  };
}

/**
 * Executes a preset deletion ONLY after HITL interrupt confirmation has approved it.
 */
export async function executeDeletePresetAfterConfirmation(
  presetId: string,
  userId: string
): Promise<{
  ok: true;
  boardMutated: true;
  deletedPresetId: string;
}> {
  await PresetService.deletePreset(presetId, userId);
  return {
    ok: true,
    boardMutated: true,
    deletedPresetId: presetId,
  };
}

/**
 * Creates the four Zod-validated LangChain tools bound strictly to the authenticated `userId`
 * and current `activeScenarioId` context.
 */
export function createTacticalAgentTools(context: AgentToolContext) {
  const searchTacticalRagTool = tool(
    async (input) => {
      try {
        const matches = await KnowledgeService.semanticSearchChunks(db, input.query, {
          topic: input.topic,
          topK: input.topK ?? 4,
          minSimilarity: 0.2,
        });

        return JSON.stringify({
          ok: true,
          resultsCount: matches.length,
          results: matches.map((m) => ({
            title: m.documentTitle,
            topic: m.topic,
            author: m.author ?? 'TacticalLens Library',
            publication: m.publication ?? null,
            similarity: Number(m.score.toFixed(3)),
            excerpt: m.chunk.content,
          })),
        });
      } catch (err) {
        logger.warn(`search_tactical_rag failed: ${(err as Error).message}`);
        return JSON.stringify({
          ok: false,
          resultsCount: 0,
          results: [],
          error: 'Knowledge base query unavailable; answer using established tactical theory.',
        });
      }
    },
    {
      name: 'search_tactical_rag',
      description: 'Search football tactical theory and coaching doctrine.',
      schema: searchRagSchema,
    }
  );

  const createScenarioTool = tool(
    async (input) => {
      try {
        const result = await executeCreateScenario(input, context.userId);
        return JSON.stringify({
          status: 'ok',
          id: result.activeScenarioId,
          title: result.scenario.title,
          mutated: true,
        });
      } catch (err) {
        return JSON.stringify({
          status: 'error',
          mutated: false,
          error: (err as Error).message,
        });
      }
    },
    {
      name: 'create_scenario',
      description: 'Create and save a 105x68m tactical scenario.',
      schema: createScenarioToolSchema,
    }
  );

  const updateScenarioTool = tool(
    async (input) => {
      try {
        const result = await executeUpdateScenario(
          input,
          context.userId,
          context.getActiveScenarioId()
        );
        return JSON.stringify({
          status: 'ok',
          id: result.activeScenarioId,
          title: result.scenario.title,
          mutated: true,
        });
      } catch (err) {
        return JSON.stringify({
          status: 'error',
          mutated: false,
          error: (err as Error).message,
        });
      }
    },
    {
      name: 'update_scenario',
      description: 'Update scenario title, description, situation, or phase.',
      schema: updateScenarioToolSchema,
    }
  );

  const deleteScenarioTool = tool(
    async () => {
      // Deletion is strictly routed through confirm_destructive_node (HITL interrupt)
      // and must never execute directly from ToolNode.
      return JSON.stringify({
        status: 'error',
        mutated: false,
        error: 'Human confirmation required before deleting a scenario.',
      });
    },
    {
      name: 'delete_scenario',
      description: 'Delete a user scenario after human confirmation.',
      schema: deleteScenarioToolSchema,
    }
  );

  const updatePlayersAndBallTool = tool(
    async (input) => {
      try {
        const result = await executeUpdatePlayersAndBall(
          input,
          context.userId,
          context.getActiveScenarioId()
        );
        return JSON.stringify({
          status: 'ok',
          id: result.activeScenarioId,
          title: result.scenario.title,
          updatedPlayers: result.updatedPlayersCount,
          mutated: true,
        });
      } catch (err) {
        return JSON.stringify({
          status: 'error',
          mutated: false,
          error: (err as Error).message,
        });
      }
    },
    {
      name: 'update_players_and_ball',
      description: 'Move, rename, renumber players or move ball.',
      schema: updatePlayersAndBallSchema,
    }
  );

  const runGeometryAnalysisTool = tool(
    async (input) => {
      try {
        const result = await executeRunGeometryAnalysis(
          input,
          context.userId,
          context.getActiveScenarioId()
        );
        return JSON.stringify(result);
      } catch (err) {
        return JSON.stringify({
          status: 'error',
          error: (err as Error).message,
        });
      }
    },
    {
      name: 'run_geometry_analysis',
      description: 'Compute deterministic 105x68m geometry and passing lanes.',
      schema: runGeometryAnalysisSchema,
    }
  );

  const createPresetTool = tool(
    async (input) => {
      try {
        const result = await executeCreatePreset(input, context.userId);
        return JSON.stringify({
          status: 'ok',
          id: result.preset.id,
          title: result.preset.name,
          mutated: true,
        });
      } catch (err) {
        return JSON.stringify({
          status: 'error',
          mutated: false,
          error: (err as Error).message,
        });
      }
    },
    {
      name: 'create_preset',
      description: 'Save a reusable user 105x68m tactical preset.',
      schema: createPresetToolSchema,
    }
  );

  const updatePresetTool = tool(
    async (input) => {
      try {
        const result = await executeUpdatePreset(input, context.userId);
        return JSON.stringify({
          status: 'ok',
          id: result.preset.id,
          title: result.preset.name,
          mutated: true,
        });
      } catch (err) {
        return JSON.stringify({
          status: 'error',
          mutated: false,
          error: (err as Error).message,
        });
      }
    },
    {
      name: 'update_preset',
      description: 'Rename or update a user tactical preset.',
      schema: updatePresetToolSchema,
    }
  );

  const deletePresetTool = tool(
    async () => {
      // Deletion is strictly routed through confirm_destructive_node (HITL interrupt)
      // and must never execute directly from ToolNode.
      return JSON.stringify({
        status: 'error',
        mutated: false,
        error: 'Human confirmation required before deleting a preset.',
      });
    },
    {
      name: 'delete_preset',
      description: 'Delete a user preset after human confirmation.',
      schema: deletePresetToolSchema,
    }
  );

  const renamePlayerTool = tool(
    async (input) => {
      try {
        const result = await executeRenamePlayer(
          input,
          context.userId,
          context.getActiveScenarioId()
        );
        return JSON.stringify(result);
      } catch (err) {
        return JSON.stringify({
          status: 'error',
          mutated: false,
          error: (err as Error).message,
        });
      }
    },
    {
      name: 'rename_player',
      description: 'Rename or renumber a player without moving them.',
      schema: renamePlayerToolSchema,
    }
  );

  return [
    searchTacticalRagTool,
    createScenarioTool,
    updateScenarioTool,
    deleteScenarioTool,
    renamePlayerTool,
    updatePlayersAndBallTool,
    runGeometryAnalysisTool,
    createPresetTool,
    updatePresetTool,
    deletePresetTool,
  ];
}
