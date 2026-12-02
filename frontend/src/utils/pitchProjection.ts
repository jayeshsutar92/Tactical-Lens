import type { PitchPoint } from './passingLanes.ts'
import { PITCH_LENGTH, PITCH_WIDTH, clamp } from './zones.ts'

export type PitchOrientation = 'horizontal' | 'vertical'

export interface PitchRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PitchViewportConfig {
  viewBox: string
  width: number
  height: number
  padding: number
}

const VIEWBOX_PADDING = 4

export function getPitchViewport(orientation: PitchOrientation): PitchViewportConfig {
  const innerWidth = orientation === 'vertical' ? PITCH_WIDTH : PITCH_LENGTH
  const innerHeight = orientation === 'vertical' ? PITCH_LENGTH : PITCH_WIDTH
  const width = innerWidth + VIEWBOX_PADDING * 2
  const height = innerHeight + VIEWBOX_PADDING * 2

  return {
    viewBox: `${-VIEWBOX_PADDING} ${-VIEWBOX_PADDING} ${width} ${height}`,
    width,
    height,
    padding: VIEWBOX_PADDING,
  }
}

/**
 * Projects canonical 105x68m pitch coordinates into SVG viewport coordinates.
 * In vertical mode, rotates counter-clockwise so the attacking team plays bottom-to-top
 * while preserving left wing on the left (x=0) and right wing on the right (x=68).
 */
export function projectPoint(
  x: number,
  y: number,
  orientation: PitchOrientation,
): PitchPoint {
  if (orientation === 'vertical') {
    return {
      x: y,
      y: PITCH_LENGTH - x,
    }
  }
  return { x, y }
}

/**
 * Converts SVG viewport coordinates back into clamped canonical 105x68m pitch coordinates.
 */
export function unprojectPoint(
  svgX: number,
  svgY: number,
  orientation: PitchOrientation,
): PitchPoint {
  const canonicalX = orientation === 'vertical' ? PITCH_LENGTH - svgY : svgX
  const canonicalY = orientation === 'vertical' ? svgX : svgY

  return {
    x: Math.round(clamp(canonicalX, 0, PITCH_LENGTH) * 10) / 10,
    y: Math.round(clamp(canonicalY, 0, PITCH_WIDTH) * 10) / 10,
  }
}

/**
 * Projects a canonical (x, y, width, height) rectangle into the active orientation viewport.
 */
export function projectRect(
  x: number,
  y: number,
  width: number,
  height: number,
  orientation: PitchOrientation,
): PitchRect {
  if (orientation === 'vertical') {
    return {
      x: y,
      y: PITCH_LENGTH - (x + width),
      width: height,
      height: width,
    }
  }
  return { x, y, width, height }
}
