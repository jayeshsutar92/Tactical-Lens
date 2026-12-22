import { AIMessage, type BaseMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import { eq, inArray } from 'drizzle-orm';
import {
  type AgentModelLike,
  buildAgentSystemPrompt,
  createDefaultGroqModel,
  evaluateFootballDomain,
  resumeTacticalAgentTurn,
  runTacticalAgentTurn,
  trimAgentMessages,
} from '../src/agent/graph.js';
import { config } from '../src/config/env.js';
import {
  createScenarioToolSchema,
  createTacticalAgentTools,
  executeCreatePreset,
  executeCreateScenario,
  executeRenamePlayer,
  executeRunGeometryAnalysis,
  executeUpdatePlayersAndBall,
  executeUpdatePreset,
  executeUpdateScenario,
} from '../src/agent/tools.js';
import { createApp } from '../src/app.js';
import { clampPitchCoordinate } from '../src/data/formations.js';
import { db, scenarios, tacticalPresets, users } from '../src/db/index.js';
import { aiComputeLimiter, authRateLimiter, globalApiLimiter } from '../src/middleware/rateLimiters.js';
import { PresetService } from '../src/services/presetService.js';
import { generateAccessToken, hashPassword } from '../src/utils/auth.js';
import { ForbiddenError } from '../src/utils/errors.js';

describe('LangGraph Tactical Agent, Football Guardrail & Scenario Tools', () => {
  let server: Server;
  let baseUrl: string;
  let csrfToken = '';

  const stamp = Date.now();
  let userAId = '';
  let userAToken = '';
  let userBId = '';
  let userBToken = '';
  const createdScenarioIds: string[] = [];
  const createdPresetIds: string[] = [];

  beforeAll(async () => {
    const passwordHash = await hashPassword('AgentSuite@2026!');

    const [userA] = await db
      .insert(users)
      .values({
        email: `agent_owner_a_${stamp}@tacticallens.io`,
        password_hash: passwordHash,
        name: 'Agent Owner A',
        role: 'user',
      })
      .returning();
    userAId = userA.id;
    userAToken = generateAccessToken({
      userId: userA.id,
      email: userA.email,
      role: userA.role,
    });

    const [userB] = await db
      .insert(users)
      .values({
        email: `agent_other_b_${stamp}@tacticallens.io`,
        password_hash: passwordHash,
        name: 'Agent Other B',
        role: 'user',
      })
      .returning();
    userBId = userB.id;
    userBToken = generateAccessToken({
      userId: userB.id,
      email: userB.email,
      role: userB.role,
    });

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

    authRateLimiter.resetKey('127.0.0.1');
    globalApiLimiter.resetKey('127.0.0.1');
    aiComputeLimiter.resetKey('127.0.0.1');

    const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf-token`);
    const csrfData = (await csrfRes.json()) as { csrfToken: string };
    csrfToken = csrfData.csrfToken;
  });

  afterAll(async () => {
    if (createdPresetIds.length > 0) {
      await db.delete(tacticalPresets).where(inArray(tacticalPresets.id, createdPresetIds));
    }
    if (createdScenarioIds.length > 0) {
      await db.delete(scenarios).where(inArray(scenarios.id, createdScenarioIds));
    }
    const userIds = [userAId, userBId].filter(Boolean);
    if (userIds.length > 0) {
      await db.delete(users).where(inArray(users.id, userIds));
    }

    authRateLimiter.resetKey('127.0.0.1');
    globalApiLimiter.resetKey('127.0.0.1');
    aiComputeLimiter.resetKey('127.0.0.1');

    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects off-topic non-football queries cleanly at guardrail_node with zero tool invocations', async () => {
    expect(evaluateFootballDomain('Explain cricket leg-spin bowling and IPL field placements')).toBe(false);
    expect(evaluateFootballDomain('Write a Python binary search algorithm')).toBe(false);
    expect(evaluateFootballDomain('Set up a 4-3-3 high press against 4-2-3-1')).toBe(true);

    const mockInvoke = vi.fn(async () => new AIMessage('Should never be called'));
    const mockModel: AgentModelLike = {
      bindTools: () => ({ invoke: mockInvoke }),
      invoke: mockInvoke,
    };

    const result = await runTacticalAgentTurn(
      {
        message: 'How do I bowl a googly in cricket?',
        userId: userAId,
        activeScenarioId: null,
      },
      { model: mockModel }
    );

    expect(result.domainAllowed).toBe(false);
    expect(result.boardMutated).toBe(false);
    expect(result.toolsUsed).toEqual([]);
    expect(result.reply.toLowerCase()).toContain('football');
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('clamps player and ball coordinates strictly within [1..104] x [1..67] on create and update', async () => {
    expect(clampPitchCoordinate(-25, 999)).toEqual({ x: 1, y: 67 });
    expect(clampPitchCoordinate(150, -5)).toEqual({ x: 104, y: 1 });

    const created = await executeCreateScenario(
      {
        title: 'Clamping & Preset Test 4-3-3 vs 4-2-3-1',
        match_phase: 'high_press',
        tactical_situation: 'Pressing high build-up near the box',
        attacking_team: {
          name: 'Attacking Test FC',
          formation: '4-3-3',
          playerOverrides: [
            {
              matchRole: 'CF',
              name: 'OutOfBounds Striker',
              x: 200,
              y: -30,
            },
          ],
        },
        defending_team: {
          name: 'Defending Test FC',
          formation: '4-2-3-1',
        },
        ball_position: {
          x: -50,
          y: 120,
        },
      },
      userAId
    );

    createdScenarioIds.push(created.activeScenarioId);

    const cfPlayer = created.scenario.attacking_team.players.find((p) => p.role === 'CF');
    expect(cfPlayer).toBeDefined();
    expect(cfPlayer?.name).toBe('OutOfBounds Striker');
    expect(cfPlayer?.position.x).toBe(104);
    expect(cfPlayer?.position.y).toBe(1);
    expect(created.scenario.ball_position.x).toBe(1);
    expect(created.scenario.ball_position.y).toBe(67);

    const updated = await executeUpdatePlayersAndBall(
      {
        playerUpdates: [
          {
            team: 'attacking',
            selector: { number: 9 },
            changes: { x: -10, y: 80 },
          },
        ],
        ballPosition: { x: 120, y: -4 },
      },
      userAId,
      created.activeScenarioId
    );

    const updatedNine = updated.scenario.attacking_team.players.find((p) => p.number === 9);
    expect(updatedNine?.position).toEqual({ x: 1, y: 67 });
    expect(updated.ballPosition.x).toBe(104);
    expect(updated.ballPosition.y).toBe(1);
  });

  it('enforces strict user ownership (userId) on update_players_and_ball and geometry analysis', async () => {
    const owned = await executeCreateScenario(
      {
        title: 'User A Ownership Guard Test',
        match_phase: 'low_block',
        tactical_situation: '5-4-1 central block screening',
        attacking_team: { name: 'User A Attack', formation: '3-2-4-1' },
        defending_team: { name: 'User A Block', formation: '5-4-1' },
      },
      userAId
    );
    createdScenarioIds.push(owned.activeScenarioId);

    await expect(
      executeUpdatePlayersAndBall(
        {
          scenarioId: owned.activeScenarioId,
          ballPosition: { x: 50, y: 34 },
        },
        userBId,
        owned.activeScenarioId
      )
    ).rejects.toThrow(ForbiddenError);

    await expect(
      executeRunGeometryAnalysis(
        { scenarioId: owned.activeScenarioId },
        userBId,
        owned.activeScenarioId
      )
    ).rejects.toThrow(ForbiddenError);

    // Confirm User A scenario remains untouched
    const [row] = await db
      .select()
      .from(scenarios)
      .where(eq(scenarios.id, owned.activeScenarioId))
      .limit(1);
    expect((row.ball_position as { x: number; y: number }).x).toBe(52.5);
  });

  it('routes valid football prompts through router_agent -> tools -> router_agent and mutates board cleanly', async () => {
    let callStep = 0;
    const mockInvoke = vi.fn(async () => {
      callStep++;
      if (callStep === 1) {
        return new AIMessage({
          content: '',
          tool_calls: [
            {
              id: 'call_create_1',
              name: 'create_scenario',
              args: {
                title: 'LangGraph Agent 4-3-3 Press Setup',
                match_phase: 'high_press',
                tactical_situation: 'Goal kick high press trap',
                attacking_team: { name: 'Build-up XI', formation: '4-2-3-1' },
                defending_team: { name: 'Pressing XI', formation: '4-3-3' },
                ball_position: { x: 18, y: 45 },
              },
            },
          ],
        });
      }
      if (callStep === 2) {
        return new AIMessage({
          content: '',
          tool_calls: [
            {
              id: 'call_geom_1',
              name: 'run_geometry_analysis',
              args: {},
            },
          ],
        });
      }
      return new AIMessage(
        'Created your 4-3-3 pressing setup against 4-2-3-1 and ran deterministic geometry verification.'
      );
    });

    const mockModel: AgentModelLike = {
      bindTools: () => ({ invoke: mockInvoke }),
      invoke: mockInvoke,
    };

    const result = await runTacticalAgentTurn(
      {
        message: 'Create a 4-3-3 high press against a 4-2-3-1 build-up and analyze the spacing.',
        userId: userAId,
        activeScenarioId: null,
      },
      { model: mockModel }
    );

    if (result.activeScenarioId) {
      createdScenarioIds.push(result.activeScenarioId);
    }

    expect(result.domainAllowed).toBe(true);
    expect(result.boardMutated).toBe(true);
    expect(result.activeScenarioId).toBeTruthy();
    expect(result.toolsUsed).toEqual(['create_scenario', 'run_geometry_analysis']);
    expect(result.reply).toContain('4-3-3');
    expect(mockInvoke).toHaveBeenCalledTimes(3);
  });

  it('enforces auth, CSRF, .strict() validation, and off-topic gating on POST /api/v1/agent/chat', async () => {
    // 1. Missing CSRF fails with 403
    const noCsrfRes = await fetch(`${baseUrl}/api/v1/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
      },
      body: JSON.stringify({ message: 'Explain 4-3-3 pressing' }),
    });
    expect(noCsrfRes.status).toBe(403);

    // 2. Missing auth fails with 401
    const noAuthRes = await fetch(`${baseUrl}/api/v1/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ message: 'Explain 4-3-3 pressing' }),
    });
    expect(noAuthRes.status).toBe(401);

    // 3. Unexpected property fails .strict() Zod validation with 422
    const strictFailRes = await fetch(`${baseUrl}/api/v1/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        message: 'Explain 4-3-3 pressing',
        userId: userBId,
      }),
    });
    expect(strictFailRes.status).toBe(422);

    // 4. Off-topic query succeeds cleanly at guardrail without hitting Groq
    const offTopicRes = await fetch(`${baseUrl}/api/v1/agent/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        message: 'What is a googly in cricket?',
      }),
    });
    expect(offTopicRes.status).toBe(200);
    const data = (await offTopicRes.json()) as {
      domainAllowed: boolean;
      boardMutated: boolean;
      toolsUsed: string[];
      activeScenarioId: string | null;
      reply: string;
    };
    expect(data.domainAllowed).toBe(false);
    expect(data.boardMutated).toBe(false);
    expect(data.toolsUsed).toEqual([]);
    expect(data.activeScenarioId).toBeNull();
    expect(data.reply.toLowerCase()).toContain('football');
  });

  it('enforces userId ownership and coordinate clamping on create_preset and update_preset', async () => {
    const created = await executeCreatePreset(
      {
        name: 'Klopp 4-3-3 Press Trap',
        formation: '4-3-3',
        side: 'attacking',
        ball_position: { x: 140, y: -15 },
      },
      userAId
    );
    createdPresetIds.push(created.preset.id);

    expect(created.preset.user_id).toBe(userAId);
    expect(created.preset.ball_position.x).toBe(104);
    expect(created.preset.ball_position.y).toBe(1);

    const renamed = await executeUpdatePreset(
      {
        presetId: created.preset.id,
        name: 'Liverpool 4-3-3 Touchline Trap',
      },
      userAId
    );
    expect(renamed.preset.name).toBe('Liverpool 4-3-3 Touchline Trap');

    await expect(
      executeUpdatePreset(
        {
          presetId: created.preset.id,
          name: 'Hijacked Preset',
        },
        userBId
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it('pauses delete_preset via HITL interrupt(), supports cancel ({confirmed:false}), and deletes on {confirmed:true}', async () => {
    const presetA = await PresetService.createPreset(
      {
        name: 'Simeone 5-4-1 Bunker',
        formation: '5-4-1',
        side: 'defending',
      },
      userAId
    );
    createdPresetIds.push(presetA.id);

    const deletePromptModel: AgentModelLike = {
      bindTools: () => ({
        invoke: async () =>
          new AIMessage({
            content: '',
            tool_calls: [
              {
                id: 'call_delete_preset_1',
                name: 'delete_preset',
                args: { presetId: presetA.id },
              },
            ],
          }),
      }),
      invoke: async () => new AIMessage('Unexpected direct invocation'),
    };

    // 1. Trigger delete_preset -> pauses at confirm_destructive_node via interrupt()
    const cancelThreadId = `hitl-cancel-${Date.now()}`;
    const pausedTurn = await runTacticalAgentTurn(
      {
        message: `Delete my preset ${presetA.id}`,
        userId: userAId,
        threadId: cancelThreadId,
      },
      { model: deletePromptModel }
    );

    expect(pausedTurn.status).toBe('needs_confirmation');
    expect(pausedTurn.threadId).toBe(cancelThreadId);
    expect(pausedTurn.confirmationPayload).toEqual({
      action: 'delete_preset',
      presetId: presetA.id,
      presetName: 'Simeone 5-4-1 Bunker',
    });

    // Preset MUST still exist in PostgreSQL while paused
    const stillExistsWhilePaused = await PresetService.getPresetById(presetA.id, userAId);
    expect(stillExistsWhilePaused.id).toBe(presetA.id);

    // 2. Cross-user resume attempt via HTTP /api/v1/agent/chat/resume fails with 403 Forbidden
    const crossUserResumeRes = await fetch(`${baseUrl}/api/v1/agent/chat/resume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userBToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        threadId: cancelThreadId,
        confirmed: true,
      }),
    });
    expect(crossUserResumeRes.status).toBe(403);

    // 3. Resume with confirmed: false via HTTP /api/v1/agent/chat/resume cancels safely
    const cancelResumeRes = await fetch(`${baseUrl}/api/v1/agent/chat/resume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        threadId: cancelThreadId,
        confirmed: false,
      }),
    });
    expect(cancelResumeRes.status).toBe(200);
    const cancelData = (await cancelResumeRes.json()) as {
      status: string;
      boardMutated: boolean;
      toolsUsed: string[];
      reply: string;
    };
    expect(cancelData.status).toBe('completed');
    expect(cancelData.boardMutated).toBe(false);
    expect(cancelData.toolsUsed).not.toContain('delete_preset');
    expect(cancelData.reply.toLowerCase()).toContain('cancelled');

    // Preset MUST still exist after cancellation
    const keptPreset = await PresetService.getPresetById(presetA.id, userAId);
    expect(keptPreset.name).toBe('Simeone 5-4-1 Bunker');

    // 4. Pause again and resume with confirmed: true -> deletes only User A's preset
    const confirmThreadId = `hitl-confirm-${Date.now()}`;
    const secondPause = await runTacticalAgentTurn(
      {
        message: `Delete my preset ${presetA.id}`,
        userId: userAId,
        threadId: confirmThreadId,
      },
      { model: deletePromptModel }
    );
    expect(secondPause.status).toBe('needs_confirmation');

    const confirmedTurn = await resumeTacticalAgentTurn({
      threadId: confirmThreadId,
      confirmed: true,
      userId: userAId,
    });
    expect(confirmedTurn.status).toBe('completed');
    expect(confirmedTurn.boardMutated).toBe(true);
    expect(confirmedTurn.toolsUsed).toContain('delete_preset');
    expect(confirmedTurn.reply).toContain('Simeone 5-4-1 Bunker');

    const [deletedCheck] = await db
      .select()
      .from(tacticalPresets)
      .where(eq(tacticalPresets.id, presetA.id))
      .limit(1);
    expect(deletedCheck).toBeUndefined();

    // 5. Strict Zod schema check on /api/v1/agent/chat/resume rejects unknown keys
    const invalidResumeRes = await fetch(`${baseUrl}/api/v1/agent/chat/resume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        threadId: confirmThreadId,
        confirmed: true,
        userId: userBId,
      }),
    });
    expect(invalidResumeRes.status).toBe(422);
  });

  it('accepts a 115-character tactical_situation in create_scenario schema and truncates safely to DB limits', async () => {
    const longSituation =
      'High press 4-3-3 trap forcing the opponent right centre-back toward the sideline while double pivoting Zone 14 lanes';
    expect(longSituation.length).toBeGreaterThanOrEqual(115);

    const parsed = createScenarioToolSchema.parse({
      title: 'Long Tactical Situation Resilience Scenario',
      match_phase: 'high_press',
      tactical_situation: longSituation,
      attacking_team: { name: 'Build-up XI', formation: '4-2-3-1' },
      defending_team: { name: 'Pressing XI', formation: '4-3-3' },
    });
    expect(parsed.tactical_situation).toBe(longSituation);

    const created = await executeCreateScenario(parsed, userAId);
    createdScenarioIds.push(created.activeScenarioId);

    expect(created.scenario.tactical_situation.length).toBeLessThanOrEqual(100);
    expect(created.scenario.tactical_situation.endsWith('...')).toBe(true);
  });

  it('handles 400 tool_use_failed with a single corrective retry and handles 429 rate limits gracefully', async () => {
    // 1. Recover after single corrective retry
    let attempt = 0;
    const retryRecoverModel: AgentModelLike = {
      bindTools: () => ({
        invoke: async () => {
          attempt++;
          if (attempt === 1) {
            throw Object.assign(new Error('400 tool_use_failed: tool call validation failed'), {
              status: 400,
              code: 'tool_use_failed',
            });
          }
          return new AIMessage('Recovered after concise retry.');
        },
      }),
      invoke: async () => new AIMessage('Fallback'),
    };

    const recovered = await runTacticalAgentTurn(
      {
        message: 'Create a 4-3-3 high press scenario',
        userId: userAId,
      },
      { model: retryRecoverModel }
    );
    expect(attempt).toBe(2);
    expect(recovered.reply).toBe('Recovered after concise retry.');

    // 2. Clean user-facing message if corrective retry also fails (never crashes with unhandled error)
    let failCount = 0;
    const doubleFailModel: AgentModelLike = {
      bindTools: () => ({
        invoke: async () => {
          failCount++;
          throw Object.assign(new Error('tool_use_failed: parameters did not match schema'), {
            status: 400,
          });
        },
      }),
      invoke: async () => new AIMessage('Fallback'),
    };

    const softFail = await runTacticalAgentTurn(
      {
        message: 'Create a 4-3-3 high press scenario',
        userId: userAId,
      },
      { model: doubleFailModel }
    );
    expect(failCount).toBe(2);
    expect(softFail.reply.toLowerCase()).toContain('shorter scenario description');

    // 3. 429 rate-limit does NOT spam retries and surfaces retry-after wait hint cleanly
    let rateCalls = 0;
    const rateLimitModel: AgentModelLike = {
      bindTools: () => ({
        invoke: async () => {
          rateCalls++;
          throw Object.assign(new Error('429 Too Many Requests: Rate limit reached. Please try again in 12s'), {
            status: 429,
          });
        },
      }),
      invoke: async () => new AIMessage('Fallback'),
    };

    const rateLimited = await runTacticalAgentTurn(
      {
        message: 'Explain 4-2-3-1 double pivot pressing',
        userId: userAId,
      },
      { model: rateLimitModel }
    );
    expect(rateCalls).toBe(1);
    expect(rateLimited.reply).toContain('12s');
  });

  it('supports update_scenario board renaming with userId ownership enforcement', async () => {
    const board = await executeCreateScenario(
      {
        title: 'Original Board Title',
        match_phase: 'mid_block',
        tactical_situation: 'Initial mid-block setup',
        attacking_team: { name: 'Build-up XI', formation: '4-3-3' },
        defending_team: { name: 'Block XI', formation: '4-4-2' },
      },
      userAId
    );
    createdScenarioIds.push(board.activeScenarioId);

    const updated = await executeUpdateScenario(
      {
        title: 'Arsenal 4-4-2 Mid-Block Trap',
        match_phase: 'high_press',
        tactical_situation:
          'Aggressive 4-4-2 high press trap funneling opponent centre-back passes straight toward the touchline corridor',
      },
      userAId,
      board.activeScenarioId
    );
    expect(updated.boardMutated).toBe(true);
    expect(updated.scenario.title).toBe('Arsenal 4-4-2 Mid-Block Trap');
    expect(updated.scenario.match_phase).toBe('high_press');
    expect(updated.scenario.tactical_situation.length).toBeLessThanOrEqual(100);

    await expect(
      executeUpdateScenario(
        {
          scenarioId: board.activeScenarioId,
          title: 'Unauthorized Rename',
        },
        userBId,
        board.activeScenarioId
      )
    ).rejects.toThrow(ForbiddenError);
  });

  it('renames a player and updates jersey number via newName/newJerseyNumber without mutating unmentioned coordinates', async () => {
    const board = await executeCreateScenario(
      {
        title: 'Player Rename Board',
        match_phase: 'high_press',
        tactical_situation: 'Testing player renaming and jersey reassignment',
        attacking_team: { name: 'Home XI', formation: '4-3-3' },
        defending_team: { name: 'Away XI', formation: '4-2-3-1' },
      },
      userAId
    );
    createdScenarioIds.push(board.activeScenarioId);

    const originalForward = board.scenario.attacking_team.players.find((p) => p.role === 'CF')!;
    const originalPosition = { ...originalForward.position };

    const renamed = await executeUpdatePlayersAndBall(
      {
        playerUpdates: [
          {
            team: 'attacking',
            selector: { name: 'center forward' },
            changes: {
              newName: 'Erling Haaland',
              newJerseyNumber: 9,
            },
          },
          {
            team: 'defending',
            selector: { role: 'am' },
            changes: {
              newName: 'Martin Odegaard',
              newJerseyNumber: 8,
            },
          },
        ],
      },
      userAId,
      board.activeScenarioId
    );

    expect(renamed.updatedPlayersCount).toBe(2);
    const updatedForward = renamed.scenario.attacking_team.players.find(
      (p) => p.id === originalForward.id
    )!;
    expect(updatedForward.name).toBe('Erling Haaland');
    expect(updatedForward.number).toBe(9);
    expect(updatedForward.position).toEqual(originalPosition);

    const updatedAm = renamed.scenario.defending_team.players.find((p) => p.role === 'AM')!;
    expect(updatedAm.name).toBe('Martin Odegaard');
    expect(updatedAm.number).toBe(8);
  });

  it('pauses delete_scenario via HITL interrupt(), keeps board on cancel, and deletes active board on confirm', async () => {
    const board = await executeCreateScenario(
      {
        title: 'Board Scheduled For Deletion',
        match_phase: 'low_block',
        tactical_situation: '5-4-1 defensive block scenario',
        attacking_team: { name: 'Attackers XI', formation: '3-2-4-1' },
        defending_team: { name: 'Defenders XI', formation: '5-4-1' },
      },
      userAId
    );
    createdScenarioIds.push(board.activeScenarioId);

    const deleteBoardModel: AgentModelLike = {
      bindTools: () => ({
        invoke: async () =>
          new AIMessage({
            content: '',
            tool_calls: [
              {
                id: 'call_delete_scenario_1',
                name: 'delete_scenario',
                args: {},
              },
            ],
          }),
      }),
      invoke: async () => new AIMessage('Fallback'),
    };

    // 1. Pauses via interrupt() before deleting
    const cancelThread = `hitl-scenario-cancel-${Date.now()}`;
    const pausedTurn = await runTacticalAgentTurn(
      {
        message: 'Delete this board',
        userId: userAId,
        activeScenarioId: board.activeScenarioId,
        threadId: cancelThread,
      },
      { model: deleteBoardModel }
    );

    expect(pausedTurn.status).toBe('needs_confirmation');
    expect(pausedTurn.confirmationPayload).toEqual({
      action: 'delete_scenario',
      scenarioId: board.activeScenarioId,
      scenarioTitle: 'Board Scheduled For Deletion',
    });

    // Row still exists while paused
    const [existsPaused] = await db
      .select()
      .from(scenarios)
      .where(eq(scenarios.id, board.activeScenarioId))
      .limit(1);
    expect(existsPaused).toBeDefined();

    // 2. Resume with confirmed: false keeps board untouched
    const cancelRes = await fetch(`${baseUrl}/api/v1/agent/chat/resume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAToken}`,
        Cookie: `csrf_token=${csrfToken}`,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        threadId: cancelThread,
        confirmed: false,
      }),
    });
    expect(cancelRes.status).toBe(200);
    const cancelBody = (await cancelRes.json()) as {
      status: string;
      activeScenarioId: string | null;
      boardMutated: boolean;
      toolsUsed: string[];
      reply: string;
    };
    expect(cancelBody.status).toBe('completed');
    expect(cancelBody.boardMutated).toBe(false);
    expect(cancelBody.activeScenarioId).toBe(board.activeScenarioId);
    expect(cancelBody.toolsUsed).not.toContain('delete_scenario');
    expect(cancelBody.reply.toLowerCase()).toContain('cancelled');

    // 3. Cross-user attempt on User A's board is rejected without interrupt/delete
    const crossThread = `hitl-scenario-cross-${Date.now()}`;
    const crossResult = await runTacticalAgentTurn(
      {
        message: 'Delete this board',
        userId: userBId,
        activeScenarioId: board.activeScenarioId,
        threadId: crossThread,
      },
      { model: deleteBoardModel }
    );
    expect(crossResult.status).toBe('completed');
    expect(crossResult.boardMutated).toBe(false);

    // 4. Resume with confirmed: true deletes board, clears activeScenarioId, and records tool
    const confirmThread = `hitl-scenario-confirm-${Date.now()}`;
    const secondPause = await runTacticalAgentTurn(
      {
        message: 'Delete this active board',
        userId: userAId,
        activeScenarioId: board.activeScenarioId,
        threadId: confirmThread,
      },
      { model: deleteBoardModel }
    );
    expect(secondPause.status).toBe('needs_confirmation');

    const confirmedTurn = await resumeTacticalAgentTurn({
      threadId: confirmThread,
      confirmed: true,
      userId: userAId,
    });
    expect(confirmedTurn.status).toBe('completed');
    expect(confirmedTurn.boardMutated).toBe(true);
    expect(confirmedTurn.activeScenarioId).toBeNull();
    expect(confirmedTurn.toolsUsed).toContain('delete_scenario');
    expect(confirmedTurn.reply).toContain('Board Scheduled For Deletion');

    const [deletedCheck] = await db
      .select()
      .from(scenarios)
      .where(eq(scenarios.id, board.activeScenarioId))
      .limit(1);
    expect(deletedCheck).toBeUndefined();
  });

  it('allows casual greetings, formalities, and meta-questions without tools while blocking IPL cricket queries', async () => {
    const mockInvoke = vi.fn(async () => new AIMessage('Should not invoke LLM for pure greetings or off-topic blocks'));
    const mockModel: AgentModelLike = {
      bindTools: () => ({ invoke: mockInvoke }),
      invoke: mockInvoke,
    };

    const allowedOpeners = [
      'hi',
      'hello',
      'Hello there',
      'hey',
      'hey there',
      'hello ai',
      'good morning',
      'good afternoon',
      'good evening',
      'how are you?',
      'who are you?',
      'what can you do?',
      'thanks',
      'thank you',
      'ok',
      'got it',
      'bye',
      'goodbye',
    ];

    for (const msg of allowedOpeners) {
      const turn = await runTacticalAgentTurn(
        {
          message: msg,
          userId: userAId,
        },
        { model: mockModel }
      );
      expect(turn.domainAllowed).toBe(true);
      expect(turn.boardMutated).toBe(false);
      expect(turn.toolsUsed).toEqual([]);
      expect(turn.reply.length).toBeGreaterThan(10);
    }

    const iplBlocked = await runTacticalAgentTurn(
      {
        message: 'Who won the IPL cricket match?',
        userId: userAId,
      },
      { model: mockModel }
    );
    expect(iplBlocked.domainAllowed).toBe(false);
    expect(iplBlocked.boardMutated).toBe(false);
    expect(iplBlocked.toolsUsed).toEqual([]);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('routes LangGraph agent model to GROQ_API_KEY_1 on openai/gpt-oss-120b and trims router context to at most 6 recent messages', async () => {
    expect(config.groqAgentModel).toBe('openai/gpt-oss-120b');
    expect(config.groqModel).toBe('openai/gpt-oss-120b');

    const mutableConfig = config as { groqAgentApiKey: string; groqAnalysisApiKey: string };
    const originalAgentApiKey = mutableConfig.groqAgentApiKey;
    mutableConfig.groqAgentApiKey =
      originalAgentApiKey && !originalAgentApiKey.startsWith('your_')
        ? originalAgentApiKey
        : 'gsk_test_dummy_agent_key_1';
    try {
      const agentModel = createDefaultGroqModel();
      expect(agentModel.model).toBe('openai/gpt-oss-120b');
      expect(agentModel.apiKey).toBe(mutableConfig.groqAgentApiKey);
    } finally {
      mutableConfig.groqAgentApiKey = originalAgentApiKey;
    }

    // Verify trimAgentMessages strips orphaned leading ToolMessage if slice hits mid-tool-call
    const orphanSlice = trimAgentMessages(
      [
        new HumanMessage('Turn 1'),
        new AIMessage({ content: '', tool_calls: [{ id: 'tc_1', name: 'search_tactical_rag', args: {} }] }),
        new ToolMessage({ content: '{}', tool_call_id: 'tc_1', name: 'search_tactical_rag' }),
        new HumanMessage('Turn 2'),
        new AIMessage('Answer 2'),
        new HumanMessage('Turn 3'),
        new AIMessage('Answer 3'),
        new HumanMessage('Turn 4'),
      ],
      6
    );
    expect(orphanSlice.length).toBeLessThanOrEqual(6);
    expect(orphanSlice[0]?._getType()).not.toBe('tool');

    // Run 4 multi-turn football queries on the same thread (8 messages in MemorySaver)
    // and assert router_agent_node receives SystemMessage + at most 6 recent messages (<= 7).
    const observedBatchLengths: number[] = [];
    const threadId = `trim-thread-${Date.now()}`;
    const mockModel: AgentModelLike = {
      bindTools: () => ({
        invoke: async (messages) => {
          observedBatchLengths.push((messages as BaseMessage[]).length);
          return new AIMessage('Tactical principle acknowledged.');
        },
      }),
      invoke: async () => new AIMessage('Unused'),
    };

    for (let i = 1; i <= 4; i++) {
      await runTacticalAgentTurn(
        {
          message: `Explain pressing trap variation ${i} in a 4-3-3`,
          userId: userAId,
          threadId,
        },
        { model: mockModel }
      );
    }

    expect(observedBatchLengths).toEqual([2, 4, 6, 7]);
  });

  it('keeps all tool descriptions <= 10 words and returns compact mutation confirmations without player arrays', async () => {
    let activeId: string | null = null;
    const tools = createTacticalAgentTools({
      userId: userAId,
      getActiveScenarioId: () => activeId,
    });

    expect(tools).toHaveLength(10);
    for (const boundTool of tools) {
      const wordCount = boundTool.description.trim().split(/\s+/).length;
      expect(wordCount).toBeLessThanOrEqual(10);
    }

    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    const createPayload = JSON.parse(
      (await byName.create_scenario.invoke({
        title: 'Compact Output Board',
        match_phase: 'high_press',
        tactical_situation: 'Compact high press shape',
        attacking_team: { name: 'Build-up XI', formation: '4-3-3' },
        defending_team: { name: 'Press XI', formation: '4-2-3-1' },
      })) as string
    ) as Record<string, unknown>;

    expect(createPayload.status).toBe('ok');
    expect(createPayload.mutated).toBe(true);
    expect(typeof createPayload.id).toBe('string');
    expect(createPayload.title).toBe('Compact Output Board');
    expect(createPayload.attacking_team).toBeUndefined();
    expect(createPayload.defending_team).toBeUndefined();
    expect(createPayload.players).toBeUndefined();

    activeId = createPayload.id as string;
    createdScenarioIds.push(activeId);

    const updatePlayersPayload = JSON.parse(
      (await byName.update_players_and_ball.invoke({
        playerUpdates: [
          {
            team: 'attacking',
            selector: { number: 9 },
            changes: { x: 80, y: 34 },
          },
        ],
      })) as string
    ) as Record<string, unknown>;

    expect(updatePlayersPayload).toEqual({
      status: 'ok',
      id: activeId,
      title: 'Compact Output Board',
      updatedPlayers: 1,
      mutated: true,
    });
  });

  it('instructs the agent system prompt to write conversational coaching prose without Markdown headers or dividers', () => {
    const prompt = buildAgentSystemPrompt(null);
    expect(prompt).toContain('NEVER use Markdown headings');
    expect(prompt).toContain('horizontal rules (`---`)');
    expect(prompt).toContain('excessive `**bold**`');
    expect(prompt).toContain('compact table');
  });

  it('rename_player updates name and jersey without altering coordinates, enforces ownership, and records toolsUsed', async () => {
    const created = await executeCreateScenario(
      {
        title: 'Rename Player Tool Board',
        match_phase: 'high_press',
        tactical_situation: 'Pressing setup before rename',
        attacking_team: { name: 'Home XI', formation: '4-3-3' },
        defending_team: { name: 'Away XI', formation: '4-2-3-1' },
      },
      userAId
    );
    createdScenarioIds.push(created.activeScenarioId);

    const originalNine = created.scenario.attacking_team.players.find((p) => p.number === 9)!;
    const originalPosition = { ...originalNine.position };

    // Cross-user rename attempt must fail with ForbiddenError
    await expect(
      executeRenamePlayer(
        {
          scenarioId: created.activeScenarioId,
          target: 9,
          newName: 'Hijacked Name',
        },
        userBId,
        created.activeScenarioId
      )
    ).rejects.toThrow(ForbiddenError);

    // Run through graph so toolsUsed and boardMutated are verified end-to-end
    let step = 0;
    const mockModel: AgentModelLike = {
      bindTools: () => ({
        invoke: async () => {
          step++;
          if (step === 1) {
            return new AIMessage({
              content: '',
              tool_calls: [
                {
                  id: 'call_rename_1',
                  name: 'rename_player',
                  args: {
                    target: 'cf',
                    newName: 'Viktor Gyokeres',
                    newJerseyNumber: 9,
                  },
                },
              ],
            });
          }
          return new AIMessage('Renamed your #9 striker to Viktor Gyokeres cleanly.');
        },
      }),
      invoke: async () => new AIMessage('Unused'),
    };

    const turn = await runTacticalAgentTurn(
      {
        message: 'Rename our CF to Viktor Gyokeres wearing #9.',
        userId: userAId,
        activeScenarioId: created.activeScenarioId,
      },
      { model: mockModel }
    );

    expect(turn.domainAllowed).toBe(true);
    expect(turn.boardMutated).toBe(true);
    expect(turn.toolsUsed).toEqual(['rename_player']);

    // Verify coordinates remained identical in PostgreSQL
    const [row] = await db
      .select()
      .from(scenarios)
      .where(eq(scenarios.id, created.activeScenarioId))
      .limit(1);
    const updatedPlayers = (row.attacking_team as { players: Array<{ id: string; name: string; number: number; position: { x: number; y: number } }> }).players;
    const renamed = updatedPlayers.find((p) => p.id === originalNine.id)!;
    expect(renamed.name).toBe('Viktor Gyokeres');
    expect(renamed.number).toBe(9);
    expect(renamed.position).toEqual(originalPosition);
  });
});
