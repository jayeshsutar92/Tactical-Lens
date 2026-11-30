import crypto from 'crypto';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { db, scenarios, type ScenarioRecord } from '../db/index.js';
import type {
  ScenarioCreateInput,
  ScenarioQueryInput,
  ScenarioResponse,
  ScenarioSummaryResponse,
  ScenarioUpdateInput,
} from '../schemas/scenario.js';
import { EntityNotFoundError, ForbiddenError } from '../utils/errors.js';

export class ScenarioService {
  /**
   * Retrieves paginated scenarios summary list with optional filtering and user scoping.
   */
  public static async getScenarios(
    query: ScenarioQueryInput,
    userId?: string
  ): Promise<ScenarioSummaryResponse[]> {
    const { match_phase, is_prepared, skip = 0, limit = 20 } = query;

    const conditions = [];
    if (match_phase) {
      conditions.push(eq(scenarios.match_phase, match_phase));
    }
    if (is_prepared !== undefined) {
      conditions.push(eq(scenarios.is_prepared, is_prepared));
      if (is_prepared === false && userId) {
        conditions.push(or(eq(scenarios.user_id, userId), isNull(scenarios.user_id)));
      }
    } else {
      if (userId) {
        conditions.push(
          or(
            eq(scenarios.is_prepared, true),
            isNull(scenarios.user_id),
            eq(scenarios.user_id, userId)
          )
        );
      } else {
        conditions.push(or(eq(scenarios.is_prepared, true), isNull(scenarios.user_id)));
      }
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const rows = await db
      .select({
        id: scenarios.id,
        title: scenarios.title,
        match_phase: scenarios.match_phase,
        tactical_situation: scenarios.tactical_situation,
        is_prepared: scenarios.is_prepared,
        status: scenarios.status,
        created_at: scenarios.created_at,
        updated_at: scenarios.updated_at,
      })
      .from(scenarios)
      .where(whereClause)
      .orderBy(desc(scenarios.created_at))
      .offset(skip)
      .limit(limit);

    return rows;
  }

  /**
   * Retrieves single scenario details by UUID with access validation.
   */
  public static async getScenarioById(id: string, userId?: string): Promise<ScenarioResponse> {
    const rows = await db
      .select()
      .from(scenarios)
      .where(eq(scenarios.id, id))
      .limit(1);

    const scenario = rows[0];
    if (!scenario) {
      throw new EntityNotFoundError('Scenario', id);
    }

    if (!scenario.is_prepared && scenario.user_id && scenario.user_id !== userId) {
      throw new ForbiddenError('You do not have permission to view this scenario.');
    }

    return scenario as unknown as ScenarioResponse;
  }

  /**
   * Creates a new custom tactical scenario scoped to user if authenticated.
   */
  public static async createScenario(
    input: ScenarioCreateInput,
    userId?: string
  ): Promise<ScenarioResponse> {
    const now = new Date().toISOString();
    const rows = await db
      .insert(scenarios)
      .values({
        id: crypto.randomUUID(),
        user_id: userId ?? null,
        title: input.title,
        description: input.description ?? null,
        match_phase: input.match_phase,
        tactical_situation: input.tactical_situation,
        attacking_team: input.attacking_team,
        defending_team: input.defending_team,
        ball_position: input.ball_position,
        match_context: input.match_context ?? null,
        is_prepared: false,
        status: 'active',
        created_at: now,
        updated_at: now,
      })
      .returning();

    return rows[0] as unknown as ScenarioResponse;
  }

  /**
   * Updates an existing tactical scenario with ownership check.
   */
  public static async updateScenario(
    id: string,
    input: ScenarioUpdateInput,
    userId?: string
  ): Promise<ScenarioResponse> {
    const existing = await db
      .select({
        id: scenarios.id,
        user_id: scenarios.user_id,
        is_prepared: scenarios.is_prepared,
      })
      .from(scenarios)
      .where(eq(scenarios.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new EntityNotFoundError('Scenario', id);
    }

    const current = existing[0];
    if (current.is_prepared) {
      throw new ForbiddenError('Prepared match scenarios are read-only and cannot be modified.');
    }

    if (current.user_id && userId && current.user_id !== userId) {
      throw new ForbiddenError('You do not have permission to modify this scenario.');
    }

    const updateValues: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (input.title !== undefined) updateValues.title = input.title;
    if (input.description !== undefined) updateValues.description = input.description;
    if (input.match_phase !== undefined) updateValues.match_phase = input.match_phase;
    if (input.tactical_situation !== undefined) updateValues.tactical_situation = input.tactical_situation;
    if (input.attacking_team !== undefined) updateValues.attacking_team = input.attacking_team;
    if (input.defending_team !== undefined) updateValues.defending_team = input.defending_team;
    if (input.ball_position !== undefined) updateValues.ball_position = input.ball_position;
    if (input.match_context !== undefined) updateValues.match_context = input.match_context;

    const rows = await db
      .update(scenarios)
      .set(updateValues)
      .where(eq(scenarios.id, id))
      .returning();

    return rows[0] as unknown as ScenarioResponse;
  }

  /**
   * Deletes a scenario by UUID with ownership check.
   */
  public static async deleteScenario(id: string, userId?: string): Promise<void> {
    const existing = await db
      .select({
        id: scenarios.id,
        user_id: scenarios.user_id,
        is_prepared: scenarios.is_prepared,
      })
      .from(scenarios)
      .where(eq(scenarios.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new EntityNotFoundError('Scenario', id);
    }

    const current = existing[0];
    if (current.is_prepared) {
      throw new ForbiddenError('Prepared match scenarios are read-only and cannot be deleted.');
    }

    if (current.user_id && userId && current.user_id !== userId) {
      throw new ForbiddenError('You do not have permission to delete this scenario.');
    }

    await db.delete(scenarios).where(eq(scenarios.id, id));
  }

  /**
   * Total scenarios count helper.
   */
  public static async countScenarios(): Promise<number> {
    const res = await db.select({ count: sql<number>`count(*)` }).from(scenarios);
    return Number(res[0]?.count ?? 0);
  }
}
