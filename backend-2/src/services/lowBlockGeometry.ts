import {
  PITCH_LENGTH,
  PITCH_WIDTH,
  type Point2D,
  clamp,
  euclideanDist,
  get18Zone,
  pointToSegmentDistance,
} from '../engine/pitchZones.js';

export interface GeometryPlayerInput {
  id?: string;
  name?: string;
  number?: number;
  role?: string;
  position?: { x?: number; y?: number };
}

export interface LowBlockPassingLane {
  target_player_id?: string;
  target_player_name: string;
  target_player_number: number;
  target_zone: string;
  distance_meters: number;
  classification: 'blocked' | 'contested' | 'sterile_open';
  closing_time_seconds: number | null;
  interception_point: Point2D | null;
  blocking_defender_id: string | null;
  blocking_defender_number: number | null;
  blocking_defender_name: string | null;
}

export interface LowBlockMetrics {
  vertical_line_depth_meters: number;
  horizontal_block_width_meters: number;
  avg_block_depth_from_goal_meters: number;
  backline_depth_from_goal_meters: number;
  defending_goal_x: 0 | 105;
  is_low_block: boolean;
  weak_side_unscreened_width_meters: number;
  weak_side_target_flank: 'left' | 'right';
  outgoing_passing_lanes: LowBlockPassingLane[];
}

export interface BlockerAssignmentItem {
  assignment_type: '1st_BLOCKER' | 'LANE_LOCK';
  defender_id?: string;
  defender_number: number;
  defender_name: string;
  defender_role: string;
  distance_to_ball_carrier_meters: number;
  blocked_target_players: string[];
}

export interface BlockerAssignments {
  primary_blocker: BlockerAssignmentItem | null;
  lane_locks: BlockerAssignmentItem[];
}

export interface Zone14Control {
  defenders_occupying_zone14: number;
  defenders_shadowing_zone14: number;
  total_zone14_lockdown_defenders: number;
  half_space_defenders_count: number;
  central_progression_denied: boolean;
}

export interface LowBlockGeometryResult {
  lowBlockMetrics: LowBlockMetrics;
  blockerAssignments: BlockerAssignments;
  zone14Control: Zone14Control;
  weakSideSwitchAvailable: boolean;
}

interface NormalizedPlayer {
  id?: string;
  name: string;
  number: number;
  role: string;
  pos: Point2D;
}

const DEFENSIVE_LINE_ROLES = new Set(['CB', 'LCB', 'RCB', 'LB', 'RB', 'LWB', 'RWB', 'DF', 'SW']);
const MIDFIELD_LINE_ROLES = new Set(['DM', 'CM', 'AM', 'LM', 'RM', 'MF', 'LW', 'RW']);

const INTERCEPTION_RADIUS_METERS = 2.8;
const COVER_SHADOW_MAX_HALF_WIDTH_METERS = 3.8;
const COVER_SHADOW_COS_THRESHOLD = 0.945; // ~19 deg half-angle cone behind defender
const COVER_SHADOW_MAX_DEPTH_METERS = 22.0;
const DEFENDER_CLOSING_SPEED_MPS = 7.0;
const CONTESTED_CLOSING_TIME_SEC = 1.5;
const WEAK_SIDE_SWITCH_THRESHOLD_METERS = 18.0;

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizePlayers(players: GeometryPlayerInput[]): NormalizedPlayer[] {
  return players.map((p, idx) => ({
    id: p.id,
    name: p.name?.trim() || `Player ${idx + 1}`,
    number: Number(p.number ?? 0),
    role: (p.role ?? 'PLAYER').toUpperCase(),
    pos: {
      x: Number(p.position?.x ?? 0),
      y: Number(p.position?.y ?? 0),
    },
  }));
}

/**
 * Resolves which goal line (x = 0 or x = 105) the defending team protects.
 */
export function resolveDefendingGoalX(
  defPlayers: NormalizedPlayer[],
  avgDefX: number
): 0 | 105 {
  const gk = defPlayers.find((d) => d.role === 'GK');
  if (gk) {
    return gk.pos.x >= PITCH_LENGTH / 2 ? 105 : 0;
  }
  return avgDefX >= PITCH_LENGTH / 2 ? 105 : 0;
}

function distFromGoalLine(x: number, defendingGoalX: 0 | 105): number {
  return defendingGoalX === 105 ? PITCH_LENGTH - x : x;
}

function splitDefensiveBanks(
  outfieldDef: NormalizedPlayer[],
  defendingGoalXHint?: 0 | 105
): { backline: NormalizedPlayer[]; midfieldBank: NormalizedPlayer[] } {
  let backline = outfieldDef.filter((d) => DEFENSIVE_LINE_ROLES.has(d.role));
  let midfieldBank = outfieldDef.filter((d) => MIDFIELD_LINE_ROLES.has(d.role));

  if (backline.length === 0 && midfieldBank.length === 0) {
    const sorted = [...outfieldDef].sort((a, b) =>
      defendingGoalXHint === 105 ? b.pos.x - a.pos.x : a.pos.x - b.pos.x
    );
    const half = Math.max(1, Math.floor(sorted.length / 2));
    backline = sorted.slice(0, half);
    midfieldBank = sorted.slice(half);
  } else if (backline.length === 0) {
    backline = midfieldBank;
  } else if (midfieldBank.length === 0) {
    midfieldBank = backline;
  }

  return { backline, midfieldBank };
}

/**
 * Evaluates whether a defender intercepts a passing lane via direct interception radius
 * or cover-shadow cone, returning projection parameter t and interception coordinates.
 */
function findLaneObstruction(
  carrierPos: Point2D,
  targetPos: Point2D,
  defenders: NormalizedPlayer[]
): {
  defender: NormalizedPlayer;
  t: number;
  interceptionPoint: Point2D;
} | null {
  const laneDx = targetPos.x - carrierPos.x;
  const laneDy = targetPos.y - carrierPos.y;
  const laneDist = Math.hypot(laneDx, laneDy);
  if (laneDist < 0.1) return null;

  const laneUx = laneDx / laneDist;
  const laneUy = laneDy / laneDist;

  let earliest: { defender: NormalizedPlayer; t: number; interceptionPoint: Point2D } | null = null;

  for (const def of defenders) {
    const { dist: perpDist, t } = pointToSegmentDistance(
      def.pos.x,
      def.pos.y,
      carrierPos.x,
      carrierPos.y,
      targetPos.x,
      targetPos.y
    );

    if (t < 0.08 || t > 0.92) continue;

    const directInterception = perpDist <= INTERCEPTION_RADIUS_METERS;

    let coverShadowHit = false;
    const defDx = def.pos.x - carrierPos.x;
    const defDy = def.pos.y - carrierPos.y;
    const defDist = Math.hypot(defDx, defDy);

    if (
      defDist > 0.5 &&
      perpDist <= COVER_SHADOW_MAX_HALF_WIDTH_METERS &&
      laneDist >= defDist &&
      laneDist - defDist <= COVER_SHADOW_MAX_DEPTH_METERS
    ) {
      const cosAngle = (defDx * laneUx + defDy * laneUy) / defDist;
      if (cosAngle >= COVER_SHADOW_COS_THRESHOLD) {
        coverShadowHit = true;
      }
    }

    if (directInterception || coverShadowHit) {
      if (!earliest || t < earliest.t) {
        earliest = {
          defender: def,
          t,
          interceptionPoint: {
            x: clamp(round1(carrierPos.x + t * laneDx), 0.0, PITCH_LENGTH),
            y: clamp(round1(carrierPos.y + t * laneDy), 0.0, PITCH_WIDTH),
          },
        };
      }
    }
  }

  return earliest;
}

/**
 * Computes pure deterministic low-block ("haramball") compactness, Zone 14 lockdown,
 * 1st_BLOCKER / LANE_LOCK assignments, outgoing pass classification, and weak-side switch
 * availability on canonical 105x68m pitch coordinates.
 */
export function analyzeLowBlockGeometry(scenarioData: Record<string, unknown>): LowBlockGeometryResult {
  const ball = (scenarioData.ball_position as Record<string, unknown>) || {};
  const ballPos: Point2D = {
    x: Number(ball.x ?? 52.5),
    y: Number(ball.y ?? 34.0),
  };

  const attTeam = (scenarioData.attacking_team as Record<string, unknown>) || {};
  const defTeam = (scenarioData.defending_team as Record<string, unknown>) || {};

  const attPlayers = normalizePlayers(
    Array.isArray(attTeam.players) ? (attTeam.players as GeometryPlayerInput[]) : []
  );
  const defPlayers = normalizePlayers(
    Array.isArray(defTeam.players) ? (defTeam.players as GeometryPlayerInput[]) : []
  );

  if (attPlayers.length === 0 || defPlayers.length === 0) {
    throw new Error('Insufficient players to execute low-block geometry analysis.');
  }

  const outfieldDef = defPlayers.filter((d) => d.role !== 'GK');
  const activeDefenders = outfieldDef.length > 0 ? outfieldDef : defPlayers;

  const avgDefX =
    activeDefenders.reduce((sum, d) => sum + d.pos.x, 0) / activeDefenders.length;
  const defendingGoalX = resolveDefendingGoalX(defPlayers, avgDefX);
  const defendingGoalPos: Point2D = { x: defendingGoalX, y: PITCH_WIDTH / 2 };

  // 1. Block Compactness Metrics
  const { backline, midfieldBank } = splitDefensiveBanks(activeDefenders, defendingGoalX);
  const backlineAvgX = backline.reduce((sum, d) => sum + d.pos.x, 0) / backline.length;
  const midfieldAvgX = midfieldBank.reduce((sum, d) => sum + d.pos.x, 0) / midfieldBank.length;

  const verticalLineDepthMeters = round1(Math.abs(midfieldAvgX - backlineAvgX));
  const defYs = activeDefenders.map((d) => d.pos.y);
  const horizontalBlockWidthMeters = round1(Math.max(...defYs) - Math.min(...defYs));
  const avgBlockDepthFromGoalMeters = round1(
    activeDefenders.reduce((sum, d) => sum + distFromGoalLine(d.pos.x, defendingGoalX), 0) /
      activeDefenders.length
  );
  const backlineDepthFromGoalMeters = round1(distFromGoalLine(backlineAvgX, defendingGoalX));
  const isLowBlock = backlineDepthFromGoalMeters <= 32.0;

  // 2. Ball Carrier & Outgoing Passing Lane Classification
  const sortedAtt = [...attPlayers].sort(
    (a, b) => euclideanDist(a.pos, ballPos) - euclideanDist(b.pos, ballPos)
  );
  const carrier = sortedAtt[0];

  const outgoingLanes: LowBlockPassingLane[] = [];
  const laneLockMap = new Map<
    string,
    { defender: NormalizedPlayer; blockedTargets: string[]; distToCarrier: number }
  >();

  for (let i = 1; i < sortedAtt.length; i++) {
    const target = sortedAtt[i];
    if (target.role === 'GK') continue;

    const laneDistanceMeters = round1(euclideanDist(carrier.pos, target.pos));
    const zoneInfo = get18Zone(target.pos.x, target.pos.y);
    const targetLabel = `#${target.number} ${target.name} (${target.role})`;

    const progressGain =
      defendingGoalX === 105
        ? target.pos.x - carrier.pos.x
        : carrier.pos.x - target.pos.x;

    const obstruction = findLaneObstruction(carrier.pos, target.pos, activeDefenders);

    if (obstruction) {
      outgoingLanes.push({
        target_player_id: target.id,
        target_player_name: target.name,
        target_player_number: target.number,
        target_zone: zoneInfo.name,
        distance_meters: laneDistanceMeters,
        classification: 'blocked',
        closing_time_seconds: null,
        interception_point: obstruction.interceptionPoint,
        blocking_defender_id: obstruction.defender.id ?? null,
        blocking_defender_number: obstruction.defender.number,
        blocking_defender_name: obstruction.defender.name,
      });

      const isProgressiveAngle =
        progressGain > 0 ||
        distFromGoalLine(target.pos.x, defendingGoalX) < backlineDepthFromGoalMeters + 10.0;

      if (isProgressiveAngle) {
        const key = obstruction.defender.id ?? `${obstruction.defender.number}-${obstruction.defender.name}`;
        const existing = laneLockMap.get(key);
        if (existing) {
          existing.blockedTargets.push(targetLabel);
        } else {
          laneLockMap.set(key, {
            defender: obstruction.defender,
            blockedTargets: [targetLabel],
            distToCarrier: round1(euclideanDist(obstruction.defender.pos, carrier.pos)),
          });
        }
      }
      continue;
    }

    const nearestDefenderDist = Math.min(
      ...activeDefenders.map((d) => euclideanDist(target.pos, d.pos))
    );
    const closingTimeSeconds = round2(nearestDefenderDist / DEFENDER_CLOSING_SPEED_MPS);
    const penetratesCentralBlock =
      zoneInfo.isCentral &&
      progressGain >= 4.0 &&
      distFromGoalLine(target.pos.x, defendingGoalX) <= backlineDepthFromGoalMeters + 16.0;

    const classification: LowBlockPassingLane['classification'] =
      closingTimeSeconds <= CONTESTED_CLOSING_TIME_SEC ||
      (penetratesCentralBlock && closingTimeSeconds <= 2.0)
        ? 'contested'
        : 'sterile_open';

    outgoingLanes.push({
      target_player_id: target.id,
      target_player_name: target.name,
      target_player_number: target.number,
      target_zone: zoneInfo.name,
      distance_meters: laneDistanceMeters,
      classification,
      closing_time_seconds: closingTimeSeconds,
      interception_point: null,
      blocking_defender_id: null,
      blocking_defender_number: null,
      blocking_defender_name: null,
    });
  }

  // 3. Blocker Assignments: 1st_BLOCKER & LANE_LOCK
  const goalVecX = defendingGoalPos.x - carrier.pos.x;
  const goalVecY = defendingGoalPos.y - carrier.pos.y;
  const carrierGoalDist = Math.hypot(goalVecX, goalVecY);

  const blockerCandidates = activeDefenders
    .map((def) => {
      const distToCarrier = euclideanDist(def.pos, carrier.pos);
      const distToGoal = euclideanDist(def.pos, defendingGoalPos);
      const defVecX = def.pos.x - carrier.pos.x;
      const defVecY = def.pos.y - carrier.pos.y;
      const dotGoal = defVecX * goalVecX + defVecY * goalVecY;
      const { dist: rayOffset } = pointToSegmentDistance(
        def.pos.x,
        def.pos.y,
        carrier.pos.x,
        carrier.pos.y,
        defendingGoalPos.x,
        defendingGoalPos.y
      );

      const isGoalSide = dotGoal > 0 && distToGoal < carrierGoalDist;
      const inPreferredScreeningBand = distToCarrier >= 2.5 && distToCarrier <= 8.5;

      return {
        def,
        distToCarrier,
        rayOffset,
        isGoalSide,
        inPreferredScreeningBand,
        score: distToCarrier + rayOffset * 0.6,
      };
    })
    .filter((c) => c.isGoalSide)
    .sort((a, b) => {
      if (a.inPreferredScreeningBand !== b.inPreferredScreeningBand) {
        return a.inPreferredScreeningBand ? -1 : 1;
      }
      return a.score - b.score;
    });

  const firstBlockerCandidate = blockerCandidates[0] ?? null;
  const primaryBlocker: BlockerAssignmentItem | null = firstBlockerCandidate
    ? {
        assignment_type: '1st_BLOCKER',
        defender_id: firstBlockerCandidate.def.id,
        defender_number: firstBlockerCandidate.def.number,
        defender_name: firstBlockerCandidate.def.name,
        defender_role: firstBlockerCandidate.def.role,
        distance_to_ball_carrier_meters: round1(firstBlockerCandidate.distToCarrier),
        blocked_target_players: [],
      }
    : null;

  const laneLocks: BlockerAssignmentItem[] = Array.from(laneLockMap.values()).map((entry) => ({
    assignment_type: 'LANE_LOCK',
    defender_id: entry.defender.id,
    defender_number: entry.defender.number,
    defender_name: entry.defender.name,
    defender_role: entry.defender.role,
    distance_to_ball_carrier_meters: entry.distToCarrier,
    blocked_target_players: entry.blockedTargets,
  }));

  // 4. Zone 14 & Half-Space Lockdown
  const z14MinX = defendingGoalX === 105 ? 70.0 : 16.5;
  const z14MaxX = defendingGoalX === 105 ? 88.5 : 35.0;
  const z14MidX = (z14MinX + z14MaxX) / 2;
  const centralMinY = 22.67;
  const centralMaxY = 45.33;

  const zone14SamplePoints: Point2D[] = [
    { x: z14MidX, y: 26.0 },
    { x: z14MidX, y: 34.0 },
    { x: z14MidX, y: 42.0 },
  ];

  let occupyingZ14 = 0;
  let shadowingZ14 = 0;
  let halfSpaceCount = 0;

  for (const def of activeDefenders) {
    const inZ14 =
      def.pos.x >= z14MinX &&
      def.pos.x <= z14MaxX &&
      def.pos.y >= centralMinY &&
      def.pos.y <= centralMaxY;

    if (inZ14) {
      occupyingZ14 += 1;
    } else {
      const castsShadowAcrossZ14 = zone14SamplePoints.some(
        (pt) => findLaneObstruction(carrier.pos, pt, [def]) !== null
      );
      if (castsShadowAcrossZ14) {
        shadowingZ14 += 1;
      }
    }

    const inHalfSpaceY =
      (def.pos.y >= 11.33 && def.pos.y < centralMinY) ||
      (def.pos.y > centralMaxY && def.pos.y <= 56.67);
    if (inHalfSpaceY && distFromGoalLine(def.pos.x, defendingGoalX) <= 45.0) {
      halfSpaceCount += 1;
    }
  }

  const totalZ14Lockdown = occupyingZ14 + shadowingZ14;
  const centralDefRatio =
    activeDefenders.filter((d) => d.pos.y >= centralMinY && d.pos.y <= centralMaxY).length /
    activeDefenders.length;
  const centralProgressionDenied =
    totalZ14Lockdown >= 2 || (occupyingZ14 >= 1 && centralDefRatio >= 0.5);

  // 5. Weak-Side Switch Availability
  const weakSideTargetFlank: 'left' | 'right' = carrier.pos.y < PITCH_WIDTH / 2 ? 'right' : 'left';
  const weakSideUnscreenedWidthMeters =
    weakSideTargetFlank === 'right'
      ? round1(Math.max(0, PITCH_WIDTH - Math.max(...defYs)))
      : round1(Math.max(0, Math.min(...defYs)));
  const weakSideSwitchAvailable =
    weakSideUnscreenedWidthMeters > WEAK_SIDE_SWITCH_THRESHOLD_METERS;

  return {
    lowBlockMetrics: {
      vertical_line_depth_meters: verticalLineDepthMeters,
      horizontal_block_width_meters: horizontalBlockWidthMeters,
      avg_block_depth_from_goal_meters: avgBlockDepthFromGoalMeters,
      backline_depth_from_goal_meters: backlineDepthFromGoalMeters,
      defending_goal_x: defendingGoalX,
      is_low_block: isLowBlock,
      weak_side_unscreened_width_meters: weakSideUnscreenedWidthMeters,
      weak_side_target_flank: weakSideTargetFlank,
      outgoing_passing_lanes: outgoingLanes,
    },
    blockerAssignments: {
      primary_blocker: primaryBlocker,
      lane_locks: laneLocks,
    },
    zone14Control: {
      defenders_occupying_zone14: occupyingZ14,
      defenders_shadowing_zone14: shadowingZ14,
      total_zone14_lockdown_defenders: totalZ14Lockdown,
      half_space_defenders_count: halfSpaceCount,
      central_progression_denied: centralProgressionDenied,
    },
    weakSideSwitchAvailable,
  };
}
