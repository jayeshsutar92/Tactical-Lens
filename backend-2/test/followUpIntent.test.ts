import { beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyFollowUpIntent } from '../src/engine/followUpIntent.js';
import { TacticalAgentOrchestrator, followUpResponseSchema } from '../src/engine/orchestrator.js';
import { GroqClient } from '../src/integrations/groqClient.js';
import { analysisFollowUpResponseSchema } from '../src/schemas/analysis.js';
import { AIProviderError } from '../src/utils/errors.js';

describe('Follow-Up Q&A Intent Classification & Grounding Routing', () => {
  const scenarioFixture = {
    id: '00000000-0000-4000-8000-000000000001',
    title: 'Brighton Build-Up vs Liverpool High Press',
    description: 'Touchline pressing trap from goal kick',
    match_phase: 'high_press',
    tactical_situation: 'Pressing CB in right half-space',
    attacking_team: {
      name: 'Brighton',
      formation: '4-2-3-1',
      players: [
        { id: 'att_1', number: 1, name: 'Verbruggen', role: 'GK', position: { x: 6, y: 34 } },
        { id: 'att_2', number: 29, name: 'Van Hecke', role: 'CB', position: { x: 16.5, y: 48 } },
        { id: 'att_3', number: 5, name: 'Dunk', role: 'CB', position: { x: 16.5, y: 20 } },
        { id: 'att_4', number: 34, name: 'Veltman', role: 'RB', position: { x: 28, y: 62 } },
        { id: 'att_5', number: 30, name: 'Estupinan', role: 'LB', position: { x: 28, y: 6 } },
        { id: 'att_6', number: 13, name: 'Gross', role: 'DM', position: { x: 26, y: 38 } },
        { id: 'att_7', number: 20, name: 'Baleba', role: 'DM', position: { x: 25, y: 26 } },
        { id: 'att_8', number: 11, name: 'Adingra', role: 'RW', position: { x: 55, y: 60 } },
        { id: 'att_9', number: 22, name: 'Mitoma', role: 'LW', position: { x: 55, y: 8 } },
        { id: 'att_10', number: 10, name: 'Enciso', role: 'AM', position: { x: 46, y: 34 } },
        { id: 'att_11', number: 18, name: 'Welbeck', role: 'CF', position: { x: 68, y: 34 } },
      ],
    },
    defending_team: {
      name: 'Liverpool',
      formation: '4-3-3',
      players: [
        { id: 'def_1', number: 1, name: 'Alisson', role: 'GK', position: { x: 92, y: 34 } },
        { id: 'def_2', number: 4, name: 'Van Dijk', role: 'CB', position: { x: 65, y: 38 } },
        { id: 'def_3', number: 5, name: 'Konate', role: 'CB', position: { x: 65, y: 26 } },
        { id: 'def_4', number: 66, name: 'Alexander-Arnold', role: 'RB', position: { x: 60, y: 8 } },
        { id: 'def_5', number: 26, name: 'Robertson', role: 'LB', position: { x: 58, y: 60 } },
        { id: 'def_6', number: 10, name: 'Mac Allister', role: 'DM', position: { x: 42, y: 34 } },
        { id: 'def_7', number: 8, name: 'Szoboszlai', role: 'CM', position: { x: 30, y: 42 } },
        { id: 'def_8', number: 17, name: 'Jones', role: 'CM', position: { x: 32, y: 24 } },
        { id: 'def_9', number: 11, name: 'Salah', role: 'RW', position: { x: 22, y: 18 } },
        { id: 'def_10', number: 7, name: 'Diaz', role: 'LW', position: { x: 24, y: 55 } },
        { id: 'def_11', number: 9, name: 'Nunez', role: 'CF', position: { x: 19, y: 32 } },
      ],
    },
    ball_position: { x: 17.5, y: 47, z: 0, zone: 'Defensive Third - Right Half-space' },
  };

  const dummyDb: any = {
    select: () => ({
      from: () => ({
        innerJoin: () => Promise.resolve([]),
      }),
    }),
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies broad coaching/formation questions and explicit opt-outs as GENERAL_TACTICS', () => {
    expect(
      classifyFollowUpIntent('Why do managers choose 4-2-3-1 over 4-3-3?', scenarioFixture)
    ).toBe('GENERAL_TACTICS');

    expect(
      classifyFollowUpIntent(
        'My question is a general one, not about this match — why use a double pivot?',
        scenarioFixture
      )
    ).toBe('GENERAL_TACTICS');

    expect(
      classifyFollowUpIntent(
        'What is rest defense and defensive discipline in modern football?',
        scenarioFixture
      )
    ).toBe('GENERAL_TACTICS');
  });

  it('classifies scenario- and player-grounded inquiries as BOARD_ANALYSIS', () => {
    expect(
      classifyFollowUpIntent('Why did Diaz press the centre-back?', scenarioFixture)
    ).toBe('BOARD_ANALYSIS');

    expect(
      classifyFollowUpIntent(
        'How does Liverpool protect Zone 14 if the first press is bypassed?',
        scenarioFixture
      )
    ).toBe('BOARD_ANALYSIS');

    expect(
      classifyFollowUpIntent(
        'Which passing option was being blocked by the cover shadow?',
        scenarioFixture
      )
    ).toBe('BOARD_ANALYSIS');
  });

  it('classifies conceptual questions tied to the active scenario as HYBRID', () => {
    expect(
      classifyFollowUpIntent(
        'What is a double pivot and how does it apply to this match?',
        scenarioFixture
      )
    ).toBe('HYBRID');

    expect(
      classifyFollowUpIntent(
        'In general why do teams use half-spaces, and how does it show up on this board?',
        scenarioFixture
      )
    ).toBe('HYBRID');
  });

  it('routes GENERAL_TACTICS to coaching prompt without forcing active scenario coordinates or player numbers', async () => {
    const orchestrator = new TacticalAgentOrchestrator();

    const groqSpy = vi.spyOn(GroqClient, 'chatCompletion').mockResolvedValue(
      JSON.stringify({
        answer:
          'Coaches choose a 4-2-3-1 over a 4-3-3 to lock down central spaces with a double pivot while keeping a dedicated number 10 between the lines. That structure provides sturdier rest defense during transitions when fullbacks push high.',
        relevant_players_mentioned: ['#7 Diaz'], // Verify orchestrator scrubs accidental player tags in GENERAL_TACTICS
        clarified_tactics: ['Formation Balance', 'Double Pivot & Rest Defense'],
      })
    );

    const history = [
      { role: 'user' as const, content: 'Previous turn question' },
      { role: 'assistant' as const, content: 'Previous turn response' },
    ];

    const result = await orchestrator.runFollowUp(
      dummyDb,
      scenarioFixture,
      'Brighton build-up analysis summary',
      history,
      'Why do managers choose 4-2-3-1 over 4-3-3?'
    );

    expect(result.intent).toBe('GENERAL_TACTICS');
    expect(result.isFallback).toBe(false);
    expect(result.relevant_players_mentioned).toEqual([]);
    expect(result.clarified_tactics).toEqual(['Formation Balance', 'Double Pivot & Rest Defense']);

    expect(groqSpy).toHaveBeenCalledTimes(1);
    const sentMessages = groqSpy.mock.calls[0][0];
    const joinedPromptText = sentMessages.map((m) => m.content).join('\n');

    // Must preserve conversation history and general prompt rules without injecting board metrics/coordinates
    expect(joinedPromptText).toContain('Previous turn question');
    expect(joinedPromptText).not.toContain('### SCENARIO BASELINE');
    expect(joinedPromptText).not.toContain('### DETERMINISTIC SPATIAL & TACTICAL METRICS');
    expect(joinedPromptText).not.toContain('Van Hecke');
  });

  it('generates general coaching fallback without board metrics when Groq fails on GENERAL_TACTICS', async () => {
    const orchestrator = new TacticalAgentOrchestrator();
    vi.spyOn(GroqClient, 'chatCompletion').mockRejectedValue(
      new AIProviderError('Groq timeout', 504)
    );

    const result = await orchestrator.runFollowUp(
      dummyDb,
      scenarioFixture,
      'Brighton build-up analysis summary',
      [],
      'My question is a general one, not about this match: why do managers choose 4-2-3-1 over 4-3-3?'
    );

    expect(result.intent).toBe('GENERAL_TACTICS');
    expect(result.isFallback).toBe(true);
    expect(result.relevant_players_mentioned).toEqual([]);
    expect(result.answer).toContain('4-2-3-1');
    expect(result.answer).not.toContain('Van Hecke');
    expect(result.answer).not.toContain('Liverpool');
  });

  it('preserves strict deterministic geometry grounding for BOARD_ANALYSIS and HYBRID inquiries', async () => {
    const orchestrator = new TacticalAgentOrchestrator();
    const groqSpy = vi.spyOn(GroqClient, 'chatCompletion').mockResolvedValue(
      JSON.stringify({
        answer:
          'Pressing triggers tell defenders when to jump forward as a unit. On this board, #7 Diaz presses #29 Van Hecke in the right half-space to steer Brighton toward the touchline.',
        relevant_players_mentioned: ['#7 Diaz', '#29 Van Hecke'],
        clarified_tactics: ['Pressing Triggers', 'Touchline Trap'],
      })
    );

    const hybridResult = await orchestrator.runFollowUp(
      dummyDb,
      scenarioFixture,
      'Brighton build-up analysis summary',
      [],
      'What are pressing triggers and how does it apply to this scenario?'
    );

    expect(hybridResult.intent).toBe('HYBRID');
    expect(hybridResult.relevant_players_mentioned).toEqual(['#7 Diaz', '#29 Van Hecke']);

    const sentPrompt = groqSpy.mock.calls[0][0].map((m) => m.content).join('\n');
    expect(sentPrompt).toContain('### DETERMINISTIC SPATIAL & TACTICAL METRICS');
    expect(sentPrompt).toContain('#29 Van Hecke');

    // Verify strict Zod schema rejects unexpected fields while accepting clean payload
    expect(
      followUpResponseSchema.safeParse({
        answer: hybridResult.answer,
        relevant_players_mentioned: hybridResult.relevant_players_mentioned,
        clarified_tactics: hybridResult.clarified_tactics,
      }).success
    ).toBe(true);

    expect(
      followUpResponseSchema.safeParse({
        answer: hybridResult.answer,
        relevant_players_mentioned: [],
        clarified_tactics: [],
        unexpected_field: 'reject-me',
      }).success
    ).toBe(false);

    expect(
      analysisFollowUpResponseSchema.safeParse({
        analysis_id: '00000000-0000-4000-8000-000000000002',
        question: 'Why did Diaz press Van Hecke?',
        answer: hybridResult.answer,
        relevant_players_mentioned: hybridResult.relevant_players_mentioned,
        clarified_tactics: hybridResult.clarified_tactics,
        sources_cited: [],
        is_fallback: false,
        created_at: new Date().toISOString(),
      }).success
    ).toBe(true);
  });
});
