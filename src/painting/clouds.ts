import { Rng } from '../rng'
import type { SkyModel } from '../sky'

export interface Dims {
  width: number
  height: number
}

export type CloudKind = 'puffy' | 'stratus' | 'wispy'

export interface Cloud {
  kind: CloudKind
  cx: number
  cy: number
  w: number
  h: number
  alpha: number
  tint: string
  shadowTint: string
  born: number
}

export const TIMELINE = {
  skyStart: 0,
  sunStart: 30,
  sunEnd: 450,
  starStart: 50,
  starEnd: 720,
  whiteStart: 520,
  whiteEnd: 1755,
  hillsStart: 1550,
  hillsEnd: 2430,
  mistStart: 2295,
  mistEnd: 2925,
  grainStart: 2540,
  grainEnd: 3170,
  sigStart: 3040,
  sigEnd: 3375,
  end: 3555,
}

function makeCloud(
  kind: CloudKind,
  cx: number,
  cy: number,
  w: number,
  h: number,
  alpha: number,
  born: number,
  tint: string,
  shadowTint: string,
): Cloud {
  return { kind, cx, cy, w, h, alpha, tint, shadowTint, born }
}

function emitCloudSlot(
  kind: CloudKind,
  cx: number,
  cy: number,
  w: number,
  h: number,
  alpha: number,
  born: number,
  tint: string,
  shadowTint: string,
): Cloud[] {
  if (kind === 'puffy') {
    return [
      makeCloud('puffy', cx - w * 0.1, cy - h * 0.05, w * 0.72, h * 0.95, alpha, born, tint, shadowTint),
      makeCloud('puffy', cx + w * 0.18, cy + h * 0.09, w * 0.86, h * 0.88, alpha * 0.92, born + 80, tint, shadowTint),
      makeCloud('puffy', cx + w * 0.02, cy - h * 0.3, w * 0.52, h * 0.72, alpha * 0.84, born + 150, tint, shadowTint),
    ]
  }
  if (kind === 'stratus') {
    return [
      makeCloud('stratus', cx - w * 0.06, cy, w * 0.74, h * 1.0, alpha, born, tint, shadowTint),
      makeCloud('stratus', cx + w * 0.2, cy + h * 0.1, w * 0.92, h * 0.92, alpha * 0.94, born + 75, tint, shadowTint),
    ]
  }
  return [
    makeCloud('wispy', cx - w * 0.05, cy, w * 0.86, h * 1.15, alpha, born, tint, shadowTint),
    makeCloud('wispy', cx + w * 0.08, cy - h * 0.35, w * 0.6, h * 0.9, alpha * 0.78, born + 95, tint, shadowTint),
  ]
}

export function buildClouds(model: SkyModel, rng: Rng, dims: Dims): Cloud[] {
  const W = dims.width
  const H = dims.height
  const horizonY = H * 0.72
  const kind: CloudKind = model.isStratus ? 'stratus' : 'puffy'
  const tint = model.cloudTint
  const shadowTint = model.shadowTint

  const clouds: Cloud[] = []
  const slots = model.cloudCount

  for (let i = 0; i < slots; i++) {
    const slot = (i + 0.5) / slots
    const cx = W * (0.06 + 0.88 * slot) + rng.range(-70, 70)
    const jitter = rng.range(-30, 30)
    let cy: number
    let w: number
    let h: number
    let alpha: number

    if (kind === 'stratus') {
      cy = horizonY - rng.range(6, 40) + jitter * 0.25
      w = W * rng.range(0.52, 0.72)
      h = rng.range(30, 56)
      alpha = rng.range(0.9, 1)
    } else {
      cy = horizonY - model.baseHeight * H + jitter
      w = W * rng.range(0.19, 0.31)
      h = H * rng.range(0.07, 0.115)
      alpha = rng.range(0.92, 1)
    }

    w *= model.stretch * rng.range(0.92, 1.1)
    h *= 1 + rng.range(-0.1, 0.12)

    const stagger = i * 60
    const born = TIMELINE.whiteStart + stagger + rng.range(0, 55)

    for (const mass of emitCloudSlot(kind, cx, cy, w, h, alpha, born, tint, shadowTint)) {
      clouds.push(mass)
    }
  }

  // High, thin cirrus wisps — soft wide washes, kept faint and distant.
  for (let i = 0; i < model.wisps; i++) {
    const cx = W * rng.range(0.12, 0.82)
    const cy = H * rng.range(0.08, 0.22)
    const w = W * rng.range(0.3, 0.52)
    const h = rng.range(9, 18)
    const born = TIMELINE.whiteStart + i * 85 + rng.range(0, 55)
    for (const mass of emitCloudSlot('wispy', cx, cy, w, h, rng.range(0.45, 0.62), born, tint, shadowTint)) {
      clouds.push(mass)
    }
  }

  return clouds
}
