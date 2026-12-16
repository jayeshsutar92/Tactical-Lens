import {
  type CSSProperties,
  type FC,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  Grid,
  Layers,
  Lock,
  RectangleHorizontal,
  RectangleVertical,
  Route,
  Shield,
  Tag,
} from 'lucide-react'
import type { BallPosition, Player, TeamTacticalSetup } from '../../types/scenario.ts'
import type { AnalysisFocusMode, PassingLaneMetric, SpatialMetrics } from '../../types/analysis.ts'
import {
  computeConvexHull,
  computeCoverShadowCones,
  findBallCarrier,
  resolvePassingLanes,
} from '../../utils/passingLanes.ts'
import {
  type PitchOrientation,
  getPitchViewport,
  projectPoint,
  projectRect,
  unprojectPoint,
} from '../../utils/pitchProjection.ts'
import { PITCH_LENGTH, PITCH_WIDTH, getPitchZone } from '../../utils/zones.ts'

export interface TacticalPitchProps {
  attackingTeam: TeamTacticalSetup
  defendingTeam: TeamTacticalSetup
  ballPosition: BallPosition
  selectedPlayerId?: string | null
  onSelectPlayer?: (player: Player, team: 'attacking' | 'defending') => void
  onDeselectPlayer?: () => void
  selectedLaneIndex?: number | null
  onSelectLane?: (lane: PassingLaneMetric, index: number) => void
  selectedTrap?: boolean
  onSelectTrap?: () => void
  selectedCompactness?: boolean
  onSelectCompactness?: () => void
  editable?: boolean
  onUpdatePlayerPosition?: (
    playerId: string,
    team: 'attacking' | 'defending',
    position: { x: number; y: number },
  ) => void
  onUpdateBallPosition?: (position: { x: number; y: number }) => void
  showZones?: boolean
  showLabels?: boolean
  showAnalysisOverlay?: boolean
  showPassingLanes?: boolean
  analysisFocus?: AnalysisFocusMode
  orientation?: PitchOrientation
  onOrientationChange?: (orientation: PitchOrientation) => void
  spatialMetrics?: SpatialMetrics
  className?: string
  height?: number | string
}

export const TacticalPitch: FC<TacticalPitchProps> = ({
  attackingTeam,
  defendingTeam,
  ballPosition,
  selectedPlayerId,
  onSelectPlayer,
  onDeselectPlayer,
  selectedLaneIndex,
  onSelectLane,
  selectedTrap = false,
  onSelectTrap,
  selectedCompactness = false,
  onSelectCompactness,
  editable = false,
  onUpdatePlayerPosition,
  onUpdateBallPosition,
  showZones: initialShowZones = false,
  showLabels: initialShowLabels = true,
  showAnalysisOverlay: initialShowAnalysis,
  showPassingLanes: initialShowPassingLanes,
  analysisFocus,
  orientation: initialOrientation = 'horizontal',
  onOrientationChange,
  spatialMetrics,
  className = '',
  height = '520px',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [orientation, setOrientation] = useState<PitchOrientation>(initialOrientation)
  const [showZones, setShowZones] = useState<boolean>(initialShowZones)
  const [showLabels, setShowLabels] = useState<boolean>(initialShowLabels)
  const hasAnalysisResult = Boolean(spatialMetrics)
  const passingLanesAvailable = hasAnalysisResult || initialShowPassingLanes === true

  const effectiveAnalysisFocus: AnalysisFocusMode =
    analysisFocus ??
    (spatialMetrics?.lowBlockMetrics?.is_low_block
      ? 'low_block_space_denial'
      : 'pressing_triggers')
  const isLowBlockFocus =
    hasAnalysisResult &&
    effectiveAnalysisFocus === 'low_block_space_denial' &&
    Boolean(spatialMetrics?.lowBlockMetrics)

  const initialOverlayVisible =
    initialShowAnalysis !== undefined ? initialShowAnalysis : hasAnalysisResult

  const [showBlockHull, setShowBlockHull] = useState<boolean>(initialOverlayVisible)
  const [showCoverShadows, setShowCoverShadows] = useState<boolean>(initialOverlayVisible)
  const [showZone14Lockdown, setShowZone14Lockdown] = useState<boolean>(initialOverlayVisible)
  const [showPassingLanes, setShowPassingLanes] = useState<boolean>(
    initialShowPassingLanes !== undefined
      ? initialShowPassingLanes
      : initialShowAnalysis !== undefined
        ? initialShowAnalysis
        : true,
  )
  const isBlockHullVisible = hasAnalysisResult && showBlockHull
  const isCoverShadowsVisible =
    (hasAnalysisResult || initialShowPassingLanes === true) && showCoverShadows
  const isZone14LockdownVisible =
    hasAnalysisResult && showZone14Lockdown && Boolean(spatialMetrics?.zone14Control)
  const isPassingLanesVisible = passingLanesAvailable && showPassingLanes
  const [hoveredCoords, setHoveredCoords] = useState<{ x: number; y: number } | null>(null)
  const [isBallSelected, setIsBallSelected] = useState<boolean>(false)
  const [draggingEntity, setDraggingEntity] = useState<{
    id: string
    type: 'attacking' | 'defending' | 'ball'
  } | null>(null)
  const draggingEntityRef = useRef<{
    id: string
    type: 'attacking' | 'defending' | 'ball'
  } | null>(null)
  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null)
  const hasDraggedRef = useRef<boolean>(false)
  const activePointerIdRef = useRef<number | null>(null)

  const stopDragging = useCallback(() => {
    if (activePointerIdRef.current !== null && svgRef.current) {
      try {
        if (svgRef.current.hasPointerCapture?.(activePointerIdRef.current)) {
          svgRef.current.releasePointerCapture(activePointerIdRef.current)
        }
      } catch {
        // Ignore if pointer capture is already released
      }
      activePointerIdRef.current = null
    }
    if (draggingEntityRef.current || draggingEntity) {
      draggingEntityRef.current = null
      setDraggingEntity(null)
    }
  }, [draggingEntity])

  // Global listeners to cleanly release dragging and allow Escape to deselect
  useEffect(() => {
    const handleGlobalUp = () => {
      activePointerIdRef.current = null
      if (draggingEntityRef.current) {
        draggingEntityRef.current = null
        setDraggingEntity(null)
      }
    }

    const handleGlobalKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        activePointerIdRef.current = null
        if (draggingEntityRef.current) {
          draggingEntityRef.current = null
          setDraggingEntity(null)
        }
        setIsBallSelected(false)
        onDeselectPlayer?.()
      }
    }

    window.addEventListener('pointerup', handleGlobalUp)
    window.addEventListener('pointercancel', handleGlobalUp)
    window.addEventListener('mouseup', handleGlobalUp)
    window.addEventListener('keydown', handleGlobalKeyDown)

    return () => {
      window.removeEventListener('pointerup', handleGlobalUp)
      window.removeEventListener('pointercancel', handleGlobalUp)
      window.removeEventListener('mouseup', handleGlobalUp)
      window.removeEventListener('keydown', handleGlobalKeyDown)
    }
  }, [onDeselectPlayer])

  const isVertical = orientation === 'vertical'
  const viewport = useMemo(() => getPitchViewport(orientation), [orientation])

  const handleSetOrientation = useCallback(
    (next: PitchOrientation) => {
      setOrientation(next)
      onOrientationChange?.(next)
    },
    [onOrientationChange],
  )

  // Converts client pointer/mouse coordinates into canonical 105x68m pitch coordinates regardless of orientation
  const getPitchCoordsFromClient = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current
      if (!svg) return { x: 52.5, y: 34.0 }

      const ctm = svg.getScreenCTM()
      if (ctm) {
        const point = svg.createSVGPoint()
        point.x = clientX
        point.y = clientY
        const svgPoint = point.matrixTransform(ctm.inverse())
        return unprojectPoint(svgPoint.x, svgPoint.y, orientation)
      }

      const rect = svg.getBoundingClientRect()
      const scale = Math.min(rect.width / viewport.width, rect.height / viewport.height)
      const renderedW = viewport.width * scale
      const renderedH = viewport.height * scale
      const offsetX = (rect.width - renderedW) / 2
      const offsetY = (rect.height - renderedH) / 2

      const svgX = ((clientX - rect.left - offsetX) / renderedW) * viewport.width - viewport.padding
      const svgY = ((clientY - rect.top - offsetY) / renderedH) * viewport.height - viewport.padding
      return unprojectPoint(svgX, svgY, orientation)
    },
    [orientation, viewport],
  )

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const coords = getPitchCoordsFromClient(e.clientX, e.clientY)
    setHoveredCoords(coords)

    const activeEntity = draggingEntityRef.current || draggingEntity

    if (editable && activeEntity) {
      // Only check mouse button state for mouse pointers; touch pointers do not reliably report buttons === 1
      if (e.pointerType === 'mouse' && e.buttons !== 1) {
        stopDragging()
        return
      }
      if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) {
        return
      }

      if (dragStartPosRef.current) {
        const dx = Math.abs(e.clientX - dragStartPosRef.current.x)
        const dy = Math.abs(e.clientY - dragStartPosRef.current.y)
        if (dx > 3 || dy > 3) {
          hasDraggedRef.current = true
        }
      }

      if (activeEntity.type === 'ball') {
        onUpdateBallPosition?.(coords)
      } else {
        onUpdatePlayerPosition?.(activeEntity.id, activeEntity.type, coords)
      }
    }
  }

  const handlePitchClick = () => {
    if (!editable) return

    // If a drag action just ended, do not trigger pitch click
    if (hasDraggedRef.current) {
      hasDraggedRef.current = false
      return
    }

    // Clicking empty pitch space deselects selected player or ball
    if (isBallSelected) {
      setIsBallSelected(false)
    }
    if (selectedPlayerId) {
      onDeselectPlayer?.()
    }
  }

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return
    stopDragging()
  }

  const handlePointerLeave = (e: ReactPointerEvent<SVGSVGElement>) => {
    setHoveredCoords(null)
    // Keep dragging if touch/mouse pointer is captured on the SVG container
    if (activePointerIdRef.current !== null && svgRef.current?.hasPointerCapture?.(e.pointerId)) {
      return
    }
    stopDragging()
  }

  const captureActivePointer = (pointerId: number) => {
    activePointerIdRef.current = pointerId
    try {
      svgRef.current?.setPointerCapture?.(pointerId)
    } catch {
      // Ignore environments without pointer capture support
    }
  }

  const handlePlayerPointerDown = (
    e: ReactPointerEvent<SVGGElement>,
    player: Player,
    team: 'attacking' | 'defending',
  ) => {
    e.stopPropagation()
    dragStartPosRef.current = { x: e.clientX, y: e.clientY }
    hasDraggedRef.current = false

    if (editable) {
      captureActivePointer(e.pointerId)
      const entity = { id: player.id, type: team }
      draggingEntityRef.current = entity
      setDraggingEntity(entity)
    }
  }

  const handlePlayerClick = (
    e: MouseEvent,
    player: Player,
    team: 'attacking' | 'defending',
  ) => {
    e.stopPropagation()

    if (hasDraggedRef.current) {
      hasDraggedRef.current = false
      return
    }

    // If the clicked player is already selected, deselect it
    if (selectedPlayerId === player.id) {
      onDeselectPlayer?.()
    } else {
      setIsBallSelected(false)
      onSelectPlayer?.(player, team)
    }
  }

  const handleBallPointerDown = (e: ReactPointerEvent<SVGGElement>) => {
    e.stopPropagation()
    dragStartPosRef.current = { x: e.clientX, y: e.clientY }
    hasDraggedRef.current = false

    if (editable) {
      captureActivePointer(e.pointerId)
      const entity = { id: 'match_ball', type: 'ball' as const }
      draggingEntityRef.current = entity
      setDraggingEntity(entity)
    }
  }

  const handleBallClick = (e: MouseEvent) => {
    e.stopPropagation()

    if (hasDraggedRef.current) {
      hasDraggedRef.current = false
      return
    }

    setIsBallSelected((prev) => !prev)
  }

  // Calculate defending block bounding box if compactness metrics exist
  const outfieldDefenders = defendingTeam.players.filter((p) => p.role !== 'GK')
  const defXs = outfieldDefenders.map((p) => p.position.x)
  const defYs = outfieldDefenders.map((p) => p.position.y)
  const minDefX = defXs.length ? Math.min(...defXs) : 0
  const maxDefX = defXs.length ? Math.max(...defXs) : 0
  const minDefY = defYs.length ? Math.min(...defYs) : 0
  const maxDefY = defYs.length ? Math.max(...defYs) : 0

  const resolvedPassingLanes = useMemo(() => {
    if (!isPassingLanesVisible) return []
    return resolvePassingLanes(attackingTeam, defendingTeam, ballPosition, spatialMetrics)
  }, [isPassingLanesVisible, attackingTeam, defendingTeam, ballPosition, spatialMetrics])

  const coverShadowCones = useMemo(() => {
    if (!isCoverShadowsVisible && !isPassingLanesVisible) return []
    return computeCoverShadowCones(defendingTeam, ballPosition, resolvedPassingLanes, spatialMetrics)
  }, [isCoverShadowsVisible, isPassingLanesVisible, defendingTeam, ballPosition, resolvedPassingLanes, spatialMetrics])

  const ballCarrierPlayer = useMemo(() => {
    if (!hasAnalysisResult && !isPassingLanesVisible) return undefined
    return findBallCarrier(attackingTeam, ballPosition, spatialMetrics)
  }, [hasAnalysisResult, isPassingLanesVisible, attackingTeam, ballPosition, spatialMetrics])

  const defensiveHullPoints = useMemo(() => {
    if (!isBlockHullVisible || outfieldDefenders.length === 0) return []
    return computeConvexHull(outfieldDefenders.map((p) => p.position))
  }, [isBlockHullVisible, outfieldDefenders])

  return (
    <div
      className={`pl-pitch-wrapper ${className}`}
      style={{
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 'var(--radius-xl)',
        backgroundColor: '#070b12',
        border: '1px solid var(--border-default)',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      {/* Pitch Header / Quick Controls Toolbar */}
      <div className="pl-pitch-toolbar">
        <div className="pl-pitch-legends">
          {/* Attacking Team Legend */}
          <div className="pl-pitch-legend-item">
            <span
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '9999px',
                backgroundColor: '#0284c7',
                border: '1px solid #38bdf8',
                boxShadow: '0 0 6px rgba(56, 189, 248, 0.4)',
                flexShrink: 0,
              }}
            />
            <span className="pl-pitch-legend-name" title={attackingTeam.name}>
              {attackingTeam.name}
            </span>
            <span
              className="pl-formation-heading"
              style={{ color: 'var(--text-muted)', fontSize: '0.75rem', whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              ({attackingTeam.formation})
            </span>
          </div>

          <span style={{ color: 'var(--border-strong)', flexShrink: 0 }}>&bull;</span>

          {/* Defending Team Legend */}
          <div className="pl-pitch-legend-item">
            <span
              style={{
                width: '12px',
                height: '12px',
                borderRadius: '9999px',
                backgroundColor: '#059669',
                border: '1px solid #10b981',
                boxShadow: '0 0 6px rgba(16, 185, 129, 0.4)',
                flexShrink: 0,
              }}
            />
            <span className="pl-pitch-legend-name" title={defendingTeam.name}>
              {defendingTeam.name}
            </span>
            <span
              className="pl-formation-heading"
              style={{ color: 'var(--text-muted)', fontSize: '0.75rem', whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              ({defendingTeam.formation})
            </span>
          </div>
        </div>

        {/* Action Controls (Fixed-width coordinate/status slot + flex-nowrap controls prevent hover layout shift) */}
        <div className="pl-pitch-controls">
          <div
            className={`pl-pitch-coords-slot${hoveredCoords ? ' is-active' : ''}`}
            aria-live="off"
          >
            {hoveredCoords
              ? `x:${hoveredCoords.x.toFixed(1)}m, y:${hoveredCoords.y.toFixed(1)}m`
              : editable
                ? '105 × 68m Pitch • Drag Players'
                : '105 × 68m Pitch'}
          </div>

          {/* Orientation Segmented Toggle (Horizontal 105x68 <-> Vertical 68x105) */}
          <div
            role="group"
            aria-label="Pitch Orientation"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              backgroundColor: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-sm)',
              padding: '2px',
              gap: '2px',
            }}
          >
            <button
              type="button"
              className="pl-btn pl-btn-ghost pl-btn-sm"
              onClick={() => handleSetOrientation('horizontal')}
              aria-pressed={!isVertical}
              style={{
                height: '24px',
                padding: '2px 8px',
                fontSize: '0.75rem',
                borderRadius: 'calc(var(--radius-sm) - 2px)',
                color: !isVertical ? 'var(--text-primary)' : 'var(--text-muted)',
                backgroundColor: !isVertical ? 'var(--bg-elevated)' : 'transparent',
                border: !isVertical ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid transparent',
              }}
              title="Horizontal Pitch View (105m × 68m)"
            >
              <RectangleHorizontal size={13} />
              <span>Horizontal</span>
            </button>
            <button
              type="button"
              className="pl-btn pl-btn-ghost pl-btn-sm"
              onClick={() => handleSetOrientation('vertical')}
              aria-pressed={isVertical}
              style={{
                height: '24px',
                padding: '2px 8px',
                fontSize: '0.75rem',
                borderRadius: 'calc(var(--radius-sm) - 2px)',
                color: isVertical ? 'var(--text-primary)' : 'var(--text-muted)',
                backgroundColor: isVertical ? 'var(--bg-elevated)' : 'transparent',
                border: isVertical ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid transparent',
              }}
              title="Vertical Pitch View (68m × 105m, attacking bottom-to-top)"
            >
              <RectangleVertical size={13} />
              <span>Vertical</span>
            </button>
          </div>

          {hasAnalysisResult && (
            <>
              <button
                type="button"
                className="pl-btn pl-btn-ghost pl-btn-sm"
                onClick={() => setShowBlockHull((prev) => !prev)}
                style={{
                  height: '28px',
                  padding: '4px 8px',
                  fontSize: '0.75rem',
                  color: showBlockHull ? '#f43f5e' : 'var(--text-secondary)',
                  backgroundColor: showBlockHull ? 'rgba(244, 63, 94, 0.12)' : 'transparent',
                  border: showBlockHull ? '1px solid rgba(244, 63, 94, 0.3)' : '1px solid transparent',
                }}
                title="Toggle Double-Bank Defensive Block Hull"
              >
                <Shield size={14} />
                <span>Block Hull</span>
              </button>

              <button
                type="button"
                className="pl-btn pl-btn-ghost pl-btn-sm"
                onClick={() => setShowCoverShadows((prev) => !prev)}
                style={{
                  height: '28px',
                  padding: '4px 8px',
                  fontSize: '0.75rem',
                  color: showCoverShadows ? '#fb923c' : 'var(--text-secondary)',
                  backgroundColor: showCoverShadows ? 'rgba(251, 146, 60, 0.12)' : 'transparent',
                  border: showCoverShadows ? '1px solid rgba(251, 146, 60, 0.3)' : '1px solid transparent',
                }}
                title="Toggle Defender Cover-Shadow Cones"
              >
                <Layers size={14} />
                <span>Cover Shadows</span>
              </button>
            </>
          )}

          {passingLanesAvailable && (
            <button
              type="button"
              className="pl-btn pl-btn-ghost pl-btn-sm"
              onClick={() => setShowPassingLanes((prev) => !prev)}
              style={{
                height: '28px',
                padding: '4px 8px',
                fontSize: '0.75rem',
                color: showPassingLanes ? '#10b981' : 'var(--text-secondary)',
                backgroundColor: showPassingLanes ? 'rgba(16, 185, 129, 0.12)' : 'transparent',
                border: showPassingLanes ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid transparent',
              }}
              title="Toggle Passing Lanes (Open, Contested, Blocked)"
            >
              <Route size={14} />
              <span>Passing Lanes</span>
            </button>
          )}

          {hasAnalysisResult && spatialMetrics?.zone14Control && (
            <button
              type="button"
              className="pl-btn pl-btn-ghost pl-btn-sm"
              onClick={() => setShowZone14Lockdown((prev) => !prev)}
              style={{
                height: '28px',
                padding: '4px 8px',
                fontSize: '0.75rem',
                color: showZone14Lockdown ? '#fbbf24' : 'var(--text-secondary)',
                backgroundColor: showZone14Lockdown ? 'rgba(245, 158, 11, 0.12)' : 'transparent',
                border: showZone14Lockdown ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid transparent',
              }}
              title="Toggle Zone 14 Central Lockdown Indicator"
            >
              <Lock size={14} />
              <span>Zone 14</span>
            </button>
          )}

          <button
            type="button"
            className="pl-btn pl-btn-ghost pl-btn-sm"
            onClick={() => setShowZones((prev) => !prev)}
            style={{
              height: '28px',
              padding: '4px 8px',
              fontSize: '0.75rem',
              color: showZones ? 'var(--color-pitch-light)' : 'var(--text-secondary)',
              backgroundColor: showZones ? 'rgba(16, 185, 129, 0.1)' : 'transparent',
            }}
            title="Toggle Tactical Zones (Corridors & Zone 14)"
          >
            <Grid size={14} />
            <span>Zones</span>
          </button>

          <button
            type="button"
            className="pl-btn pl-btn-ghost pl-btn-sm"
            onClick={() => setShowLabels((prev) => !prev)}
            style={{
              height: '28px',
              padding: '4px 8px',
              fontSize: '0.75rem',
              color: showLabels ? 'var(--color-tactical-light)' : 'var(--text-secondary)',
              backgroundColor: showLabels ? 'rgba(59, 130, 246, 0.1)' : 'transparent',
            }}
            title="Toggle Player Names and Role Labels"
          >
            <Tag size={14} />
            <span>Labels</span>
          </button>
        </div>
      </div>

      {/* Main Pitch Canvas */}
      <div
        className={`pl-pitch-stage ${isVertical ? 'is-vertical' : 'is-horizontal'}`}
        style={
          {
            '--pl-pitch-desktop-height': typeof height === 'number' ? `${height}px` : height,
            cursor: editable ? (draggingEntity ? 'grabbing' : 'crosshair') : 'default',
            transition: 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          } as CSSProperties & Record<'--pl-pitch-desktop-height', string>
        }
      >
        <svg
          ref={svgRef}
          viewBox={viewport.viewBox}
          preserveAspectRatio="xMidYMid meet"
          style={{
            width: '100%',
            height: '100%',
            maxWidth: '100%',
            maxHeight: '100%',
            display: 'block',
            touchAction: editable && draggingEntity ? 'none' : 'pan-y',
          }}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={handlePitchClick}
        >
          <defs>
            {/* Dark Turf Stripes Pattern */}
            <linearGradient id="turfGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0c1f15" />
              <stop offset="100%" stopColor="#08160f" />
            </linearGradient>

            {isVertical ? (
              <pattern id="turfStripes" width="68" height="10.5" patternUnits="userSpaceOnUse">
                <rect x="0" y="0" width="68" height="5.25" fill="#0c1e14" />
                <rect x="0" y="5.25" width="68" height="5.25" fill="#0a1a11" />
              </pattern>
            ) : (
              <pattern id="turfStripes" width="10.5" height="68" patternUnits="userSpaceOnUse">
                <rect x="0" y="0" width="5.25" height="68" fill="#0c1e14" />
                <rect x="5.25" y="0" width="5.25" height="68" fill="#0a1a11" />
              </pattern>
            )}

            {/* Radial Glows */}
            <radialGradient id="ballGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.8" />
              <stop offset="50%" stopColor="#f59e0b" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#d97706" stopOpacity="0" />
            </radialGradient>

            <radialGradient id="selectionHalo" cx="50%" cy="50%" r="50%">
              <stop offset="60%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="85%" stopColor="#10b981" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
            </radialGradient>

            {/* Drop Shadows */}
            <filter id="playerShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0.6" stdDeviation="0.6" floodColor="#000000" floodOpacity="0.6" />
            </filter>

            {/* Arrowhead Markers for Pressing Vectors and Lanes */}
            <marker
              id="arrowhead-press"
              markerWidth="6"
              markerHeight="6"
              refX="4.5"
              refY="3"
              orient="auto"
            >
              <polygon points="0 1, 5 3, 0 5" fill="#f43f5e" />
            </marker>
          </defs>

          {/* Pitch Outer Turf Boundary */}
          <rect
            x={-viewport.padding}
            y={-viewport.padding}
            width={viewport.width}
            height={viewport.height}
            fill="#07130d"
          />

          {/* Playing Surface */}
          {(() => {
            const surface = projectRect(0, 0, PITCH_LENGTH, PITCH_WIDTH, orientation)
            return (
              <rect
                x={surface.x}
                y={surface.y}
                width={surface.width}
                height={surface.height}
                fill="url(#turfStripes)"
              />
            )
          })()}

          {/* Tactical Zones & Grid Corridors (Overlay) */}
          {showZones && (
            <g id="tacticalGrid" opacity="0.85">
              {/* 5 Tactical Channels */}
              {[13.6, 27.2, 40.8, 54.4].map((channelY) => {
                const start = projectPoint(0, channelY, orientation)
                const end = projectPoint(PITCH_LENGTH, channelY, orientation)
                return (
                  <line
                    key={`channel-${channelY}`}
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke="#34d399"
                    strokeWidth="0.15"
                    strokeDasharray="1.5,1.5"
                  />
                )
              })}

              {/* Pitch Thirds */}
              {[35, 70].map((thirdX) => {
                const start = projectPoint(thirdX, 0, orientation)
                const end = projectPoint(thirdX, PITCH_WIDTH, orientation)
                return (
                  <line
                    key={`third-${thirdX}`}
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke="#38bdf8"
                    strokeWidth="0.2"
                    strokeDasharray="2,2"
                  />
                )
              })}

              {/* Zone 14 Highlight */}
              {(() => {
                const z14 = projectRect(70, 23, 18.5, 22, orientation)
                return (
                  <>
                    <rect
                      x={z14.x}
                      y={z14.y}
                      width={z14.width}
                      height={z14.height}
                      fill="rgba(245, 158, 11, 0.08)"
                      stroke="#f59e0b"
                      strokeWidth="0.2"
                      strokeDasharray="1,1"
                    />
                    <text
                      x={z14.x + z14.width / 2}
                      y={z14.y + z14.height / 2 + 0.5}
                      fill="#fbbf24"
                      fontSize="1.6"
                      fontWeight="700"
                      fontFamily="var(--font-display)"
                      textAnchor="middle"
                      opacity="0.8"
                    >
                      Zone 14
                    </text>
                  </>
                )
              })()}
            </g>
          )}

          {/* Pitch Regulation Markings */}
          {(() => {
            const outer = projectRect(0, 0, PITCH_LENGTH, PITCH_WIDTH, orientation)
            const halfStart = projectPoint(52.5, 0, orientation)
            const halfEnd = projectPoint(52.5, PITCH_WIDTH, orientation)
            const center = projectPoint(52.5, 34, orientation)
            const ownBox = projectRect(0, 13.84, 16.5, 40.32, orientation)
            const ownSixYard = projectRect(0, 24.84, 5.5, 18.32, orientation)
            const ownSpot = projectPoint(11, 34, orientation)
            const oppBox = projectRect(88.5, 13.84, 16.5, 40.32, orientation)
            const oppSixYard = projectRect(99.5, 24.84, 5.5, 18.32, orientation)
            const oppSpot = projectPoint(94, 34, orientation)
            const ownNet = projectRect(-2.4, 30.34, 2.4, 7.32, orientation)
            const oppNet = projectRect(105, 30.34, 2.4, 7.32, orientation)

            return (
              <g id="regulationPitchMarkings" stroke="rgba(255, 255, 255, 0.45)" strokeWidth="0.3" fill="none">
                <rect x={outer.x} y={outer.y} width={outer.width} height={outer.height} />
                <line x1={halfStart.x} y1={halfStart.y} x2={halfEnd.x} y2={halfEnd.y} />
                <circle cx={center.x} cy={center.y} r="9.15" />
                <circle cx={center.x} cy={center.y} r="0.4" fill="rgba(255, 255, 255, 0.6)" />

                {/* Own Penalty Area */}
                <rect x={ownBox.x} y={ownBox.y} width={ownBox.width} height={ownBox.height} />
                <rect x={ownSixYard.x} y={ownSixYard.y} width={ownSixYard.width} height={ownSixYard.height} />
                <circle cx={ownSpot.x} cy={ownSpot.y} r="0.4" fill="rgba(255, 255, 255, 0.6)" />
                <path
                  d={
                    isVertical
                      ? 'M 27.2 88.5 A 9.15 9.15 0 0 1 40.8 88.5'
                      : 'M 16.5 27.2 A 9.15 9.15 0 0 1 16.5 40.8'
                  }
                />

                {/* Opponent Penalty Area */}
                <rect x={oppBox.x} y={oppBox.y} width={oppBox.width} height={oppBox.height} />
                <rect x={oppSixYard.x} y={oppSixYard.y} width={oppSixYard.width} height={oppSixYard.height} />
                <circle cx={oppSpot.x} cy={oppSpot.y} r="0.4" fill="rgba(255, 255, 255, 0.6)" />
                <path
                  d={
                    isVertical
                      ? 'M 27.2 16.5 A 9.15 9.15 0 0 0 40.8 16.5'
                      : 'M 88.5 27.2 A 9.15 9.15 0 0 0 88.5 40.8'
                  }
                />

                {/* Goal Posts & Nets */}
                <rect
                  x={ownNet.x}
                  y={ownNet.y}
                  width={ownNet.width}
                  height={ownNet.height}
                  stroke="rgba(255, 255, 255, 0.4)"
                  strokeWidth="0.25"
                />
                <rect
                  x={oppNet.x}
                  y={oppNet.y}
                  width={oppNet.width}
                  height={oppNet.height}
                  stroke="rgba(255, 255, 255, 0.4)"
                  strokeWidth="0.25"
                />

                {/* Corner Arcs */}
                {isVertical ? (
                  <>
                    <path d="M 0 1 A 1 1 0 0 0 1 0" />
                    <path d="M 0 104 A 1 1 0 0 1 1 105" />
                    <path d="M 67 0 A 1 1 0 0 0 68 1" />
                    <path d="M 67 105 A 1 1 0 0 1 68 104" />
                  </>
                ) : (
                  <>
                    <path d="M 0 1 A 1 1 0 0 0 1 0" />
                    <path d="M 0 67 A 1 1 0 0 1 1 68" />
                    <path d="M 104 0 A 1 1 0 0 0 105 1" />
                    <path d="M 104 68 A 1 1 0 0 1 105 67" />
                  </>
                )}
              </g>
            )
          })()}

          {/* Layered Tactical Overlays: 1. Double-Bank Hull -> 1b. Zone 14 Lockdown -> 2. Cover Shadows -> 3. Passing Lines & Pressing Vector */}

          {/* 1. Double-Bank Compactness Hull / Defending Block Polygon */}
          {isBlockHullVisible &&
            outfieldDefenders.length > 0 &&
            (spatialMetrics?.lowBlockMetrics || spatialMetrics?.compactness) &&
            (() => {
              const projectedHull = defensiveHullPoints.map((pt) =>
                projectPoint(pt.x, pt.y, orientation),
              )
              const blockRect = projectRect(
                minDefX - 1.5,
                minDefY - 1.5,
                Math.max(1, maxDefX - minDefX + 3),
                Math.max(1, maxDefY - minDefY + 3),
                orientation,
              )
              const lbm = spatialMetrics?.lowBlockMetrics
              const badgeLabel = lbm
                ? `BLOCK HULL (${lbm.vertical_line_depth_meters}m depth × ${lbm.horizontal_block_width_meters}m width)`
                : `DEF BLOCK (${spatialMetrics?.compactness?.vertical_block_length_meters ?? 0}m × ${spatialMetrics?.compactness?.horizontal_block_width_meters ?? 0}m)`
              const anchorX =
                projectedHull.length > 0
                  ? Math.min(...projectedHull.map((p) => p.x))
                  : blockRect.x + 1.2
              const anchorY =
                projectedHull.length > 0
                  ? Math.max(2.2, Math.min(...projectedHull.map((p) => p.y)) - 1.2)
                  : Math.max(2.2, blockRect.y - 1.0)

              return (
                <g
                  id="defensiveBlockCompactness"
                  opacity="0.92"
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectCompactness?.()
                  }}
                >
                  {projectedHull.length >= 3 ? (
                    <polygon
                      points={projectedHull.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill={selectedCompactness ? 'rgba(244, 63, 94, 0.18)' : 'rgba(16, 185, 129, 0.08)'}
                      stroke={selectedCompactness ? '#f43f5e' : 'rgba(56, 189, 248, 0.5)'}
                      strokeWidth={selectedCompactness ? '0.6' : '0.35'}
                      strokeDasharray="2.0,1.2"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <rect
                      x={blockRect.x}
                      y={blockRect.y}
                      width={blockRect.width}
                      height={blockRect.height}
                      rx="2"
                      fill={selectedCompactness ? 'rgba(244, 63, 94, 0.15)' : 'rgba(244, 63, 94, 0.05)'}
                      stroke={selectedCompactness ? '#f43f5e' : 'rgba(244, 63, 94, 0.35)'}
                      strokeWidth={selectedCompactness ? '0.6' : '0.3'}
                      strokeDasharray="2,2"
                    />
                  )}
                  <text
                    x={anchorX}
                    y={anchorY}
                    fill={selectedCompactness ? '#f43f5e' : '#7dd3fc'}
                    fontSize="1.25"
                    fontWeight="700"
                    fontFamily="var(--font-mono)"
                  >
                    {badgeLabel}
                  </text>
                </g>
              )
            })()}

          {/* 1b. Post-Analysis Zone 14 Lockdown Indicator */}
          {isZone14LockdownVisible &&
            spatialMetrics?.zone14Control &&
            (() => {
              const goalX = spatialMetrics.lowBlockMetrics?.defending_goal_x ?? 105
              const z14CanonX = goalX === 0 ? 16.5 : 70.0
              const z14Rect = projectRect(z14CanonX, 22.67, 18.5, 22.66, orientation)
              const denied = spatialMetrics.zone14Control.central_progression_denied
              const lockdownCount = spatialMetrics.zone14Control.total_zone14_lockdown_defenders

              return (
                <g id="zone14LockdownIndicator" pointerEvents="none">
                  <rect
                    x={z14Rect.x}
                    y={z14Rect.y}
                    width={z14Rect.width}
                    height={z14Rect.height}
                    rx="1.2"
                    fill={denied ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.08)'}
                    stroke={denied ? 'rgba(239, 68, 68, 0.55)' : 'rgba(16, 185, 129, 0.45)'}
                    strokeWidth="0.32"
                    strokeDasharray="1.4,0.9"
                  />
                  <g
                    transform={`translate(${z14Rect.x + z14Rect.width / 2}, ${
                      z14Rect.y + z14Rect.height / 2
                    })`}
                  >
                    <rect
                      x="-9.5"
                      y="-1.5"
                      width="19.0"
                      height="2.8"
                      rx="0.6"
                      fill="rgba(7, 11, 18, 0.9)"
                      stroke={denied ? '#ef4444' : '#10b981'}
                      strokeWidth="0.2"
                    />
                    <text
                      x="0"
                      y="0.35"
                      fill={denied ? '#fca5a5' : '#6ee7b7'}
                      fontSize="1.05"
                      fontWeight="700"
                      textAnchor="middle"
                      fontFamily="var(--font-mono)"
                    >
                      {denied
                        ? `ZONE 14 LOCKED (${lockdownCount} DEF)`
                        : `ZONE 14 (${lockdownCount} DEF)`}
                    </text>
                  </g>
                </g>
              )
            })()}

          {/* 2. Cover Shadows Layer */}
          {isCoverShadowsVisible && coverShadowCones.length > 0 && (
            <g id="coverShadowsLayer" pointerEvents="none">
              {coverShadowCones.map((cone) => {
                const aL = projectPoint(cone.apexLeft.x, cone.apexLeft.y, orientation)
                const fL = projectPoint(cone.farLeft.x, cone.farLeft.y, orientation)
                const fR = projectPoint(cone.farRight.x, cone.farRight.y, orientation)
                const aR = projectPoint(cone.apexRight.x, cone.apexRight.y, orientation)
                return (
                  <polygon
                    key={`shadow-${cone.defenderId}`}
                    points={`${aL.x},${aL.y} ${fL.x},${fL.y} ${fR.x},${fR.y} ${aR.x},${aR.y}`}
                    fill="rgba(239, 68, 68, 0.13)"
                    stroke="rgba(239, 68, 68, 0.28)"
                    strokeWidth="0.2"
                    strokeDasharray="1.0,0.9"
                  />
                )
              })}
            </g>
          )}

          {/* 3. Passing Lines Layer (Open, Contested, Blocked with Interception Cutoff Badge) */}
          {isPassingLanesVisible && resolvedPassingLanes.length > 0 && (
            <g id="passingLanesLayer">
              {resolvedPassingLanes.map((lane) => {
                const isBlocked = lane.status === 'blocked_by_cover_shadow'
                const isContested = lane.status === 'contested'
                const isSelected = selectedLaneIndex === lane.index
                const rawEndPoint = isBlocked && lane.interceptPoint ? lane.interceptPoint : lane.target
                const originPt = projectPoint(lane.origin.x, lane.origin.y, orientation)
                const endPt = projectPoint(rawEndPoint.x, rawEndPoint.y, orientation)
                const strokeColor = isBlocked ? '#ef4444' : isContested ? '#f59e0b' : '#10b981'
                const dashArray = isBlocked ? '1.6,1.1' : isContested ? '1.8,1.2' : 'none'

                return (
                  <g
                    key={`lane-${lane.index}`}
                    opacity="0.96"
                    style={{ cursor: onSelectLane ? 'pointer' : 'default' }}
                    onClick={
                      onSelectLane
                        ? (e) => {
                            e.stopPropagation()
                            onSelectLane(lane.metric, lane.index)
                          }
                        : undefined
                    }
                  >
                    {onSelectLane && (
                      <line
                        x1={originPt.x}
                        y1={originPt.y}
                        x2={endPt.x}
                        y2={endPt.y}
                        stroke="transparent"
                        strokeWidth="3.5"
                      />
                    )}

                    {isSelected && (
                      <line
                        x1={originPt.x}
                        y1={originPt.y}
                        x2={endPt.x}
                        y2={endPt.y}
                        stroke="#ffffff"
                        strokeWidth="1.25"
                        strokeDasharray="1.0,1.0"
                        strokeLinecap="round"
                        opacity="0.8"
                      />
                    )}

                    {!isBlocked && !isContested && (
                      <line
                        x1={originPt.x}
                        y1={originPt.y}
                        x2={endPt.x}
                        y2={endPt.y}
                        stroke="rgba(16, 185, 129, 0.24)"
                        strokeWidth={isSelected ? '1.5' : '1.15'}
                        strokeLinecap="round"
                      />
                    )}

                    <line
                      x1={originPt.x}
                      y1={originPt.y}
                      x2={endPt.x}
                      y2={endPt.y}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? '0.8' : '0.52'}
                      strokeDasharray={dashArray}
                      strokeLinecap="round"
                    />

                    {isBlocked && (
                      <g transform={`translate(${endPt.x}, ${endPt.y})`}>
                        <circle
                          cx="0"
                          cy="0"
                          r={isSelected ? '1.8' : '1.45'}
                          fill="#07120c"
                          opacity="0.9"
                        />
                        <circle
                          cx="0"
                          cy="0"
                          r={isSelected ? '1.55' : '1.22'}
                          fill="#ef4444"
                          stroke="#fecaca"
                          strokeWidth="0.22"
                        />
                        <path
                          d="M -0.46 -0.46 L 0.46 0.46 M 0.46 -0.46 L -0.46 0.46"
                          stroke="#ffffff"
                          strokeWidth="0.32"
                          strokeLinecap="round"
                        />
                      </g>
                    )}
                  </g>
                )
              })}
            </g>
          )}

          {/* 3b. Primary Pressing Vector Directed Arrow */}
          {hasAnalysisResult &&
            !isLowBlockFocus &&
            showBlockHull &&
            spatialMetrics?.primary_presser &&
            (() => {
              const presserPt = projectPoint(
                spatialMetrics.primary_presser.position.x,
                spatialMetrics.primary_presser.position.y,
                orientation,
              )
              const ballPt = projectPoint(ballPosition.x, ballPosition.y, orientation)
              return (
                <g
                  id="primaryPressingVector"
                  style={{ cursor: onSelectTrap ? 'pointer' : 'default' }}
                  onClick={
                    onSelectTrap
                      ? (e) => {
                          e.stopPropagation()
                          onSelectTrap()
                        }
                      : undefined
                  }
                >
                  <line
                    x1={presserPt.x}
                    y1={presserPt.y}
                    x2={ballPt.x}
                    y2={ballPt.y}
                    stroke="#f43f5e"
                    strokeWidth={selectedTrap ? '1.2' : '0.75'}
                    strokeDasharray="1.5,0.8"
                    markerEnd="url(#arrowhead-press)"
                  />
                  <g
                    transform={`translate(${(presserPt.x + ballPt.x) / 2}, ${
                      (presserPt.y + ballPt.y) / 2 - 2
                    })`}
                  >
                    <rect
                      x="-9"
                      y="-1.5"
                      width="18"
                      height="2.8"
                      rx="0.6"
                      fill={selectedTrap ? '#f43f5e' : 'rgba(15, 23, 42, 0.95)'}
                      stroke="#f43f5e"
                      strokeWidth="0.2"
                    />
                    <text
                      x="0"
                      y="0.4"
                      fill={selectedTrap ? '#ffffff' : '#fca5a5'}
                      fontSize="1.1"
                      fontWeight="700"
                      textAnchor="middle"
                      fontFamily="var(--font-sans)"
                    >
                      PRESS TRAP &bull; {spatialMetrics.pressing_funnel?.replace(/_/g, ' ').toUpperCase() || 'DIRECT'}
                    </text>
                  </g>
                </g>
              )
            })()}

          {/* Attacking Team Players */}
          <g id="attackingTeam">
            {attackingTeam.players.map((player) => {
              const isSelected = selectedPlayerId === player.id
              const isGK = player.role === 'GK'
              const fill = isGK ? '#f59e0b' : '#0284c7'
              const stroke = isGK ? '#fbbf24' : '#38bdf8'

              const isBallCarrier = Boolean(ballCarrierPlayer?.id === player.id)
              const playerPt = projectPoint(player.position.x, player.position.y, orientation)

              return (
                <g
                  key={player.id}
                  transform={`translate(${playerPt.x}, ${playerPt.y})`}
                  style={{ cursor: editable ? 'grab' : 'pointer', touchAction: editable ? 'none' : 'auto' }}
                  onPointerDown={(e) => handlePlayerPointerDown(e, player, 'attacking')}
                  onClick={(e) => handlePlayerClick(e, player, 'attacking')}
                >
                  {/* Selection Halo */}
                  {isSelected && (
                    <circle cx="0" cy="0" r="3.6" fill="none" stroke="#38bdf8" strokeWidth="0.3" strokeDasharray="0.8,0.8" />
                  )}

                  {/* Ball Carrier Tactical Highlight Halo */}
                  {isBallCarrier && (
                    <circle
                      cx="0"
                      cy="0"
                      r="3.2"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="0.4"
                      strokeDasharray="1.2,0.8"
                    />
                  )}

                  {/* Player Token Circle */}
                  <circle
                    cx="0"
                    cy="0"
                    r="2.2"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="0.3"
                    filter="url(#playerShadow)"
                  />

                  {/* Player Number */}
                  <text
                    x="0"
                    y="0.65"
                    fill="#ffffff"
                    fontSize="1.65"
                    fontWeight="700"
                    textAnchor="middle"
                    fontFamily="var(--font-display)"
                    pointerEvents="none"
                  >
                    {player.number}
                  </text>

                  {/* Ball Carrier Badge Pill */}
                  {isBallCarrier && (
                    <g pointerEvents="none">
                      <rect
                        x="-4.5"
                        y="-4.2"
                        width="9.0"
                        height="1.8"
                        rx="0.5"
                        fill="rgba(14, 165, 233, 0.95)"
                      />
                      <text
                        x="0"
                        y="-2.9"
                        fill="#ffffff"
                        fontSize="1.0"
                        fontWeight="700"
                        textAnchor="middle"
                        fontFamily="var(--font-sans)"
                      >
                        BALL CARRIER
                      </text>
                    </g>
                  )}

                  {/* Role / Name Label */}
                  {showLabels && (
                    <g pointerEvents="none">
                      <rect
                        x="-4.5"
                        y="2.8"
                        width="9.0"
                        height="2.0"
                        rx="0.8"
                        fill="rgba(7, 11, 18, 0.85)"
                        stroke="rgba(56, 189, 248, 0.4)"
                        strokeWidth="0.1"
                      />
                      <text
                        x="0"
                        y="4.25"
                        fill="#f8fafc"
                        fontSize="1.15"
                        fontWeight="600"
                        textAnchor="middle"
                        fontFamily="var(--font-sans)"
                      >
                        {player.role} &bull; {(player.name ? player.name.split(' ').pop() : '') || player.role}
                      </text>
                    </g>
                  )}
                </g>
              )
            })}
          </g>

          {/* Defending Team Players */}
          <g id="defendingTeam">
            {defendingTeam.players.map((player) => {
              const isSelected = selectedPlayerId === player.id
              const isGK = player.role === 'GK'
              const fill = isGK ? '#a855f7' : '#059669'
              const stroke = isGK ? '#c084fc' : '#10b981'

              const isFirstBlocker = Boolean(
                isLowBlockFocus &&
                  spatialMetrics?.blockerAssignments?.primary_blocker &&
                  (player.id === spatialMetrics.blockerAssignments.primary_blocker.defender_id ||
                    player.number ===
                      spatialMetrics.blockerAssignments.primary_blocker.defender_number),
              )

              const isLaneLock = Boolean(
                isLowBlockFocus &&
                  spatialMetrics?.blockerAssignments?.lane_locks?.some(
                    (lk) => lk.defender_id === player.id || lk.defender_number === player.number,
                  ),
              )

              const isPrimaryPresser = Boolean(
                hasAnalysisResult &&
                  !isLowBlockFocus &&
                  showBlockHull &&
                  spatialMetrics?.primary_presser &&
                  (player.id === spatialMetrics.primary_presser.id ||
                    player.number === spatialMetrics.primary_presser.number),
              )

              const isSupportingPresser = Boolean(
                hasAnalysisResult &&
                  !isLowBlockFocus &&
                  showBlockHull &&
                  !isPrimaryPresser &&
                  spatialMetrics?.supporting_pressers?.some(
                    (sp) => sp.id === player.id || sp.number === player.number,
                  ),
              )
              const playerPt = projectPoint(player.position.x, player.position.y, orientation)

              return (
                <g
                  key={player.id}
                  transform={`translate(${playerPt.x}, ${playerPt.y})`}
                  style={{ cursor: editable ? 'grab' : 'pointer', touchAction: editable ? 'none' : 'auto' }}
                  onPointerDown={(e) => handlePlayerPointerDown(e, player, 'defending')}
                  onClick={(e) => handlePlayerClick(e, player, 'defending')}
                >
                  {/* Selection Halo */}
                  {isSelected && (
                    <circle cx="0" cy="0" r="3.6" fill="none" stroke="#10b981" strokeWidth="0.3" strokeDasharray="0.8,0.8" />
                  )}

                  {/* 1st BLOCKER / LANE LOCK Rings (Low-Block Focus) */}
                  {isFirstBlocker && (
                    <circle
                      cx="0"
                      cy="0"
                      r="3.25"
                      fill="none"
                      stroke="#f59e0b"
                      strokeWidth="0.48"
                      strokeDasharray="1.3,0.55"
                    />
                  )}

                  {isLaneLock && !isFirstBlocker && (
                    <circle
                      cx="0"
                      cy="0"
                      r="3.05"
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="0.4"
                      strokeDasharray="0.9,0.7"
                    />
                  )}

                  {/* Primary Presser Distinctive Halo */}
                  {isPrimaryPresser && (
                    <circle
                      cx="0"
                      cy="0"
                      r="3.2"
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth="0.45"
                      strokeDasharray="1.2,0.6"
                    />
                  )}

                  {/* Supporting Presser Halo */}
                  {isSupportingPresser && (
                    <circle
                      cx="0"
                      cy="0"
                      r="3.0"
                      fill="none"
                      stroke="#fb923c"
                      strokeWidth="0.35"
                      strokeDasharray="0.8,0.8"
                    />
                  )}

                  {/* Player Token Circle */}
                  <circle
                    cx="0"
                    cy="0"
                    r="2.2"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth="0.3"
                    filter="url(#playerShadow)"
                  />

                  {/* Player Number */}
                  <text
                    x="0"
                    y="0.65"
                    fill="#ffffff"
                    fontSize="1.65"
                    fontWeight="700"
                    textAnchor="middle"
                    fontFamily="var(--font-display)"
                    pointerEvents="none"
                  >
                    {player.number}
                  </text>

                  {/* 1st BLOCKER & LANE LOCK Pills (Upright in both orientations) */}
                  {isFirstBlocker && (
                    <g pointerEvents="none">
                      <rect
                        x="-5.4"
                        y="-4.2"
                        width="10.8"
                        height="1.8"
                        rx="0.5"
                        fill="rgba(217, 119, 6, 0.96)"
                      />
                      <text
                        x="0"
                        y="-2.9"
                        fill="#ffffff"
                        fontSize="0.95"
                        fontWeight="700"
                        textAnchor="middle"
                        fontFamily="var(--font-sans)"
                      >
                        1st BLOCKER
                      </text>
                    </g>
                  )}

                  {isLaneLock && !isFirstBlocker && (
                    <g pointerEvents="none">
                      <rect
                        x="-4.9"
                        y="-4.2"
                        width="9.8"
                        height="1.8"
                        rx="0.5"
                        fill="rgba(225, 29, 72, 0.95)"
                      />
                      <text
                        x="0"
                        y="-2.9"
                        fill="#ffffff"
                        fontSize="0.95"
                        fontWeight="700"
                        textAnchor="middle"
                        fontFamily="var(--font-sans)"
                      >
                        LANE LOCK
                      </text>
                    </g>
                  )}

                  {/* Primary Presser Pill */}
                  {isPrimaryPresser && (
                    <g pointerEvents="none">
                      <rect
                        x="-4.5"
                        y="-4.2"
                        width="9.0"
                        height="1.8"
                        rx="0.5"
                        fill="rgba(244, 63, 94, 0.95)"
                      />
                      <text
                        x="0"
                        y="-2.9"
                        fill="#ffffff"
                        fontSize="1.0"
                        fontWeight="700"
                        textAnchor="middle"
                        fontFamily="var(--font-sans)"
                      >
                        1st PRESS
                      </text>
                    </g>
                  )}

                  {/* Supporting Presser Pill */}
                  {isSupportingPresser && (
                    <g pointerEvents="none">
                      <rect
                        x="-3.5"
                        y="-4.2"
                        width="7.0"
                        height="1.8"
                        rx="0.5"
                        fill="rgba(251, 146, 60, 0.95)"
                      />
                      <text
                        x="0"
                        y="-2.9"
                        fill="#ffffff"
                        fontSize="1.0"
                        fontWeight="700"
                        textAnchor="middle"
                        fontFamily="var(--font-sans)"
                      >
                        COVER
                      </text>
                    </g>
                  )}

                  {/* Role / Name Label */}
                  {showLabels && (
                    <g pointerEvents="none">
                      <rect
                        x="-4.5"
                        y="2.8"
                        width="9.0"
                        height="2.0"
                        rx="0.8"
                        fill="rgba(7, 11, 18, 0.85)"
                        stroke="rgba(16, 185, 129, 0.4)"
                        strokeWidth="0.1"
                      />
                      <text
                        x="0"
                        y="4.25"
                        fill="#f8fafc"
                        fontSize="1.15"
                        fontWeight="600"
                        textAnchor="middle"
                        fontFamily="var(--font-sans)"
                      >
                        {player.role} &bull; {(player.name ? player.name.split(' ').pop() : '') || player.role}
                      </text>
                    </g>
                  )}
                </g>
              )
            })}
          </g>

          {/* Match Ball */}
          {(() => {
            const ballPt = projectPoint(ballPosition.x, ballPosition.y, orientation)
            return (
              <g
                id="matchBall"
                transform={`translate(${ballPt.x}, ${ballPt.y})`}
                style={{ cursor: editable ? 'grab' : 'pointer', touchAction: editable ? 'none' : 'auto' }}
                onPointerDown={handleBallPointerDown}
                onClick={handleBallClick}
              >
                {/* Ball Glow */}
                <circle cx="0" cy="0" r="2.8" fill="url(#ballGlow)" />

                {/* Ball Body */}
                <circle cx="0" cy="0" r="1.1" fill="#ffffff" stroke="#1e293b" strokeWidth="0.25" />

                {/* Pentagon Markings */}
                <polygon points="0,-0.4 0.38,-0.12 0.23,0.35 -0.23,0.35 -0.38,-0.12" fill="#0f172a" />

                {isBallSelected && (
                  <circle cx="0" cy="0" r="2.0" fill="none" stroke="#f59e0b" strokeWidth="0.2" strokeDasharray="0.5,0.5" />
                )}
              </g>
            )
          })()}
        </svg>
      </div>

      {/* Pitch Footer / Quick State Legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px 12px',
          padding: '10px 16px',
          backgroundColor: '#0a0f18',
          borderTop: '1px solid var(--border-subtle)',
          fontSize: '0.75rem',
          color: 'var(--text-muted)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px 14px', flexWrap: 'wrap' }}>
          <span>
            Pitch Dimensions:{' '}
            <strong>{isVertical ? '68m × 105m (Vertical)' : '105m × 68m'}</strong>
          </span>
          <span>&bull;</span>
          <span>
            Ball: <strong>{ballPosition.zone || getPitchZone(ballPosition.x, ballPosition.y)}</strong> (x:
            {ballPosition.x}m, y:{ballPosition.y}m)
          </span>
          {spatialMetrics && (
            <>
              <span>&bull;</span>
              <span style={{ color: '#fda4af' }}>
                Funneling: <strong>{spatialMetrics.pressing_funnel?.replace('_', ' ') || 'standard'}</strong>
              </span>
            </>
          )}
          {isLowBlockFocus && spatialMetrics?.weakSideSwitchAvailable && (
            <>
              <span>&bull;</span>
              <span style={{ color: '#38bdf8' }}>
                Weak-Side Switch:{' '}
                <strong>
                  Open ({spatialMetrics.lowBlockMetrics?.weak_side_unscreened_width_meters}m{' '}
                  {spatialMetrics.lowBlockMetrics?.weak_side_target_flank})
                </strong>
              </span>
            </>
          )}
          {isPassingLanesVisible && (
            <>
              <span>&bull;</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#34d399' }}>
                  <span style={{ width: '12px', height: '2px', backgroundColor: '#10b981', display: 'inline-block' }} />
                  {isLowBlockFocus ? 'Sterile Open' : 'Open'}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#fbbf24' }}>
                  <span
                    style={{
                      width: '12px',
                      borderTop: '2px dashed #f59e0b',
                      display: 'inline-block',
                    }}
                  />
                  Contested
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: '#f87171' }}>
                  <span
                    style={{
                      width: '12px',
                      borderTop: '2px dashed #ef4444',
                      display: 'inline-block',
                    }}
                  />
                  Blocked (&times;)
                </span>
              </span>
            </>
          )}
        </div>

        {editable && (
          <span style={{ color: 'var(--color-pitch-light)' }}>
            Click or drag players / ball to update tactical coordinates
          </span>
        )}
      </div>
    </div>
  )
}
