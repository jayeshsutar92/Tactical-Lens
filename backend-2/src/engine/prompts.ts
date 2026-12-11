import { ChatMessage } from '../integrations/groqClient.js';
import type { FollowUpIntent } from './followUpIntent.js';

export const SYSTEM_TACTICAL_ANALYST =
  'You are TacticalLens Tactical Agent, an expert football tactical analyst, defensive systems architect, and pressing specialist. ' +
  'Your objective is to deliver precise, deeply grounded, context-aware analysis of football pressing situations, ' +
  'low-block defensive structures ("haramball"), Zone 14 central screening, defender step-out triggers, cover shadows, and spatial geometry.\n\n' +
  'MANDATORY ANALYSIS RULES:\n' +
  '1. Strict Tactical Grounding: Anchor tactical points in established football literature and retrieved theory. Never fabricate tactical concepts.\n' +
  '2. Deterministic Grounding: Use ONLY the deterministic spatial calculations provided (exact distances, pressing vectors, low-block inter-line depth, horizontal block width, goal-line depth, Zone 14 lockdown counts, 1st_BLOCKER / LANE_LOCK assignments, outgoing pass classifications, and weakSideSwitchAvailable). NEVER invent player coordinates, distances, or blocker jersey numbers not supplied in the prompt.\n' +
  '3. Low-Block / Space-Denial Mode: When a scenario presents a compact low block or space-denial shape (lowBlockMetrics active or low_block phase), explicitly analyze: (a) Block Integrity & Compression (vertical line-to-line depth, horizontal width, Zone 14 lockdown), (b) Ball-Carrier Containment (how 1st_BLOCKER delays progression while LANE_LOCK screeners force sterile_open lateral/backward passes), and (c) Trap Triggers & Counter-Block Solutions grounded strictly in the calculated geometry (e.g., weak-side diagonal switches ONLY when weakSideSwitchAvailable is YES, third-man wall passes to drag 1st_BLOCKER, or half-space overloads).\n' +
  '4. Anti-Hallucination & Uncertainty: If context validation flags missing data or limitations, communicate uncertainty clearly in your "confidence_and_limitations" section rather than making confident unsupported claims.\n' +
  '5. Fan Accessibility with Tactical Precision: Your explanations must be clear and intuitive to an ordinary football fan, while preserving professional analytical depth.\n' +
  '6. JSON Schema Output: You must respond ONLY with a valid JSON object matching the requested schema.\n';

export function buildAnalysisPrompt(params: {
  userQuery?: string | null;
  scenarioInfo: Record<string, any>;
  spatialInfo: Record<string, any>;
  validationInfo: Record<string, any>;
  knowledgeChunks: Array<{
    documentTitle: string;
    topic: string;
    content: string;
    author?: string;
  }>;
}): ChatMessage[] {
  const { userQuery, scenarioInfo, spatialInfo, validationInfo, knowledgeChunks } = params;
  const sections: string[] = [];

  // 1. Observed Scenario Context
  sections.push('### OBSERVED MATCH SCENARIO:');
  sections.push(`Title: ${scenarioInfo.title || 'Untitled Scenario'}`);
  sections.push(
    `Phase: ${scenarioInfo.match_phase || 'high_press'} | Situation: ${scenarioInfo.tactical_situation || 'Defensive sequence'}`
  );
  const att = scenarioInfo.attacking_team || {};
  const def = scenarioInfo.defending_team || {};
  sections.push(
    `Attacking Team: ${att.name || 'Attacking'} (${att.formation || 'Unknown'}, ${att.player_count || 11} players)`
  );
  sections.push(
    `Defending Team: ${def.name || 'Defending'} (${def.formation || 'Unknown'}, ${def.player_count || 11} players)`
  );
  const ball = scenarioInfo.ball_position || {};
  sections.push(`Ball Position: Zone '${ball.zone || 'Field'}' at x=${ball.x}, y=${ball.y}`);

  // 2. Deterministic Spatial & Relationship Metrics
  sections.push('\n### DETERMINISTIC SPATIAL RELATIONSHIPS:');
  const bc = spatialInfo.ball_carrier || {};
  sections.push(
    `- Ball Carrier: #${bc.number ?? ''} ${bc.name || 'Ball Carrier'} (${bc.role || 'Player'}) at coordinates (${bc.coordinates?.x}, ${bc.coordinates?.y})`
  );

  const pp = spatialInfo.primary_presser || {};
  sections.push(
    `- Primary Presser: #${pp.number ?? ''} ${pp.name || 'Primary Presser'} (${pp.role || 'Defender'}) - Distance to ball: ${pp.distance_to_ball ?? 'N/A'} meters`
  );
  sections.push(`- Pressing Direction / Funnel: ${spatialInfo.pressing_funnel || 'neutral'}`);

  const comp = spatialInfo.compactness || {};
  sections.push(
    `- Defending Block Compactness: ${comp.vertical_block_length_meters ?? 30}m vertical length x ${comp.horizontal_block_width_meters ?? 40}m horizontal width`
  );

  // TacticalLens Specific Low-Block & Zone 14 Metrics
  const lowBlock = spatialInfo.low_block_compactness;
  if (lowBlock) {
    sections.push(
      `- Low-Block Structure: Rating="${lowBlock.haramball_rating}" | Classification="${lowBlock.block_classification}" | Inter-line Vertical Distance=${lowBlock.inter_line_distance_meters}m | Def-Line Avg X=${lowBlock.defensive_line_avg_x}m | Mid-Line Avg X=${lowBlock.midfield_line_avg_x}m`
    );
  }

  const z14 = spatialInfo.zone14_density;
  if (z14) {
    const ratioPct = Math.round(Number(z14.central_screening_ratio ?? 0) * 100);
    sections.push(
      `- Zone 14 Central Density: Defenders in Zone 14=${z14.zone14_defenders_count} | Central Screening Ratio=${ratioPct}% | Space Protection Status="${z14.is_zone14_screened ? 'Central Pockets Screened (Forcing Wide Play)' : 'Central Access Vulnerable'}"`
    );
  }

  const stepOut = spatialInfo.pressing_trigger_analysis;
  if (stepOut) {
    sections.push(
      `- Pressing Trigger / Step-Out Mechanics: Step-Out Detected=${stepOut.has_stepped_out ? 'YES' : 'NO'}${stepOut.step_out_player ? ` by ${stepOut.step_out_player} (Delta forward: ${stepOut.step_out_distance_meters}m)` : ''} | Adjacent Cover Shift=${stepOut.rest_defense_covered ? 'Cover Shift Executed' : 'Cover Gap Exposed'}`
    );
  }

  const lbm = spatialInfo.lowBlockMetrics;
  const blockers = spatialInfo.blockerAssignments;
  const z14Control = spatialInfo.zone14Control;
  const weakSideSwitch = spatialInfo.weakSideSwitchAvailable;
  const isLowBlockMode = Boolean(
    lbm?.is_low_block ||
      lowBlock?.is_low_block ||
      String(scenarioInfo.match_phase || '').toLowerCase() === 'low_block'
  );

  if (lbm || blockers || z14Control) {
    sections.push('\n### DETERMINISTIC LOW-BLOCK ("HARAMBALL") & SPACE-DENIAL METRICS:');
    sections.push(
      `- Tactical Mode: ${isLowBlockMode ? 'LOW_BLOCK_SPACE_DENIAL (Compact Containment & Central Lockdown)' : 'STANDARD_BLOCK_GEOMETRY'}`
    );

    if (lbm) {
      sections.push(
        `- Block Integrity & Compression: Vertical Line-to-Line Depth=${lbm.vertical_line_depth_meters}m | Horizontal Width=${lbm.horizontal_block_width_meters}m | Avg Block Depth From Goal=${lbm.avg_block_depth_from_goal_meters}m | Backline Depth From Goal=${lbm.backline_depth_from_goal_meters}m (Defending Goal x=${lbm.defending_goal_x})`
      );
      sections.push(
        `- Weak-Side Switch Availability: weakSideSwitchAvailable=${Boolean(weakSideSwitch)} | Far Flank=${lbm.weak_side_target_flank} | Unscreened Horizontal Width=${lbm.weak_side_unscreened_width_meters}m`
      );
    }

    if (z14Control) {
      sections.push(
        `- Zone 14 & Half-Space Lockdown: Occupying Zone 14=${z14Control.defenders_occupying_zone14} | Shadowing Zone 14=${z14Control.defenders_shadowing_zone14} | Total Zone 14 Lockdown=${z14Control.total_zone14_lockdown_defenders} | Half-Space Defenders=${z14Control.half_space_defenders_count} | Central Progression Denied=${z14Control.central_progression_denied ? 'YES' : 'NO'}`
      );
    }

    if (blockers) {
      const pb = blockers.primary_blocker;
      sections.push(
        pb
          ? `- 1st_BLOCKER (Primary Container): #${pb.defender_number} ${pb.defender_name} (${pb.defender_role}) at ${pb.distance_to_ball_carrier_meters}m goal-side of ball carrier`
          : '- 1st_BLOCKER (Primary Container): None positioned directly between ball carrier and goal'
      );

      const locks = Array.isArray(blockers.lane_locks) ? blockers.lane_locks : [];
      if (locks.length > 0) {
        const lockSummaries = locks.map(
          (lk: Record<string, any>) =>
            `#${lk.defender_number} ${lk.defender_name} (${lk.defender_role}, ${lk.distance_to_ball_carrier_meters}m) severing [${(lk.blocked_target_players || []).join('; ')}]`
        );
        sections.push(`- LANE_LOCK Screeners: ${lockSummaries.join(' | ')}`);
      } else {
        sections.push('- LANE_LOCK Screeners: None active on progressive lanes');
      }
    }

    const outgoingLanes = Array.isArray(lbm?.outgoing_passing_lanes) ? lbm.outgoing_passing_lanes : [];
    if (outgoingLanes.length > 0) {
      sections.push('- Outgoing Passing Lane Classification (Low-Block Geometry):');
      for (const lane of outgoingLanes.slice(0, 8)) {
        if (lane.classification === 'blocked' && lane.interception_point) {
          sections.push(
            `  * To #${lane.target_player_number} ${lane.target_player_name} (${lane.target_zone}): blocked at (${lane.interception_point.x}, ${lane.interception_point.y}) by #${lane.blocking_defender_number} ${lane.blocking_defender_name} (${lane.distance_meters}m)`
          );
        } else if (lane.classification === 'contested') {
          sections.push(
            `  * To #${lane.target_player_number} ${lane.target_player_name} (${lane.target_zone}): contested (closingTime=${lane.closing_time_seconds ?? 'N/A'}s, ${lane.distance_meters}m)`
          );
        } else {
          sections.push(
            `  * To #${lane.target_player_number} ${lane.target_player_name} (${lane.target_zone}): sterile_open (safe lateral/backward circulation, ${lane.distance_meters}m)`
          );
        }
      }
    }
  }

  // Passing lanes and cover shadows
  const lanes = spatialInfo.passing_lanes || [];
  if (lanes.length > 0) {
    sections.push('- Passing Lane Evaluation:');
    for (const lane of lanes.slice(0, 6)) {
      const shadows = (lane.cover_shadow_defenders || []).join(', ') || 'None';
      sections.push(
        `  * To ${lane.target_player}: Status=${lane.status} | Dist=${lane.lane_distance_meters}m | Cover Shadow Cast By: ${shadows}`
      );
    }
  }

  const openOpts = spatialInfo.open_options || [];
  if (openOpts.length > 0) {
    sections.push(`- Open Escape Options: ${openOpts.join(', ')}`);
  }

  // 3. Validation & Limitations
  sections.push('\n### DATA VALIDATION & SUFFICIENCY:');
  sections.push(`- Data Sufficiency: ${validationInfo.is_sufficient ? 'Sufficient' : 'Limited'}`);
  sections.push(
    `- Confidence Level: ${validationInfo.confidence_level || 'High'} (${validationInfo.confidence_score ?? 0.85})`
  );
  const limitations = validationInfo.limitations || [];
  if (limitations.length > 0) {
    sections.push('- Identified Limitations / Missing Elements:');
    for (const lim of limitations) {
      sections.push(`  * ${lim}`);
    }
  }

  // 4. Retrieved Tactical Knowledge
  sections.push('\n### RETRIEVED THEORETICAL TACTICAL KNOWLEDGE:');
  if (knowledgeChunks && knowledgeChunks.length > 0) {
    knowledgeChunks.forEach((chunk, idx) => {
      sections.push(
        `[${idx + 1}] Source: ${chunk.documentTitle} (Topic: ${chunk.topic})\n${chunk.content}\n`
      );
    });
  } else {
    sections.push(
      'Rely on foundational football tactical theory (pressing systems, low block compactness, cover shadows, and Zone 14 screening) and state appropriate uncertainty.'
    );
  }

  // 5. User Inquiry
  sections.push('\n### USER INQUIRY:');
  const queryText =
    userQuery && userQuery.trim()
      ? userQuery.trim()
      : isLowBlockMode
        ? 'Provide a comprehensive low-block space-denial analysis evaluating block integrity, 1st_BLOCKER and LANE_LOCK containment, Zone 14 lockdown, and geometry-grounded counter-block unlocks.'
        : 'Provide a comprehensive tactical analysis breakdown of this scenario covering pressing, low-block structure, and transition dynamics.';
  sections.push(`"${queryText}"`);

  if (isLowBlockMode) {
    sections.push(
      '\n### LOW-BLOCK TACTICAL EVALUATION FOCUS:\n' +
        '1. Block Integrity & Compression: Cite exact vertical line-to-line depth, horizontal block width, goal-line depth, and Zone 14 central lockdown counts.\n' +
        '2. Ball-Carrier Containment: Explain how the exact 1st_BLOCKER delays forward carry while LANE_LOCK screeners sever progressive lanes and force sterile_open lateral/backward circulation.\n' +
        '3. Trap Triggers & Counter-Block Unlocks: Propose tactical unlocks strictly matching the computed geometry (highlight weak-side diagonal switch when weakSideSwitchAvailable is true, third-man wall passes to drag 1st_BLOCKER out of shape, or half-space overloads). Do NOT invent any player numbers, coordinates, or distances.'
    );
  }

  sections.push(
    '\nProvide your analysis formatted as a JSON object strictly conforming to the FullTacticalAnalysisReport schema:\n' +
      '{\n' +
      '  "situation_overview": { "match_phase": "...", "tactical_situation": "...", "attacking_team_setup": "...", "defending_team_setup": "...", "ball_location_summary": "...", "summary": "..." },\n' +
      '  "pressing_strategy": { "intensity": "...", "primary_objective": "...", "pressing_direction": "...", "coordination_scheme": "..." },\n' +
      '  "pressing_triggers": { "visual_triggers": [...], "tactical_traps": [...], "primary_trigger_player": "..." },\n' +
      '  "passing_lane_coverage": { "cover_shadows_active": [...], "blocked_options": [...], "contested_options": [...], "open_escape_routes": [...] },\n' +
      '  "tactical_advantages": { "compactness_advantage": "...", "turnover_potential": "...", "key_advantages": [...] },\n' +
      '  "exposed_spaces": { "exposed_zones": [...], "rest_defense_risk": "...", "key_vulnerabilities": [...] },\n' +
      '  "opposition_responses": { "recommended_counters": [...], "switch_potential": "...", "third_man_runs": "..." },\n' +
      '  "fan_watch_points": { "what_to_watch_next": "...", "key_duel_to_follow": "...", "tactical_takeaway": "..." },\n' +
      '  "confidence_and_limitations": { "confidence_score": 0.0-1.0, "confidence_level": "High|Medium|Low", "data_sufficiency": "...", "limitations": [...] },\n' +
      '  "supporting_sources": [\n' +
      '    {\n' +
      '      "document_title": "Zonal Compactness & Inter-Line Distances in Modern Pressing",\n' +
      '      "topic": "high_pressing",\n' +
      '      "author": "Arrigo Sacchi",\n' +
      '      "publication": "UEFA Pro Coaching Insights",\n' +
      '      "relevance_score": 0.92\n' +
      '    }\n' +
      '  ]\n' +
      '}\n' +
      'CRITICAL SCHEMA RULE FOR "supporting_sources": Every element in "supporting_sources" MUST be a JSON object with keys "document_title" (string), "topic" (string), optional "author" (string), optional "publication" (string), and "relevance_score" (number from 0.0 to 1.0). NEVER output plain strings in the "supporting_sources" array.'
  );

  return [
    { role: 'system', content: SYSTEM_TACTICAL_ANALYST },
    { role: 'user', content: sections.join('\n') },
  ];
}

export function buildFollowUpPrompt(params: {
  followUpQuestion: string;
  scenarioInfo: Record<string, any>;
  initialAnalysisSummary: string;
  conversationHistory: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  spatialInfo?: Record<string, any>;
  additionalKnowledge?: Array<{
    documentTitle: string;
    topic: string;
    content: string;
  }>;
  intent?: FollowUpIntent;
}): ChatMessage[] {
  const {
    followUpQuestion,
    scenarioInfo,
    initialAnalysisSummary,
    conversationHistory,
    spatialInfo,
    additionalKnowledge,
    intent = 'BOARD_ANALYSIS',
  } = params;

  const baseJsonRule =
    'Output JSON: You MUST respond with a valid JSON object strictly formatted with NO extra keys:\n' +
    '{\n' +
    '  "answer": "<concise coaching response directly answering the user query>",\n' +
    '  "relevant_players_mentioned": [...],\n' +
    '  "clarified_tactics": ["<Concept 1>", "<Concept 2>", ...]\n' +
    '}';

  let systemPrompt: string;
  if (intent === 'GENERAL_TACTICS') {
    systemPrompt =
      'You are TacticalLens Tactical AI Assistant, an experienced UEFA Pro football tactician and coaching educator.\n' +
      'The user is asking a GENERAL football tactics, coaching theory, or managerial philosophy question — NOT a request about specific player coordinates on an active match board.\n' +
      'CRITICAL OPERATING RULES:\n' +
      '1. Direct Coaching Explanation: Answer the question directly in 3 to 5 crisp, natural coaching sentences covering tactical principles, structural discipline, pressing traps, rest defense, formations, or phase transitions. Do NOT open with canned filler like "Addressing your follow-up inquiry regarding...".\n' +
      '2. NO Forced Match Coordinates: Do NOT mention or force active scenario player names, squad numbers, measured distances (e.g., 7.2m, 33.2m), or Zone 14 percentages into this answer. Treat it cleanly as general football knowledge.\n' +
      '3. Clean Metadata: Set "relevant_players_mentioned" to an empty array [] and populate "clarified_tactics" with 2 to 4 relevant tactical principles discussed.\n' +
      `4. ${baseJsonRule}`;
  } else if (intent === 'HYBRID') {
    systemPrompt =
      'You are TacticalLens Tactical AI Assistant, an elite football tactician.\n' +
      'The user is asking a HYBRID question combining general football tactical theory with how it applies to the loaded 105x68m match scenario.\n' +
      'CRITICAL OPERATING RULES:\n' +
      '1. Two-Part Structure: First explain the general football tactical principle clearly in 2 to 3 natural coaching sentences. Then add 1 to 2 concise sentences tying that principle strictly to the verified geometry, players, and metrics of the active scenario. Do NOT use canned greeting openers.\n' +
      '2. Strict Scenario Grounding for the Tie-In: Every player name, squad number, distance in meters, passing lane status, or Zone 14 metric cited in the tie-in MUST come directly from the deterministic metrics below. Never invent coordinates or numbers.\n' +
      '3. Metadata: Populate "relevant_players_mentioned" only with verified active scenario players referenced in your tie-in, and "clarified_tactics" with the key tactical concepts.\n' +
      `4. ${baseJsonRule}`;
  } else {
    systemPrompt =
      'You are TacticalLens Tactical AI Assistant, an elite football tactical analyst.\n' +
      'You analyze match scenarios using deterministic 105x68m pitch geometry, cover-shadow projections, defensive blocks, and pressing systems.\n' +
      'CRITICAL OPERATING RULES:\n' +
      '1. Direct Answer: Answer the user\'s specific question directly in 3 to 5 concise, professional sentences. Do NOT include canned greeting or opening phrases like "Addressing your follow-up inquiry regarding...". Jump straight into the tactical analysis. If the user greeting is conversational (e.g., "Hello", "Hi"), respond naturally and warmly as the TacticalLens assistant ready to answer questions about this match scenario. If the input is unintelligible or off-topic, politely prompt them to ask about the match scenario, player positioning, cover shadows, or pressing mechanics.\n' +
      '2. Deterministic Grounding: Reference the scenario\'s exact deterministic metrics: cite exact player names, squad numbers, measured distances in meters, open vs. blocked passing lanes, and specific pitch zones (e.g., Zone 14, half-spaces). Never invent coordinates or numbers.\n' +
      '3. Defensive Structure: If asked about defensive organization, bypasses, or line height, cite vertical compactness (inter-line distance in meters), Zone 14 screening ratio, and pressing triggers.\n' +
      `4. ${baseJsonRule}`;
  }

  const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt }];

  // Only inject active board scenario baseline & deterministic spatial metrics for BOARD_ANALYSIS or HYBRID
  if (intent !== 'GENERAL_TACTICS') {
    const contextSections: string[] = [];
    contextSections.push(`### SCENARIO BASELINE: ${scenarioInfo.title || 'Scenario'} (${scenarioInfo.match_phase || 'Phase'})`);
    contextSections.push(`- Attacking Team: ${scenarioInfo.attacking_team?.name || 'Attacking'} (${scenarioInfo.attacking_team?.formation || 'N/A'})`);
    contextSections.push(`- Defending Team: ${scenarioInfo.defending_team?.name || 'Defending'} (${scenarioInfo.defending_team?.formation || 'N/A'})`);
    if (scenarioInfo.ball_position) {
      contextSections.push(
        `- Ball Location: (${scenarioInfo.ball_position.x}m, ${scenarioInfo.ball_position.y}m) - Zone: ${scenarioInfo.ball_position.zone || 'Pitch'}`
      );
    }

    // Include deterministic spatial engine metrics if available
    if (spatialInfo) {
      contextSections.push('\n### DETERMINISTIC SPATIAL & TACTICAL METRICS:');

      if (spatialInfo.ball_carrier) {
        const bc = spatialInfo.ball_carrier;
        const x = bc.coordinates?.x ?? bc.position?.x ?? 'N/A';
        const y = bc.coordinates?.y ?? bc.position?.y ?? 'N/A';
        contextSections.push(`- Ball Carrier: #${bc.number} ${bc.name} (${bc.role}) at (${x}m, ${y}m), Distance to Ball: ${bc.distance_to_ball}m`);
      }

      if (spatialInfo.primary_presser) {
        const pp = spatialInfo.primary_presser;
        contextSections.push(`- Primary Presser: #${pp.number} ${pp.name} (${pp.role}), Distance to Carrier: ${pp.distance_to_ball}m`);
      }

      if (Array.isArray(spatialInfo.supporting_pressers) && spatialInfo.supporting_pressers.length > 0) {
        const sps = spatialInfo.supporting_pressers.map((p: any) => `#${p.number} ${p.name} (${p.distance_to_ball}m)`);
        contextSections.push(`- Supporting Pressers (<=15m): ${sps.join(', ')}`);
      }

      if (spatialInfo.pressing_funnel) {
        contextSections.push(`- Pressing Funnel Direction: ${spatialInfo.pressing_funnel}`);
      }

      if (Array.isArray(spatialInfo.passing_lanes) && spatialInfo.passing_lanes.length > 0) {
        const blocked = spatialInfo.passing_lanes
          .filter((l: any) => l.status === 'blocked_by_cover_shadow')
          .map((l: any) => `${l.target_player} (${l.nearest_defender_distance}m defender dist)`);
        const contested = spatialInfo.passing_lanes
          .filter((l: any) => l.status === 'contested')
          .map((l: any) => `${l.target_player} (${l.nearest_defender_distance}m defender dist)`);
        const open = spatialInfo.passing_lanes
          .filter((l: any) => l.status === 'open')
          .map((l: any) => `${l.target_player} in ${l.target_zone}`);

        contextSections.push(`- Passing Lanes - Blocked by Cover Shadow: ${blocked.length > 0 ? blocked.join(', ') : 'None'}`);
        contextSections.push(`- Passing Lanes - Contested: ${contested.length > 0 ? contested.join(', ') : 'None'}`);
        contextSections.push(`- Passing Lanes - Open Outlets: ${open.length > 0 ? open.join(', ') : 'None'}`);
      }

      if (spatialInfo.low_block_compactness) {
        const lb = spatialInfo.low_block_compactness;
        contextSections.push(
          `- Defensive Block: ${lb.haramball_rating || lb.block_classification} (Inter-line vertical distance: ${lb.inter_line_distance_meters}m, Def line avg X: ${lb.defensive_line_avg_x}m, Midfield avg X: ${lb.midfield_line_avg_x}m)`
        );
      }

      if (spatialInfo.zone14_density) {
        const z14 = spatialInfo.zone14_density;
        contextSections.push(
          `- Zone 14 Screening: ${z14.zone14_defenders_count} defenders in Zone 14, Screening Ratio: ${(z14.central_screening_ratio * 100).toFixed(0)}%, Forces Play Wide: ${z14.forces_play_wide ? 'Yes' : 'No'}`
        );
      }

      if (spatialInfo.pressing_trigger_analysis) {
        const pt = spatialInfo.pressing_trigger_analysis;
        contextSections.push(
          `- Pressing Triggers: Step-out: ${pt.has_stepped_out ? 'Yes' : 'No'}, Trigger Player: ${pt.step_out_player || 'None'}, Observation: ${pt.tactical_observation}`
        );
      }

      if (spatialInfo.lowBlockMetrics || spatialInfo.blockerAssignments || spatialInfo.zone14Control) {
        const lbm = spatialInfo.lowBlockMetrics;
        const pb = spatialInfo.blockerAssignments?.primary_blocker;
        const z14c = spatialInfo.zone14Control;
        contextSections.push(
          `- Low-Block Geometry: Vertical Depth=${lbm?.vertical_line_depth_meters ?? 'N/A'}m, Width=${lbm?.horizontal_block_width_meters ?? 'N/A'}m, 1st_BLOCKER=${pb ? `#${pb.defender_number} ${pb.defender_name} (${pb.distance_to_ball_carrier_meters}m)` : 'None'}, Zone 14 Lockdown=${z14c?.total_zone14_lockdown_defenders ?? 0}, weakSideSwitchAvailable=${Boolean(spatialInfo.weakSideSwitchAvailable)}`
        );
      }
    }

    contextSections.push(`\n### INITIAL ANALYSIS SUMMARY:\n${initialAnalysisSummary}`);

    messages.push({ role: 'system', content: contextSections.join('\n') });
  }

  // Append recent conversation history turns (pruned to last 6 for high context retention)
  const historySlice = conversationHistory.slice(-6);
  for (const msg of historySlice) {
    messages.push({ role: msg.role, content: msg.content });
  }

  // Additional retrieved theoretical knowledge if present
  if (additionalKnowledge && additionalKnowledge.length > 0) {
    let kText = '### RETRIEVED THEORETICAL TACTICAL KNOWLEDGE FOR FOLLOW-UP:\n';
    for (const chunk of additionalKnowledge) {
      kText += `- [${chunk.topic}] ${chunk.documentTitle}: ${chunk.content}\n`;
    }
    messages.push({ role: 'system', content: kText });
  }

  // Current user inquiry tailored by intent
  const userInstruction =
    intent === 'GENERAL_TACTICS'
      ? `User General Football Tactics Question: "${followUpQuestion}"\n\n` +
        'Answer directly as an experienced football tactician in 3 to 5 clear coaching sentences. Do NOT mention active match player numbers, distances, or board coordinates. Return JSON strictly with keys: answer (string), relevant_players_mentioned ([]), and clarified_tactics (list of strings).'
      : intent === 'HYBRID'
        ? `User Hybrid Tactical Question: "${followUpQuestion}"\n\n` +
          'First explain the general tactical principle in 2 to 3 natural coaching sentences, then tie it in 1 to 2 concise sentences to the verified metrics of the active scenario. Return JSON strictly with keys: answer (string), relevant_players_mentioned (list of strings), and clarified_tactics (list of strings).'
        : `User Follow-up Question: "${followUpQuestion}"\n\n` +
          'Answer directly. If tactical, respond in 3 to 5 sentences referencing exact players, numbers, distances, and tactical metrics from the scenario. If conversational (greeting, hello, etc.), respond naturally and warmly as the match tactical analyst. Return JSON strictly with keys: answer (string), relevant_players_mentioned (list of strings), and clarified_tactics (list of strings).';

  messages.push({
    role: 'user',
    content: userInstruction,
  });

  return messages;
}
