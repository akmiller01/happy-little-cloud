import { Rng } from '../rng'
import type { SkyModel } from '../sky'

export const LOGICAL_W = 1280
export const LOGICAL_H = 800

export interface Dab {
  x: number
  y: number
  r: number
  alpha: number
  born: number
}

export interface Stroke {
  x: number
  y: number
  w: number
  h: number
  alpha: number
  born: number
  sweep?: boolean
}

export type CloudKind = 'puffy' | 'stratus' | 'wispy'

export interface Cloud {
  kind: CloudKind
  cx: number
  cy: number
  w: number
  h: number
  shadowDabs: Dab[]
  whiteDabs: Dab[]
  blendStrokes: Stroke[]
  fluffStrokes: Stroke[]
  tint: string
  staggerWindowStart: number
}

export interface Wisp {
  x: number
  y: number
  w: number
  h: number
  alpha: number
  born: number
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

const STAGE_WINDOW = 2900

function buildDabs(
  rng: Rng,
  count: number,
  spreadX: number,
  birthStart: number,
  rMin: number,
  rMax: number,
  alphaMin: number,
  alphaMax: number,
): Dab[] {
  const dabs: Dab[] = []
  for (let i = 0; i < count; i++) {
    dabs.push({
      x: rng.gaussian(1) * spreadX,
      y: 0,
      r: rng.range(rMin, rMax),
      alpha: rng.range(alphaMin, alphaMax),
      born: birthStart + i * (STAGE_WINDOW / count) + rng.range(0, 45),
    })
  }
  return dabs
}

export function buildClouds(model: SkyModel, rng: Rng): { clouds: Cloud[]; wisps: Wisp[] } {
  const W = LOGICAL_W
  const H = LOGICAL_H
  const horizonY = H * 0.72
  const isLowStratus = model.isStratus
  const kind: CloudKind = isLowStratus ? 'stratus' : model.isWispy ? 'wispy' : 'puffy'
  const cloudTint = model.cloudTint

  const slots = model.cloudCount
  const clouds: Cloud[] = []

  for (let i = 0; i < slots; i++) {
    const slot = (i + 0.5) / slots
    const cx = W * (0.05 + 0.9 * slot) + rng.range(-70, 70)
    const jitter = rng.range(-26, 26)
    let cy: number
    let w: number
    let h: number

    if (kind === 'stratus') {
      cy = horizonY - rng.range(6, 34) + jitter * 0.3
      w = W * rng.range(0.44, 0.66)
      h = rng.range(24, 48)
    } else if (kind === 'wispy') {
      cy = H * rng.range(0.1, 0.28) + jitter * 0.5
      w = W * rng.range(0.3, 0.5)
      h = rng.range(11, 22)
    } else {
      cy = horizonY - model.baseHeight * H + jitter
      w = W * rng.range(0.17, 0.3)
      h = H * rng.range(0.07, 0.12)
    }

    w *= model.stretch * rng.range(0.9, 1.1)
    h *= 1 + (rng.range(-0.08, 0.12))

    const stagger = i * 240
    const shadowBirth = TIMELINE.shadowStart + stagger + rng.range(0, 150)
    const whiteBirth = TIMELINE.whiteStart + stagger + rng.range(0, 120)
    const blendBirth = TIMELINE.blendStart + stagger + rng.range(0, 160)
    const fluffBirth = TIMELINE.fluffStart + stagger + rng.range(0, 120)

    const whiteCount = kind === 'stratus' ? rng.int(38, 54) : kind === 'wispy' ? rng.int(9, 14) : rng.int(30, 46)
    const shadowCount = kind === 'stratus' ? rng.int(22, 32) : kind === 'wispy' ? rng.int(6, 10) : rng.int(20, 32)

    const whiteDabs = buildDabs(rng, whiteCount, w * 0.34, whiteBirth, 6, kind === 'stratus' ? 22 : 18, 0.28, 0.55)
    const shadowDabs = buildDabs(rng, shadowCount, w * 0.38, shadowBirth, 10, kind === 'stratus' ? 26 : 20, 0.14, 0.28)

    const whiteSpreadH = h * (kind === 'stratus' ? 1.3 : 0.42)
    const shadowSpreadH = h * (kind === 'stratus' ? 0.9 : 0.5)

    for (const d of whiteDabs) {
      d.x = cx + d.x
      d.y = cy - (kind === 'stratus' ? h * 0.34 : h * 0.2) + rng.gaussian(1) * whiteSpreadH
    }
    for (const d of shadowDabs) {
      d.x = cx + d.x
      d.y = cy + h * 0.22 + rng.gaussian(1) * shadowSpreadH
    }

    const blendStrokes: Stroke[] = []
    const blendCount = rng.int(4, 7)
    for (let b = 0; b < blendCount; b++) {
      blendStrokes.push({
        x: cx + rng.gaussian(1) * w * 0.1,
        y: cy + h * 0.32 + b * (h * 0.14),
        w: w * rng.range(1.14, 1.5),
        h: rng.range(16, 34),
        alpha: rng.range(0.08, 0.16),
        born: blendBirth + b * 70 + rng.range(0, 24),
      })
    }

    const fluffStrokes: Stroke[] = []
    const fluffCount = rng.int(4, 7)
    for (let fIdx = 0; fIdx < fluffCount; fIdx++) {
      fluffStrokes.push({
        x: cx + rng.gaussian(1) * w * 0.3,
        y: cy - h * 0.52 - rng.range(0, h * 0.42),
        w: rng.range(4, 9),
        h: rng.range(20, 46),
        alpha: rng.range(0.05, 0.11),
        born: fluffBirth + fIdx * 55 + rng.range(0, 30),
      })
    }
    const sweep: Stroke = {
      x: cx,
      y: cy + h * 0.08,
      w: w * rng.range(0.98, 1.22),
      h: rng.range(14, 24),
      alpha: rng.range(0.045, 0.075),
      born: fluffBirth + fluffCount * 60,
      sweep: true,
    }
    fluffStrokes.push(sweep)

    clouds.push({
      kind,
      cx,
      cy,
      w,
      h,
      shadowDabs,
      whiteDabs,
      blendStrokes,
      fluffStrokes,
      tint: cloudTint,
      staggerWindowStart: shadowBirth,
    })
  }

  const wisps: Wisp[] = []
  for (let i = 0; i < model.wisps; i++) {
    wisps.push({
      x: W * rng.range(0.1, 0.85),
      y: H * rng.range(0.12, 0.26),
      w: W * rng.range(0.26, 0.46),
      h: rng.range(10, 20),
      alpha: rng.range(0.18, 0.3),
      born: TIMELINE.whiteStart + i * 220 + rng.range(0, 120),
    })
  }

  return { clouds, wisps }
}
