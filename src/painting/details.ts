// Procedural scenery details — birds and foreground litter.
// Every shape here is deterministic given the job's seeded RNG at build time.
import type { Region } from '../regions'
import { lerpHex } from '../sky'

export interface Bird {
  x: number
  y: number
  span: number
  phase: number
}

export interface ForegroundRock {
  x: number
  y: number
  rx: number
  ry: number
  shade: number
}

export interface ForegroundScrub {
  x: number
  y: number
  h: number
  dry: boolean
  strokes: number
  seed: number
}

export interface ForegroundPebble {
  x: number
  y: number
  r: number
}

export interface ForegroundStreak {
  x: number
  y: number
  w: number
  alpha: number
}

export interface ForegroundSpec {
  tint: {
    base: string
    lite: string
    dark: string
    rock: string
    scrub: string
    grassStreak: string
  }
  rocks: ForegroundRock[]
  scrub: ForegroundScrub[]
  pebbles: ForegroundPebble[]
  streaks: ForegroundStreak[]
}

export interface GroundSpeck {
  x: number
  y: number
  r: number
  alpha: number
}

export function groundTintFor(region: Region): ForegroundSpec['tint'] {
  switch (region) {
    case 'coastal':
      return { base: '#c9a869', lite: '#e2c387', dark: '#7d6238', rock: '#39302c', scrub: '#6b5a3a', grassStreak: '#dcc086' }
    case 'desert':
      return { base: '#d2a268', lite: '#e6c07f', dark: '#8f6a42', rock: '#3d312b', scrub: '#7a5731', grassStreak: '#e3bd7e' }
    case 'mountains':
      return { base: '#7d6f53', lite: '#93886a', dark: '#423c31', rock: '#2b2621', scrub: '#4c4432', grassStreak: '#a39472' }
    case 'plains':
      return { base: '#a08f4e', lite: '#bfa96a', dark: '#574e2c', rock: '#38352d', scrub: '#565031', grassStreak: '#c2ab6b' }
    case 'forest':
      return { base: '#3c4f24', lite: '#5c7a33', dark: '#1d2912', rock: '#26241f', scrub: '#2c3320', grassStreak: '#5a732e' }
    case 'highlands':
      return { base: '#6a6336', lite: '#8d8250', dark: '#38331d', rock: '#2e2a22', scrub: '#403a24', grassStreak: '#8a7c47' }
  }
}

// --- birds ---
// Static silhouettes — gentle held-wing pose, no animation.
export function drawBirds(
  ctx: CanvasRenderingContext2D,
  birds: Bird[],
  color: string,
  alpha: number,
): void {
  if (alpha <= 0.01 || birds.length === 0) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  for (const b of birds) {
    const span = b.span
    const asymmetry = Math.sin(b.phase) * span * 0.06
    const lift = span * 0.3
    ctx.globalAlpha = alpha * 0.86
    ctx.lineWidth = Math.max(1.2, span * 0.085)
    for (const side of [-1, 1]) {
      const tipX = b.x + side * span
      const tipY = b.y - span * 0.18 + asymmetry * side
      ctx.beginPath()
      ctx.moveTo(b.x, b.y)
      ctx.quadraticCurveTo(b.x + side * span * 0.46, b.y - lift, tipX, tipY)
      ctx.stroke()
    }
  }
  ctx.restore()
}

// --- foreground litter ---
export function drawForeground(
  ctx: CanvasRenderingContext2D,
  fg: ForegroundSpec,
  fade: number,
  daylight: number,
): void {
  if (fade <= 0.02) return
  const { tint } = fg
  // Warped slightly darker at night — the palette darkens, not the alpha.
  const dim = 1 - (1 - daylight) * 0.55
  const tintDim = (hex: string): string => {
    const c = lerpHex(hex, '#12151f', 1 - dim)
    return c === hex ? hex : c
  }

  ctx.save()
  ctx.globalAlpha = fade

  // Loose grass/ground streaks — long horizontal brushes.
  ctx.lineCap = 'round'
  for (const s of fg.streaks) {
    ctx.globalAlpha = fade * s.alpha
    ctx.strokeStyle = tintDim(tint.grassStreak)
    ctx.lineWidth = 3.4 + s.w * 0.035
    ctx.beginPath()
    ctx.moveTo(s.x, s.y)
    ctx.quadraticCurveTo(s.x + s.w * 0.5, s.y - 5, s.x + s.w, s.y + 2)
    ctx.stroke()
  }

  // Pebbles.
  for (const p of fg.pebbles) {
    ctx.globalAlpha = fade * 0.82
    ctx.fillStyle = tintDim(tint.rock)
    ctx.beginPath()
    ctx.ellipse(p.x, p.y, p.r * 1.5, p.r, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Rocks — darker base + lit rim highlight.
  for (const r of fg.rocks) {
    ctx.globalAlpha = fade * 0.92
    ctx.fillStyle = tintDim(tint.rock)
    ctx.beginPath()
    ctx.ellipse(r.x, r.y, r.rx, r.ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = fade * 0.55
    ctx.fillStyle = tintDim(tint.lite)
    ctx.beginPath()
    ctx.ellipse(r.x - r.rx * 0.22, r.y - r.ry * 0.38, r.rx * 0.52, r.ry * 0.34, -0.35, 0, Math.PI * 2)
    ctx.fill()
  }

  // Dry scrub / grass tufts — narrow wicked strokes from the base.
  for (const s of fg.scrub) {
    const strokes = s.strokes
    for (let k = 0; k < strokes; k++) {
      const spread = (k - (strokes - 1) / 2) / Math.max(1, strokes - 1)
      const tipX = s.x + spread * s.h * 1.7
      const tipY = s.y - s.h * (0.55 + Math.abs(spread) * 0.45)
      const bow = Math.sin(s.seed * 1.7 + k * 1.1) * s.h * 0.3
      ctx.globalAlpha = fade * (s.dry ? 0.6 : 0.72)
      ctx.strokeStyle = tintDim(tint.scrub)
      ctx.lineWidth = s.dry ? 1.7 : 2.3
      ctx.beginPath()
      ctx.moveTo(s.x, s.y)
      ctx.quadraticCurveTo(s.x + spread * s.h * 0.55 + bow, s.y - s.h * 0.55, tipX, tipY)
      ctx.stroke()
    }
  }

  ctx.restore()
}

// Light speckles on the meadow/ground when it snows.
export function drawGroundSnow(
  ctx: CanvasRenderingContext2D,
  specks: GroundSpeck[],
  fade: number,
): void {
  if (fade <= 0.02 || specks.length === 0) return
  ctx.save()
  ctx.fillStyle = '#eef4fc'
  for (const p of specks) {
    ctx.globalAlpha = p.alpha * fade
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}
