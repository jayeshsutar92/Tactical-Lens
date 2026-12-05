import type { PassingLaneMetric, SpatialMetrics } from '../types/analysis.ts'
import type { BallPosition, Player, TeamTacticalSetup } from '../types/scenario.ts'
import { PITCH_LENGTH, PITCH_WIDTH, clamp, getPitchZone } from './zones.ts'

export type PassingLaneVisualStatus = 'open' | 'contested' | 'blocked_by_cover_shadow'

export interface PitchPoint {
  x: number
  y: number
}

export interface CoverShadowCone {
  defenderId: string
  defenderLabel: string
  apexLeft: PitchPoint
  apexRight: PitchPoint
  farLeft: PitchPoint
  farRight: PitchPoint
}

export interface ResolvedPassingLane {
  metric: PassingLaneMetric
  index: number
  status: PassingLaneVisualStatus
  lowBlockClassification?: 'blocked' | 'contested' | 'sterile_open'
  origin: PitchPoint
  target: PitchPoint
  interceptPoint: PitchPoint | null
  blockingDefenderLabel: string | null
}

function distance(a: PitchPoint, b: PitchPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

function projectOntoSegment(
  point: PitchPoint,
  segStart: PitchPoint,
  segEnd: PitchPoint,
): { t: number; closest: PitchPoint; perpDistance: number } {
  const dx = segEnd.x - segStart.x
  const dy = segEnd.y - segStart.y
  const lenSq = dx * dx + dy * dy

  if (lenSq < 1e-6) {
    return { t: 0, closest: { ...segStart }, perpDistance: distance(point, segStart) }
  }

  const rawT = ((point.x - segStart.x) * dx + (point.y - segStart.y) * dy) / lenSq
  const t = clamp(rawT, 0, 1)
  const closest = {
    x: segStart.x + t * dx,
    y: segStart.y + t * dy,
  }
  return {
    t: rawT,
    closest,
    perpDistance: distance(point, closest),
  }
}

function normalizeStatus(rawStatus: string): PassingLaneVisualStatus {
  const lower = rawStatus.toLowerCase()
  if (lower.includes('block')) return 'blocked_by_cover_shadow'
  if (lower.includes('contest')) return 'contested'
  return 'open'
}

function matchPlayerByLabel(players: Player[], label: string): Player | undefined {
  if (!label) return undefined
  const numMatch = /#?(\d+)/.exec(label)
  if (numMatch) {
    const num = parseInt(numMatch[1], 10)
    const byNumber = players.find((p) => p.number === num)
    if (byNumber) return byNumber
  }

  const cleaned = label.replace(/#\d+/g, '').trim().toLowerCase()
  if (!cleaned) return undefined

  return players.find((p) => {
    const fullName = p.name.toLowerCase()
    const lastName = fullName.split(' ').pop() || ''
    return fullName === cleaned || lastName === cleaned || fullName.includes(cleaned)
  })
}

export function findBallCarrier(
  attackingTeam: TeamTacticalSetup,
  ballPosition: BallPosition,
  spatialMetrics?: SpatialMetrics,
): Player | undefined {
  if (spatialMetrics?.ball_carrier) {
    const byMetric = attackingTeam.players.find(
      (p) =>
        (spatialMetrics.ball_carrier?.number !== undefined &&
          p.number === spatialMetrics.ball_carrier.number) ||
        (spatialMetrics.ball_carrier?.name &&
          p.name.toLowerCase() === spatialMetrics.ball_carrier.name.toLowerCase()),
    )
    if (byMetric) return byMetric
  }

  let closest: Player | undefined
  let minDist = Infinity
  for (const player of attackingTeam.players) {
    const d = distance(player.position, ballPosition)
    if (d < minDist) {
      minDist = d
      closest = player
    }
  }
  return closest
}

function computeInterceptionPoint(
  origin: PitchPoint,
  target: PitchPoint,
  defenders: Player[],
  preferredDefenderLabels: string[],
): { interceptPoint: PitchPoint; defender: Player | null } {
  const preferredDefenders = preferredDefenderLabels
    .map((lbl) => matchPlayerByLabel(defenders, lbl))
    .filter((d): d is Player => Boolean(d))

  const candidates = preferredDefenders.length > 0 ? preferredDefenders : defenders
  const segLen = distance(origin, target)

  let bestDefender: Player | null = null
  let bestScore = Infinity
  let bestRawT = 0.5

  for (const def of candidates) {
    const proj = projectOntoSegment(def.position, origin, target)
    // Prefer defenders actually lying between ball carrier and target
    if (proj.t >= 0.04 && proj.t <= 0.94) {
      const score = proj.perpDistance
      if (score < bestScore) {
        bestScore = score
        bestDefender = def
        bestRawT = proj.t
      }
    }
  }

  if (!bestDefender || segLen < 1e-3) {
    return {
      interceptPoint: {
        x: (origin.x + target.x) / 2,
        y: (origin.y + target.y) / 2,
      },
      defender: bestDefender,
    }
  }

  // Terminate the blocked pass inside the defender's cover shadow slightly downstream of the defender,
  // while keeping a safe minimum clearance from both ball carrier and target node circles.
  const minClearanceT = Math.min(0.45, 4.2 / segLen)
  const maxClearanceT = Math.max(0.55, 1 - 4.2 / segLen)
  const shadowOffsetT = 1.6 / segLen
  const clampedT = clamp(bestRawT + shadowOffsetT, minClearanceT, maxClearanceT)

  return {
    interceptPoint: {
      x: origin.x + clampedT * (target.x - origin.x),
      y: origin.y + clampedT * (target.y - origin.y),
    },
    defender: bestDefender,
  }
}

function resolveLaneTargetPoint(
  lane: PassingLaneMetric,
  attackingPlayers: Player[],
): PitchPoint | null {
  const coordMatch = /x=([\d.]+),\s*y=([\d.]+)/.exec(lane.target_zone)
  if (coordMatch) {
    return {
      x: parseFloat(coordMatch[1]),
      y: parseFloat(coordMatch[2]),
    }
  }

  const matchedPlayer = matchPlayerByLabel(attackingPlayers, lane.target_player)
  if (matchedPlayer) {
    return {
      x: matchedPlayer.position.x,
      y: matchedPlayer.position.y,
    }
  }

  return null
}

/**
 * Resolves passing lanes either from backend SpatialMetrics (matching coordinates or player labels)
 * or computes live deterministic passing lanes directly from current player/ball coordinates.
 */
export function resolvePassingLanes(
  attackingTeam: TeamTacticalSetup,
  defendingTeam: TeamTacticalSetup,
  ballPosition: BallPosition,
  spatialMetrics?: SpatialMetrics,
): ResolvedPassingLane[] {
  const origin: PitchPoint = { x: ballPosition.x, y: ballPosition.y }

  // 1. Prefer Phase 1 lowBlockMetrics outgoing_passing_lanes when available (exact interception coords & classifications)
  if (
    spatialMetrics?.lowBlockMetrics?.outgoing_passing_lanes &&
    spatialMetrics.lowBlockMetrics.outgoing_passing_lanes.length > 0
  ) {
    const carrier = findBallCarrier(attackingTeam, ballPosition, spatialMetrics)
    const carrierOrigin = carrier ? carrier.position : origin
    const resolved: ResolvedPassingLane[] = []

    spatialMetrics.lowBlockMetrics.outgoing_passing_lanes.forEach((lbLane, idx) => {
      const targetPlayer = attackingTeam.players.find(
        (p) =>
          (lbLane.target_player_id && p.id === lbLane.target_player_id) ||
          p.number === lbLane.target_player_number,
      )
      if (!targetPlayer) return

      const status: PassingLaneVisualStatus =
        lbLane.classification === 'blocked'
          ? 'blocked_by_cover_shadow'
          : lbLane.classification === 'contested'
            ? 'contested'
            : 'open'

      const defenderLabel =
        lbLane.blocking_defender_number !== null && lbLane.blocking_defender_name
          ? `#${lbLane.blocking_defender_number} ${lbLane.blocking_defender_name}`
          : lbLane.blocking_defender_name ?? null

      const metricStatus: PassingLaneMetric['status'] =
        lbLane.classification === 'blocked'
          ? 'blocked_by_cover_shadow'
          : lbLane.classification === 'contested'
            ? 'contested'
            : 'open'

      const nearestEst =
        lbLane.closing_time_seconds !== null ? Math.round(lbLane.closing_time_seconds * 7 * 10) / 10 : 2.5

      resolved.push({
        metric: {
          target_player: `#${lbLane.target_player_number} ${lbLane.target_player_name}`,
          target_zone: lbLane.target_zone,
          lane_distance_meters: lbLane.distance_meters,
          status: metricStatus,
          cover_shadow_defenders: defenderLabel ? [defenderLabel] : [],
          nearest_defender_distance: nearestEst,
        },
        index: idx,
        status,
        lowBlockClassification: lbLane.classification,
        origin: { x: carrierOrigin.x, y: carrierOrigin.y },
        target: { x: targetPlayer.position.x, y: targetPlayer.position.y },
        interceptPoint:
          status === 'blocked_by_cover_shadow'
            ? lbLane.interception_point ??
              computeInterceptionPoint(
                carrierOrigin,
                targetPlayer.position,
                defendingTeam.players,
                defenderLabel ? [defenderLabel] : [],
              ).interceptPoint
            : null,
        blockingDefenderLabel: defenderLabel,
      })
    })

    if (resolved.length > 0) {
      return resolved
    }
  }

  // 2. Fall back to standard backend SpatialMetrics passing_lanes when available
  if (spatialMetrics?.passing_lanes && spatialMetrics.passing_lanes.length > 0) {
    const resolved: ResolvedPassingLane[] = []

    spatialMetrics.passing_lanes.forEach((lane, idx) => {
      const target = resolveLaneTargetPoint(lane, attackingTeam.players)
      if (!target) return

      const status = normalizeStatus(lane.status)
      if (status === 'blocked_by_cover_shadow') {
        const { interceptPoint, defender } = computeInterceptionPoint(
          origin,
          target,
          defendingTeam.players,
          lane.cover_shadow_defenders || [],
        )
        resolved.push({
          metric: lane,
          index: idx,
          status,
          origin,
          target,
          interceptPoint,
          blockingDefenderLabel:
            lane.cover_shadow_defenders?.[0] ||
            (defender ? `#${defender.number} ${defender.name}` : null),
        })
      } else {
        resolved.push({
          metric: lane,
          index: idx,
          status,
          origin,
          target,
          interceptPoint: null,
          blockingDefenderLabel: null,
        })
      }
    })

    return resolved
  }

  // 2. Live client-side spatial computation (e.g., Scenario Builder real-time dragging)
  const carrier = findBallCarrier(attackingTeam, ballPosition)
  const candidateReceivers = attackingTeam.players
    .filter((p) => p.id !== carrier?.id)
    .map((player) => ({
      player,
      dist: distance(origin, player.position),
    }))
    .filter((entry) => entry.dist >= 3.0 && entry.dist <= 64.0)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 7)

  const liveLanes: ResolvedPassingLane[] = []

  candidateReceivers.forEach(({ player, dist }, idx) => {
    const target: PitchPoint = { x: player.position.x, y: player.position.y }

    let blockingDefender: Player | null = null
    let blockingRawT = 0.5
    let bestBlockingPerp = Infinity
    let nearestDefenderDist = Infinity

    for (const def of defendingTeam.players) {
      const proj = projectOntoSegment(def.position, origin, target)
      const distToReceiver = distance(def.position, target)
      const effectiveDist =
        proj.t >= 0.04 && proj.t <= 0.98
          ? Math.min(proj.perpDistance, distToReceiver)
          : distToReceiver

      if (effectiveDist < nearestDefenderDist) {
        nearestDefenderDist = effectiveDist
      }

      // Cover shadow cone behind defender: starts ~2.4m wide and widens slightly with depth
      if (proj.t >= 0.05 && proj.t <= 0.92) {
        const shadowHalfWidth = Math.min(3.8, 2.3 + proj.t * 1.6)
        if (proj.perpDistance <= shadowHalfWidth && proj.perpDistance < bestBlockingPerp) {
          bestBlockingPerp = proj.perpDistance
          blockingDefender = def
          blockingRawT = proj.t
        }
      }
    }

    let status: PassingLaneVisualStatus = 'open'
    let interceptPoint: PitchPoint | null = null
    const coverShadowDefenders: string[] = []

    if (blockingDefender) {
      status = 'blocked_by_cover_shadow'
      coverShadowDefenders.push(`#${blockingDefender.number} ${blockingDefender.name}`)
      const minClearanceT = Math.min(0.45, 4.2 / dist)
      const maxClearanceT = Math.max(0.55, 1 - 4.2 / dist)
      const clampedT = clamp(blockingRawT + 1.6 / dist, minClearanceT, maxClearanceT)
      interceptPoint = {
        x: origin.x + clampedT * (target.x - origin.x),
        y: origin.y + clampedT * (target.y - origin.y),
      }
    } else if (nearestDefenderDist <= 5.4) {
      status = 'contested'
    }

    liveLanes.push({
      metric: {
        target_player: `#${player.number} ${player.name}`,
        target_zone: getPitchZone(target.x, target.y),
        lane_distance_meters: Math.round(dist * 10) / 10,
        status,
        cover_shadow_defenders: coverShadowDefenders,
        nearest_defender_distance: Math.round(nearestDefenderDist * 10) / 10,
      },
      index: idx,
      status,
      origin,
      target,
      interceptPoint,
      blockingDefenderLabel: coverShadowDefenders[0] ?? null,
    })
  })

  return liveLanes
}

/**
 * Computes cover-shadow cone polygons cast away from the ball by active pressers and blocking defenders.
 */
export function computeCoverShadowCones(
  defendingTeam: TeamTacticalSetup,
  ballPosition: BallPosition,
  resolvedLanes: ResolvedPassingLane[],
  spatialMetrics?: SpatialMetrics,
): CoverShadowCone[] {
  const defenderMap = new Map<string, Player>()

  if (spatialMetrics?.primary_presser) {
    const primary = defendingTeam.players.find(
      (p) =>
        p.id === spatialMetrics.primary_presser?.id ||
        p.number === spatialMetrics.primary_presser?.number,
    )
    if (primary) defenderMap.set(primary.id, primary)
  }

  if (spatialMetrics?.supporting_pressers) {
    for (const sp of spatialMetrics.supporting_pressers) {
      const matched = defendingTeam.players.find(
        (p) => p.id === sp.id || p.number === sp.number,
      )
      if (matched) defenderMap.set(matched.id, matched)
    }
  }

  if (spatialMetrics?.blockerAssignments?.primary_blocker) {
    const pb = spatialMetrics.blockerAssignments.primary_blocker
    const matched = defendingTeam.players.find(
      (p) => (pb.defender_id && p.id === pb.defender_id) || p.number === pb.defender_number,
    )
    if (matched) defenderMap.set(matched.id, matched)
  }

  if (spatialMetrics?.blockerAssignments?.lane_locks) {
    for (const lock of spatialMetrics.blockerAssignments.lane_locks) {
      const matched = defendingTeam.players.find(
        (p) => (lock.defender_id && p.id === lock.defender_id) || p.number === lock.defender_number,
      )
      if (matched) defenderMap.set(matched.id, matched)
    }
  }

  for (const lane of resolvedLanes) {
    if (lane.status === 'blocked_by_cover_shadow' && lane.blockingDefenderLabel) {
      const matched = matchPlayerByLabel(defendingTeam.players, lane.blockingDefenderLabel)
      if (matched) defenderMap.set(matched.id, matched)
    }
  }

  // Fallback when no analysis metrics exist: nearest outfield presser within 16m casts a cover shadow
  if (defenderMap.size === 0) {
    let nearest: Player | undefined
    let minDist = 16.0
    for (const def of defendingTeam.players) {
      if (def.role === 'GK') continue
      const d = distance(def.position, ballPosition)
      if (d < minDist) {
        minDist = d
        nearest = def
      }
    }
    if (nearest) defenderMap.set(nearest.id, nearest)
  }

  const cones: CoverShadowCone[] = []
  const coneLength = 15.0
  const halfSpreadRad = 0.27
  const bodyHalfWidth = 1.1

  defenderMap.forEach((def) => {
    const dx = def.position.x - ballPosition.x
    const dy = def.position.y - ballPosition.y
    const dist = Math.hypot(dx, dy)
    if (dist < 0.5) return

    const angle = Math.atan2(dy, dx)
    const perpX = -Math.sin(angle) * bodyHalfWidth
    const perpY = Math.cos(angle) * bodyHalfWidth

    const clampPoint = (pt: PitchPoint): PitchPoint => ({
      x: clamp(pt.x, 0, PITCH_LENGTH),
      y: clamp(pt.y, 0, PITCH_WIDTH),
    })

    cones.push({
      defenderId: def.id,
      defenderLabel: `#${def.number} ${def.name}`,
      apexLeft: clampPoint({ x: def.position.x + perpX, y: def.position.y + perpY }),
      apexRight: clampPoint({ x: def.position.x - perpX, y: def.position.y - perpY }),
      farLeft: clampPoint({
        x: def.position.x + Math.cos(angle + halfSpreadRad) * coneLength,
        y: def.position.y + Math.sin(angle + halfSpreadRad) * coneLength,
      }),
      farRight: clampPoint({
        x: def.position.x + Math.cos(angle - halfSpreadRad) * coneLength,
        y: def.position.y + Math.sin(angle - halfSpreadRad) * coneLength,
      }),
    })
  })

  return cones
}

function cross(o: PitchPoint, a: PitchPoint, b: PitchPoint): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

/**
 * Computes the convex hull polygon of 2D pitch coordinates using Andrew's monotone chain.
 */
export function computeConvexHull(points: PitchPoint[]): PitchPoint[] {
  if (points.length <= 2) return points

  const sorted = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  const lower: PitchPoint[] = []
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }

  const upper: PitchPoint[] = []
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }

  lower.pop()
  upper.pop()
  return lower.concat(upper)
}
