export type FollowUpIntent = 'GENERAL_TACTICS' | 'BOARD_ANALYSIS' | 'HYBRID';

interface PlayerLike {
  name?: string;
  number?: number | string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractScenarioEntityTokens(scenarioData?: Record<string, any>): {
  teamNames: string[];
  playerTokens: string[];
  squadNumbers: string[];
} {
  if (!scenarioData) {
    return { teamNames: [], playerTokens: [], squadNumbers: [] };
  }

  const teamNames: string[] = [];
  const attName = scenarioData.attacking_team?.name;
  const defName = scenarioData.defending_team?.name;
  if (typeof attName === 'string' && attName.trim().length >= 3) {
    teamNames.push(attName.trim().toLowerCase());
  }
  if (typeof defName === 'string' && defName.trim().length >= 3) {
    teamNames.push(defName.trim().toLowerCase());
  }

  const players: PlayerLike[] = [
    ...(Array.isArray(scenarioData.attacking_team?.players)
      ? scenarioData.attacking_team.players
      : []),
    ...(Array.isArray(scenarioData.defending_team?.players)
      ? scenarioData.defending_team.players
      : []),
  ];

  const playerTokens = new Set<string>();
  const squadNumbers = new Set<string>();

  for (const p of players) {
    if (typeof p.name === 'string') {
      const cleaned = p.name.trim().toLowerCase();
      if (cleaned.length >= 3) {
        playerTokens.add(cleaned);
        const parts = cleaned.split(/\s+/).filter((part) => part.length >= 4);
        for (const part of parts) {
          playerTokens.add(part);
        }
      }
    }
    if (p.number !== undefined && p.number !== null) {
      const numStr = String(p.number).trim();
      if (numStr) squadNumbers.add(numStr);
    }
  }

  return {
    teamNames,
    playerTokens: Array.from(playerTokens),
    squadNumbers: Array.from(squadNumbers),
  };
}

const EXPLICIT_GENERAL_OPT_OUT_PATTERN =
  /\b(general\s+(question|one|tactics|football|theory|concept|discussion|advice)|not\s+(about|related\s+to|for|from)\s+(this|the)\s+(match|board|scenario|game|setup)|outside\s+(of\s+)?(this|the)\s+(match|board|scenario)|forget\s+(this|the)\s+(match|board|scenario))\b/i;

const EXPLICIT_HYBRID_TIE_IN_PATTERN =
  /\b((how|where)\s+(does|do|would|can)\s+(it|that|this|they)\s+(apply|relate|fit|connect|show\s+up|work)\s+(in|to|on|for)\s+(this|the)\s+(match|board|scenario|setup|game)|and\s+(in|on|for)\s+(this|the)\s+(match|board|scenario|setup))\b/i;

const BOARD_DEICTIC_PATTERN =
  /\b(this\s+(match|game|scenario|board|setup|pitch|formation|block|team|press|pressing|lineup|system)|these\s+(players|teams|lines)|on\s+the\s+(board|pitch)|in\s+this\s+situation|right\s+now|currently|active\s+scenario|ball\s+carrier|1st[_\s]blocker|first\s+blocker|lane[_\s]lock|primary\s+presser|supporting\s+presser|why\s+did\s+(the|this|that)\b|was\s+being\s+blocked|which\s+passing\s+option\s+was|if\s+the\s+opponent\s+bypasses|who\s+is\s+(pressing|blocking|open|marked|screening)|what\s+should\s+(they|he|the\s+team)\s+do\s+next)\b/i;

const GENERAL_TACTICS_PATTERN =
  /\b(why\s+do\s+(managers|coaches|teams|clubs)|why\s+would\s+a\s+(manager|coach|team)|what\s+(is|are)\s+(a\s+|an\s+|the\s+)?(gegenpressing|gegenpress|tiki-taka|catenaccio|double\s+pivot|single\s+pivot|half-spaces?|half\s+spaces?|zone\s*14|rest\s+defense|low\s+block|low-block|mid\s+block|mid-block|high\s+press|high-press|positional\s+play|juego\s+de\s+posicion|pressing\s+triggers?|pressing\s+traps?|cover\s+shadows?|inverted\s+fullbacks?|overlapping\s+fullbacks?|box\s+midfield|false\s+nine|third-man\s+runs?|overloads?|counter-pressing|phase\s+transitions?|defensive\s+discipline)|how\s+do\s+(teams|coaches|managers)|principles?\s+of|managerial\s+philosophy|in\s+general|in\s+modern\s+football|(4-3-3|4-2-3-1|3-5-2|3-2-4-1|4-4-2|5-3-2|5-4-1|3-4-3|4-1-4-1)\s+(over|vs\.?|versus|compared\s+to|or)\s+(4-3-3|4-2-3-1|3-5-2|3-2-4-1|4-4-2|5-3-2|5-4-1|3-4-3|4-1-4-1)|difference\s+between\s+.*\s+and\s+)\b/i;

/**
 * Classifies a post-analysis follow-up question into:
 * - GENERAL_TACTICS: broad coaching/football theory or explicit general opt-out
 * - HYBRID: general tactical principle explicitly tied back to the active board/match
 * - BOARD_ANALYSIS: scenario-, player-, or spatial-metric-grounded board inquiry
 */
export function classifyFollowUpIntent(
  question: string,
  scenarioData?: Record<string, any>
): FollowUpIntent {
  const trimmed = question.trim();

  // Strip explicit opt-out phrases before evaluating board deictics so phrases like
  // "not about this match" do not falsely trigger "this match" as a board signal.
  const hasExplicitOptOut = EXPLICIT_GENERAL_OPT_OUT_PATTERN.test(trimmed);
  const questionWithoutOptOut = hasExplicitOptOut
    ? trimmed.replace(EXPLICIT_GENERAL_OPT_OUT_PATTERN, ' ')
    : trimmed;
  const lowerWithoutOptOut = questionWithoutOptOut.toLowerCase();

  const { teamNames, playerTokens, squadNumbers } = extractScenarioEntityTokens(scenarioData);

  const mentionsTeam = teamNames.some((team) =>
    new RegExp(`\\b${escapeRegExp(team)}\\b`, 'i').test(lowerWithoutOptOut)
  );
  const mentionsPlayer = playerTokens.some((token) =>
    new RegExp(`\\b${escapeRegExp(token)}\\b`, 'i').test(lowerWithoutOptOut)
  );
  const mentionsSquadNumber = squadNumbers.some((num) =>
    new RegExp(`(?:#|\\bnumber\\s+)${escapeRegExp(num)}\\b`, 'i').test(lowerWithoutOptOut)
  );

  const hasBoardDeictic = BOARD_DEICTIC_PATTERN.test(questionWithoutOptOut);
  const hasBoardSignal =
    mentionsTeam || mentionsPlayer || mentionsSquadNumber || hasBoardDeictic;

  if (hasExplicitOptOut && !EXPLICIT_HYBRID_TIE_IN_PATTERN.test(trimmed) && !mentionsPlayer) {
    return 'GENERAL_TACTICS';
  }

  const hasGeneralSignal =
    hasExplicitOptOut || GENERAL_TACTICS_PATTERN.test(questionWithoutOptOut);

  if (hasGeneralSignal && (hasBoardSignal || EXPLICIT_HYBRID_TIE_IN_PATTERN.test(trimmed))) {
    return 'HYBRID';
  }

  if (hasGeneralSignal) {
    return 'GENERAL_TACTICS';
  }

  return 'BOARD_ANALYSIS';
}
