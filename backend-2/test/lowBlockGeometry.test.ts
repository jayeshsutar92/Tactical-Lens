import { describe, expect, it, vi } from 'vitest';
import { analyzeLowBlockGeometry } from '../src/services/lowBlockGeometry.js';
import {
  PREBUILT_LOW_BLOCK_SCENARIOS,
  buildPrebuiltLowBlockScenariosForAdmin,
} from '../src/db/prebuiltLowBlockScenarios.js';
import { STARTER_SCENARIOS } from '../src/db/starterScenarios.js';
import {
  FallbackReportEngine,
  ScenarioTool,
  TacticalAgentOrchestrator,
  TacticalEngine,
  ValidationTool,
  buildAnalysisPrompt,
  buildFollowUpPrompt,
} from '../src/engine/index.js';
import { GroqClient } from '../src/integrations/groqClient.js';
import { fullTacticalAnalysisReportSchema } from '../src/schemas/analysis.js';
import { scenarioCreateSchema } from '../src/schemas/scenario.js';

describe('Low-Block ("Haramball") Geometry Engine & Schemas', () => {
  it('computes 5-4-1 low-block compactness, goal-line depth, Zone 14 lockdown, and 1st_BLOCKER / LANE_LOCK', () => {
    const scenario541 = {
      title: '5-4-1 Ultra-Compact Low Block vs Central Build-up',
      match_phase: 'low_block',
      tactical_situation: 'Attacking central pivot facing 5-4-1 low block outside penalty box',
      ball_position: { x: 64.0, y: 34.0, z: 0.0 },
      attacking_team: {
        name: 'Possession XI',
        formation: '4-3-3',
        players: [
          { id: 'att_1', number: 1, name: 'Att Keeper', role: 'GK', position: { x: 8.0, y: 34.0 } },
          // Central ball carrier at (64, 34)
          { id: 'att_6', number: 6, name: 'Deep Pivot', role: 'DM', position: { x: 64.0, y: 34.0 } },
          // Safe backward/lateral sterile recycle CBs
          { id: 'att_4', number: 4, name: 'Left CB', role: 'CB', position: { x: 46.0, y: 20.0 } },
          { id: 'att_5', number: 5, name: 'Right CB', role: 'CB', position: { x: 46.0, y: 48.0 } },
          // Progressive central #10 directly shadowed by #8 CM
          { id: 'att_10', number: 10, name: 'Playmaker', role: 'AM', position: { x: 82.0, y: 34.0 } },
          // Contested wide right lane near RM (#17 at 70,50 -> closing ~5.7m / 7 m/s = ~0.81s <= 1.5s without blocking line)
          { id: 'att_7', number: 7, name: 'Right Winger', role: 'RW', position: { x: 66.0, y: 55.0 } },
          // Striker shadowed by CB (#4)
          { id: 'att_9', number: 9, name: 'Target CF', role: 'ST', position: { x: 91.0, y: 34.0 } },
        ],
      },
      defending_team: {
        name: 'Low Block XI',
        formation: '5-4-1',
        players: [
          { id: 'def_1', number: 1, name: 'Block GK', role: 'GK', position: { x: 100.0, y: 34.0 } },
          // 5-back at x=84..86 (depth from goal = 19..21m), width y=14..54 (40m)
          { id: 'def_3', number: 3, name: 'LWB', role: 'LWB', position: { x: 84.0, y: 14.0 } },
          { id: 'def_5', number: 5, name: 'LCB', role: 'LCB', position: { x: 85.0, y: 24.0 } },
          { id: 'def_4', number: 4, name: 'CCB', role: 'CB', position: { x: 86.0, y: 34.0 } },
          { id: 'def_2', number: 2, name: 'RCB', role: 'RCB', position: { x: 85.0, y: 44.0 } },
          { id: 'def_12', number: 12, name: 'RWB', role: 'RWB', position: { x: 84.0, y: 54.0 } },
          // 4-midfield bank at x=69..72 (Zone 14 & half-spaces)
          { id: 'def_11', number: 11, name: 'Left Mid', role: 'LM', position: { x: 70.0, y: 18.0 } },
          // 1st_BLOCKER (~5m between carrier at 64,34 and goal at 105,34) + LANE_LOCK to #10 at (82,34)
          { id: 'def_8', number: 8, name: 'Central Blocker', role: 'CM', position: { x: 69.0, y: 34.0 } },
          { id: 'def_16', number: 16, name: 'Screening CM', role: 'CM', position: { x: 72.0, y: 38.0 } },
          { id: 'def_17', number: 17, name: 'Right Mid', role: 'RM', position: { x: 70.0, y: 50.0 } },
          // Lone striker
          { id: 'def_9', number: 9, name: 'Outlet CF', role: 'ST', position: { x: 56.0, y: 34.0 } },
        ],
      },
    };

    const result = analyzeLowBlockGeometry(scenario541);

    // Compactness math
    expect(result.lowBlockMetrics.defending_goal_x).toBe(105);
    expect(result.lowBlockMetrics.is_low_block).toBe(true);
    expect(result.lowBlockMetrics.horizontal_block_width_meters).toBeCloseTo(40.0, 1);
    expect(result.lowBlockMetrics.vertical_line_depth_meters).toBeCloseTo(14.5, 1);
    expect(result.lowBlockMetrics.backline_depth_from_goal_meters).toBeCloseTo(20.2, 1);
    expect(result.lowBlockMetrics.avg_block_depth_from_goal_meters).toBeGreaterThan(20.0);
    expect(result.lowBlockMetrics.avg_block_depth_from_goal_meters).toBeLessThan(32.0);

    // Zone 14 & Half-Space Lockdown
    expect(result.zone14Control.defenders_occupying_zone14).toBeGreaterThanOrEqual(4);
    expect(result.zone14Control.total_zone14_lockdown_defenders).toBeGreaterThanOrEqual(4);
    expect(result.zone14Control.half_space_defenders_count).toBeGreaterThanOrEqual(2);
    expect(result.zone14Control.central_progression_denied).toBe(true);

    // Blocker assignments: 1st_BLOCKER & LANE_LOCK
    expect(result.blockerAssignments.primary_blocker).not.toBeNull();
    expect(result.blockerAssignments.primary_blocker?.assignment_type).toBe('1st_BLOCKER');
    expect(result.blockerAssignments.primary_blocker?.defender_number).toBe(8);
    expect(result.blockerAssignments.primary_blocker?.distance_to_ball_carrier_meters).toBeCloseTo(5.0, 1);

    const centralLaneLock = result.blockerAssignments.lane_locks.find(
      (l) => l.defender_number === 8
    );
    expect(centralLaneLock).toBeDefined();
    expect(centralLaneLock?.assignment_type).toBe('LANE_LOCK');
    expect(centralLaneLock?.blocked_target_players.some((t) => t.includes('Playmaker'))).toBe(true);

    // Passing lane classifications: blocked (with interception point), contested, sterile_open
    const blockedPlaymaker = result.lowBlockMetrics.outgoing_passing_lanes.find(
      (l) => l.target_player_number === 10
    );
    expect(blockedPlaymaker?.classification).toBe('blocked');
    expect(blockedPlaymaker?.blocking_defender_id).toBe('def_8');
    expect(blockedPlaymaker?.blocking_defender_number).toBe(8);
    expect(blockedPlaymaker?.interception_point).toEqual({ x: 69.0, y: 34.0 });

    const contestedWinger = result.lowBlockMetrics.outgoing_passing_lanes.find(
      (l) => l.target_player_number === 7
    );
    expect(contestedWinger?.classification).toBe('contested');
    expect(contestedWinger?.closing_time_seconds).not.toBeNull();
    expect(contestedWinger?.closing_time_seconds ?? 99).toBeLessThanOrEqual(1.5);

    const sterileLeftCb = result.lowBlockMetrics.outgoing_passing_lanes.find(
      (l) => l.target_player_number === 4
    );
    expect(sterileLeftCb?.classification).toBe('sterile_open');
    expect(sterileLeftCb?.interception_point).toBeNull();

    // Block covers y=14..54 (14m from each flank < 18m) -> weakSideSwitchAvailable = false
    expect(result.weakSideSwitchAvailable).toBe(false);
  });

  it('detects weakSideSwitchAvailable when far-side wide channel has >18m unscreened width', () => {
    const shiftedLowBlock = {
      ball_position: { x: 60.0, y: 12.0 },
      attacking_team: {
        players: [
          { id: 'a1', number: 11, name: 'Left Winger', role: 'LW', position: { x: 60.0, y: 12.0 } },
          { id: 'a2', number: 7, name: 'Far Right Winger', role: 'RW', position: { x: 64.0, y: 62.0 } },
        ],
      },
      defending_team: {
        players: [
          { id: 'd1', number: 1, name: 'GK', role: 'GK', position: { x: 99.0, y: 34.0 } },
          // Compact 4-4-2 shifted heavily to ball-near flank (y = 8..46, leaving 68 - 46 = 22m > 18m)
          { id: 'd2', number: 2, name: 'RB', role: 'RB', position: { x: 80.0, y: 8.0 } },
          { id: 'd3', number: 4, name: 'RCB', role: 'CB', position: { x: 82.0, y: 20.0 } },
          { id: 'd4', number: 5, name: 'LCB', role: 'CB', position: { x: 82.0, y: 32.0 } },
          { id: 'd5', number: 3, name: 'LB', role: 'LB', position: { x: 80.0, y: 44.0 } },
          { id: 'd6', number: 7, name: 'RM', role: 'RM', position: { x: 68.0, y: 12.0 } },
          { id: 'd7', number: 6, name: 'CM1', role: 'CM', position: { x: 70.0, y: 24.0 } },
          { id: 'd8', number: 8, name: 'CM2', role: 'CM', position: { x: 70.0, y: 36.0 } },
          { id: 'd9', number: 11, name: 'LM', role: 'LM', position: { x: 68.0, y: 46.0 } },
        ],
      },
    };

    const result = analyzeLowBlockGeometry(shiftedLowBlock);
    expect(result.lowBlockMetrics.weak_side_target_flank).toBe('right');
    expect(result.lowBlockMetrics.weak_side_unscreened_width_meters).toBeCloseTo(22.0, 1);
    expect(result.weakSideSwitchAvailable).toBe(true);

    const switchLane = result.lowBlockMetrics.outgoing_passing_lanes.find(
      (l) => l.target_player_number === 7
    );
    expect(switchLane?.classification).toBe('sterile_open');
  });

  it('populates low-block geometry fields deterministically in TacticalEngine, FallbackReportEngine, and Orchestrator while preserving backward compatibility', async () => {
    const pressingScenario = {
      title: '4-3-3 High Press Trap',
      match_phase: 'high_press',
      tactical_situation: 'Pressing fullback near touchline',
      ball_position: { x: 20.0, y: 55.0 },
      attacking_team: {
        name: 'Build-up XI',
        formation: '4-3-3',
        players: [
          { id: 'att_1', number: 1, name: 'GK', role: 'GK', position: { x: 8.0, y: 34.0 } },
          { id: 'att_2', number: 2, name: 'RB', role: 'RB', position: { x: 20.5, y: 54.5 } },
          { id: 'att_3', number: 6, name: 'DM', role: 'DM', position: { x: 32.0, y: 34.0 } },
          { id: 'att_4', number: 9, name: 'CF', role: 'CF', position: { x: 58.0, y: 34.0 } },
        ],
      },
      defending_team: {
        name: 'Pressing XI',
        formation: '4-3-3',
        players: [
          { id: 'def_1', number: 1, name: 'Def GK', role: 'GK', position: { x: 96.0, y: 34.0 } },
          { id: 'def_2', number: 4, name: 'CB1', role: 'CB', position: { x: 68.0, y: 26.0 } },
          { id: 'def_3', number: 5, name: 'CB2', role: 'CB', position: { x: 68.0, y: 42.0 } },
          { id: 'def_4', number: 8, name: 'CM', role: 'CM', position: { x: 42.0, y: 40.0 } },
          { id: 'def_5', number: 11, name: 'LW', role: 'LW', position: { x: 24.0, y: 52.0 } },
        ],
      },
    };

    const validationData = ValidationTool.execute(pressingScenario);
    const scenarioInfo = ScenarioTool.execute(pressingScenario);
    const spatialMetrics = TacticalEngine.analyzeScenario(pressingScenario);

    expect(spatialMetrics.lowBlockMetrics).toBeDefined();
    expect(spatialMetrics.blockerAssignments).toBeDefined();
    expect(spatialMetrics.zone14Control).toBeDefined();
    expect(typeof spatialMetrics.weakSideSwitchAvailable).toBe('boolean');

    // Fallback report includes all populated low-block schema fields
    const fallbackReport = FallbackReportEngine.generateReport({
      scenarioData: pressingScenario,
      scenarioInfo,
      spatialInfo: spatialMetrics,
      validationData,
    });
    const parsedFallback = fullTacticalAnalysisReportSchema.parse(fallbackReport);
    expect(parsedFallback.lowBlockMetrics).toEqual(spatialMetrics.lowBlockMetrics);
    expect(parsedFallback.blockerAssignments).toEqual(spatialMetrics.blockerAssignments);
    expect(parsedFallback.zone14Control).toEqual(spatialMetrics.zone14Control);
    expect(parsedFallback.weakSideSwitchAvailable).toBe(spatialMetrics.weakSideSwitchAvailable);

    // Orchestrator attaches deterministic low-block geometry onto Groq LLM responses too
    const minimalGroqReport = {
      situation_overview: fallbackReport.situation_overview,
      pressing_strategy: fallbackReport.pressing_strategy,
      pressing_triggers: fallbackReport.pressing_triggers,
      passing_lane_coverage: fallbackReport.passing_lane_coverage,
      tactical_advantages: fallbackReport.tactical_advantages,
      exposed_spaces: fallbackReport.exposed_spaces,
      opposition_responses: fallbackReport.opposition_responses,
      fan_watch_points: fallbackReport.fan_watch_points,
      confidence_and_limitations: fallbackReport.confidence_and_limitations,
      supporting_sources: ['Arrigo Sacchi Zonal Compactness'],
    };

    // Backward-compatible parse even before orchestrator enrichment
    expect(() => fullTacticalAnalysisReportSchema.parse(minimalGroqReport)).not.toThrow();

    // .strict() rejects unexpected fields on lowBlockMetrics / zone14Control
    expect(() =>
      fullTacticalAnalysisReportSchema.parse({
        ...minimalGroqReport,
        zone14Control: {
          ...spatialMetrics.zone14Control,
          unexpected_field: 'malicious',
        },
      })
    ).toThrow();

    vi.spyOn(GroqClient, 'chatCompletionStructured').mockResolvedValue(
      fullTacticalAnalysisReportSchema.parse(minimalGroqReport)
    );

    const dummyDb: any = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({
            where: () => Promise.resolve([]),
          }),
        }),
      }),
    };

    const orchestrator = new TacticalAgentOrchestrator();
    const { report } = await orchestrator.runAnalysis(dummyDb, pressingScenario);

    expect(report.lowBlockMetrics).toEqual(spatialMetrics.lowBlockMetrics);
    expect(report.blockerAssignments).toEqual(spatialMetrics.blockerAssignments);
    expect(report.zone14Control).toEqual(spatialMetrics.zone14Control);
    expect(typeof report.weakSideSwitchAvailable).toBe('boolean');
  });

  it('assembles low-block tactical mode prompt with compactness, blockers, Zone 14, and preserves pressing prompts', () => {
    const interScenario = PREBUILT_LOW_BLOCK_SCENARIOS[0];
    const interSpatial = TacticalEngine.analyzeScenario(interScenario as unknown as Record<string, unknown>);
    const interValidation = ValidationTool.execute(interScenario as unknown as Record<string, unknown>);
    const interInfo = ScenarioTool.execute(interScenario as unknown as Record<string, unknown>);

    const lowBlockMessages = buildAnalysisPrompt({
      scenarioInfo: interInfo,
      spatialInfo: interSpatial,
      validationInfo: interValidation,
      knowledgeChunks: [],
    });

    const systemMsg = lowBlockMessages.find((m) => m.role === 'system')?.content ?? '';
    const userMsg = lowBlockMessages.find((m) => m.role === 'user')?.content ?? '';

    expect(systemMsg).toContain('Low-Block / Space-Denial Mode');
    expect(systemMsg).toContain('NEVER invent player coordinates, distances, or blocker jersey numbers');
    expect(userMsg).toContain('LOW_BLOCK_SPACE_DENIAL');
    expect(userMsg).toContain('1st_BLOCKER (Primary Container)');
    expect(userMsg).toContain('LANE_LOCK Screeners');
    expect(userMsg).toContain('Zone 14 & Half-Space Lockdown');
    expect(userMsg).toContain('Weak-Side Switch Availability');
    expect(userMsg).toContain('LOW-BLOCK TACTICAL EVALUATION FOCUS');

    const followUpMessages = buildFollowUpPrompt({
      followUpQuestion: 'Why are central passes blocked?',
      scenarioInfo: interInfo,
      initialAnalysisSummary: 'Compact 5-4-1 low block.',
      conversationHistory: [],
      spatialInfo: interSpatial,
    });
    const followUpContext = followUpMessages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n');
    expect(followUpContext).toContain('Low-Block Geometry:');
    expect(followUpContext).toContain('1st_BLOCKER=');

    // Standard high-press scenario keeps standard mode without low-block focus directive
    const starterHighPress = STARTER_SCENARIOS[0];
    const hpSpatial = TacticalEngine.analyzeScenario(starterHighPress as unknown as Record<string, unknown>);
    const hpValidation = ValidationTool.execute(starterHighPress as unknown as Record<string, unknown>);
    const hpInfo = ScenarioTool.execute(starterHighPress as unknown as Record<string, unknown>);

    const hpMessages = buildAnalysisPrompt({
      scenarioInfo: hpInfo,
      spatialInfo: hpSpatial,
      validationInfo: hpValidation,
      knowledgeChunks: [],
    });
    const hpUserMsg = hpMessages.find((m) => m.role === 'user')?.content ?? '';
    expect(hpUserMsg).toContain('STANDARD_BLOCK_GEOMETRY');
    expect(hpUserMsg).not.toContain('LOW-BLOCK TACTICAL EVALUATION FOCUS');
  });

  it('validates prebuilt low-block scenario fixtures against strict Zod schema and admin-only ownership', () => {
    expect(PREBUILT_LOW_BLOCK_SCENARIOS.length).toBe(3);
    expect(STARTER_SCENARIOS.length).toBe(3);

    const adminId = '11111111-1111-4111-8111-111111111111';
    const records = buildPrebuiltLowBlockScenariosForAdmin(adminId);
    expect(records).toHaveLength(3);

    for (const template of PREBUILT_LOW_BLOCK_SCENARIOS) {
      expect(() => scenarioCreateSchema.parse(template)).not.toThrow();
      const metrics = TacticalEngine.analyzeScenario(template as unknown as Record<string, unknown>);
      expect(metrics.lowBlockMetrics.is_low_block).toBe(true);
      expect(metrics.blockerAssignments.primary_blocker).not.toBeNull();
    }

    for (const rec of records) {
      expect(rec.user_id).toBe(adminId);
      expect(rec.is_prepared).toBe(true);
      expect(rec.match_phase).toBe('low_block');
    }

    // Atlético 4-4-2 shifted right leaves >18m weak-side switch window on left flank
    const atleticoMetrics = TacticalEngine.analyzeScenario(
      PREBUILT_LOW_BLOCK_SCENARIOS[1] as unknown as Record<string, unknown>
    );
    expect(atleticoMetrics.weakSideSwitchAvailable).toBe(true);
  });
});
