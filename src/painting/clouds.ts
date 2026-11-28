import { Rng } from '../rng'
import type { SkyModel } from '../sky'
import { strokePoints, type BrushPoint } from './brush'

export const LOGICAL_W = 1280
export const LOGICAL_H = 800

export type CloudKind = 'puffy' | 'stratus' | 'wispy'

export interface StrokePath {
  points: BrushPoint[]
  born: number
  seed: number
}

export interface Cloud {
  kind: CloudKind
  cx: number
  cy: number
  w: number
  h: number
  tint: string
  shadowStrokes: StrokePath[]
  whiteStrokes: StrokePath[]
  blendStrokes: StrokePath[]
  fluffStrokes: StrokePath[]
}

export interface Wisp {
  points: BrushPoint[]
  born: number
  seed: number
}

export const TIMELINE = {
  skyStart: 0,
  streakStart: 320,
  streakEnd: 2600,
  sunStart: 700,
  sunEnd: 2500,
  starStart: 900,
  starEnd: 3400,
  shadowStart: 2150,
  shadowEnd: 5000,
  whiteStart: 4200,
  whiteEnd: 7700,
  blendStart: 6200,
  blendEnd: 8900,
  fluffStart: 7800,
  fluffEnd: 9800,
  hillsStart: 6500,
  hillsEnd: 9500,
  mistStart: 8600,
  mistEnd: 11200,
  grainStart: 9700,
  grainEnd: 12600,
  end: 12800,
}

function cloudStroke(
  rng: Rng,
  x: number,
  y: number,
  length: number,
  height: number,
  alpha: number,
  wobble: number,
  curve: number,
): BrushPoint[] {
  const endX = x + length
  const endY = y + curve
  return strokePoints(
    x,
    y,
    endX,
    endY,
    height,
    alpha,
    7,
    wobble,
    rng.range(0, 100),
  )
}

export function buildClouds(model: SkyModel, rng: Rng): { clouds: Cloud[]; wisps: Wisp[] } {
  const W = LOGICAL_W
  const H = LOGICAL_H
  const horizonY = H * 0.72
  const kind: CloudKind = model.isStratus ? 'stratus' : model.isWispy ? 'wispy' : 'puffy'
  const tint = model.cloudTint

  const clouds: Cloud[] = []
  const slots = model.cloudCount

  for (let i = 0; i < slots; i++) {
    const slot = (i + 0.5) / slots
    const cx = W * (0.06 + 0.88 * slot) + rng.range(-70, 70)
    const jitter = rng.range(-30, 30)
    let cy: number
    let w: number
    let h: number

    if (kind === 'stratus') {
      cy = horizonY - rng.range(6, 40) + jitter * 0.25
      w = W * rng.range(0.52, 0.72)
      h = rng.range(30, 56)
    } else if (kind === 'wispy') {
      cy = H * rng.range(0.1, 0.27) + jitter * 0.5
      w = W * rng.range(0.32, 0.48)
      h = rng.range(12, 24)
    } else {
      cy = horizonY - model.baseHeight * H + jitter
      w = W * rng.range(0.19, 0.31)
      h = H * rng.range(0.07, 0.115)
    }

    w *= model.stretch * rng.range(0.92, 1.1)
    h *= 1 + rng.range(-0.1, 0.12)

    const stagger = i * 160
    const shadowBorn = TIMELINE.shadowStart + stagger + rng.range(0, 140)
    const whiteBorn = TIMELINE.whiteStart + stagger + rng.range(0, 120)
    const blendBorn = TIMELINE.blendStart + stagger + rng.range(0, 150)
    const fluffBorn = TIMELINE.fluffStart + stagger + rng.range(0, 120)

    // Shadow silhouette — broad horizontal brush strokes at the cloud base.
    const shadowStrokes: StrokePath[] = []
    const shadowCount = kind === 'stratus' ? rng.int(7, 10) : kind === 'wispy' ? rng.int(4, 6) : rng.int(6, 9)
    for (let s = 0; s < shadowCount; s++) {
      const x = cx + rng.range(-0.42, 0.30) * w
      const y = cy + h * rng.range(0.12, 0.5)
      const len = w * rng.range(0.4, 0.68)
      shadowStrokes.push({
        points: cloudStroke(rng, x, y, len, h * rng.range(0.42, 0.75), rng.range(0.13, 0.2), rng.range(6, 16), rng.range(-8, 8)),
        born: shadowBorn + s * 85 + rng.range(0, 30),
        seed: rng.range(0, 9999),
      })
    }

    // Thick white highlight ridge — tight strokes along the top.
    const whiteStrokes: StrokePath[] = []
    const whiteCount = kind === 'stratus' ? rng.int(9, 13) : kind === 'wispy' ? rng.int(7, 10) : rng.int(9, 14)
    for (let s = 0; s < whiteCount; s++) {
      const x = cx + rng.range(-0.46, 0.16) * w
      const y = cy - h * rng.range(0.05, 0.42)
      const len = w * rng.range(0.32, 0.58)
      whiteStrokes.push({
        points: cloudStroke(rng, x, y, len, h * rng.range(0.34, 0.52), rng.range(0.3, 0.46), rng.range(4, 10), rng.range(-10, 10)),
        born: whiteBorn + s * 110 + rng.range(0, 40),
        seed: rng.range(0, 9999),
      })
    }

    // Bottom-edge blend — wide flat strokes that bleed the base into the sky.
    const blendStrokes: StrokePath[] = []
    const blendCount = rng.int(3, 5)
    for (let b = 0; b < blendCount; b++) {
      const x = cx + rng.range(-0.4, 0.2) * w
      const y = cy + h * rng.range(0.24, 0.55) + b * h * 0.12
      const len = w * rng.range(0.42, 0.6)
      blendStrokes.push({
        points: cloudStroke(rng, x, y, len, h * rng.range(0.28, 0.45), rng.range(0.1, 0.16), rng.range(8, 14), rng.range(-4, 4)),
        born: blendBorn + b * 150 + rng.range(0, 30),
        seed: rng.range(0, 9999),
      })
    }

    // Fluff pass — thin upward strokes plus one horizontal "mist" sweep.
    const fluffStrokes: StrokePath[] = []
    const fluffCount = rng.int(4, 6)
    for (let f = 0; f < fluffCount; f++) {
      const x = cx + rng.range(-0.44, 0.36) * w
      const y = cy - h * rng.range(0.28, 0.5)
      const len = Math.abs(rng.gaussian(1)) * h * rng.range(0.12, 0.26) + h * 0.18
      const dir = rng.range(0.65, 1.55)
      fluffStrokes.push({
        points: strokePoints(
          x,
          y,
          x - len * Math.sin(dir),
          y - len * Math.cos(dir),
          h * rng.range(0.16, 0.26),
          rng.range(0.06, 0.11),
          6,
          rng.range(3, 7),
          rng.range(0, 100),
        ),
        born: fluffBorn + f * 60 + rng.range(0, 24),
        seed: rng.range(0, 9999),
      })
    }
    fluffStrokes.push({
      points: cloudStroke(
        rng,
        cx - w * rng.range(0.42, 0.6),
        cy + h * 0.04,
        w * rng.range(0.8, 1.03),
        h * 0.22,
        rng.range(0.05, 0.085),
        rng.range(6, 12),
        rng.range(-3, 3),
      ),
      born: fluffBorn + fluffCount * 60,
      seed: rng.range(0, 9999),
    })

    clouds.push({ kind, cx, cy, w, h, tint, shadowStrokes, whiteStrokes, blendStrokes, fluffStrokes })
  }

  const wisps: Wisp[] = []
  for (let i = 0; i < model.wisps; i++) {
    const x = W * rng.range(0.06, 0.72)
    const y = H * rng.range(0.1, 0.26)
    const len = W * rng.range(0.28, 0.5)
    wisps.push({
      points: strokePoints(
        x,
        y,
        x + len,
        y + rng.range(-14, 14),
        rng.range(16, 30),
        rng.range(0.2, 0.32),
        10,
        rng.range(4, 12),
        rng.range(0, 100),
      ),
      born: TIMELINE.whiteStart + i * 220 + rng.range(0, 120),
      seed: rng.range(0, 9999),
    })
  }

  return { clouds, wisps }
}
