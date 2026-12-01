import { Rng } from '../rng'
import type { SkyModel } from '../sky'
import { TIMELINE, buildClouds, type Cloud, type Dims } from './clouds'
import { REGION_HILLS, DISTANT_TINT, type Region, type RidgeSpec, type TreeStyle } from '../regions'
import { lerpHex } from '../sky'
import { drawStroke } from './brush'
import {
  groundTintFor,
  drawForeground,
  drawBirds,
  drawGroundSnow,
  type Bird,
  type ForegroundSpec,
  type GroundSpeck,
} from './details'

export interface RidgeProfile {
  baseY: number
  amp1: number
  amp2: number
  w1: number
  w2: number
  p1: number
  p2: number
  peaks: boolean
}

export interface TreeShape {
  x: number
  y: number
  h: number
  kind: 'tree' | 'cabin'
}

export interface Job {
  model: SkyModel
  region: Region
  treeStyle: TreeStyle
  clouds: Cloud[]
  stars: { x: number; y: number; r: number; phase: number; speed: number; alpha: number }[]
  distantHil: RidgeProfile
  farHil: RidgeProfile
  nearHil: RidgeProfile
  distantTrees: { x: number; y: number; h: number }[]
  trees: TreeShape[]
  birds: Bird[]
  foreground: ForegroundSpec | null
  groundSpecks: GroundSpeck[] | null
  seed: number
}

function ridgeProfile(rng: Rng, spec: RidgeSpec, baseY: number, peaks: boolean): RidgeProfile {
  return {
    baseY,
    amp1: spec.amp1 * rng.range(0.78, 1.18),
    amp2: spec.amp2 * rng.range(0.78, 1.18),
    w1: rng.range(spec.w1Range[0], spec.w1Range[1]),
    w2: rng.range(spec.w2Range[0], spec.w2Range[1]),
    p1: rng.range(0, Math.PI * 2),
    p2: rng.range(0, Math.PI * 2),
    peaks,
  }
}

function hillY(h: RidgeProfile, x: number): number {
  if (h.peaks) {
    const tri = (c: number) => {
      const t = (((c / (2 * Math.PI)) % 1) + 1) % 1
      return 1 - Math.abs(t * 2 - 1)
    }
    const peak =
      tri(x * h.w1 + h.p1) * h.amp1 * 0.72 +
      tri(x * h.w2 + h.p2) * h.amp2 * 0.5
    return h.baseY - peak
  }
  return h.baseY - (Math.sin(x * h.w1 + h.p1) * h.amp1 + Math.sin(x * h.w2 + h.p2) * h.amp2)
}

function ridgeEdge(
  ctx: CanvasRenderingContext2D,
  h: RidgeProfile,
  width: number,
  color: string,
  lineWidth: number,
  alpha: number,
): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = lineWidth
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.globalAlpha = alpha
  ctx.beginPath()
  let first = true
  for (let x = -20; x <= width + 20; x += 8) {
    const y = hillY(h, x)
    if (first) {
      ctx.moveTo(x, y)
      first = false
    } else {
      ctx.lineTo(x, y)
    }
  }
  ctx.stroke()
  ctx.restore()
}

export function createJob(model: SkyModel, seed: number, region: Region, dims: Dims): Job {
  const rng = new Rng(seed)
  const W = dims.width
  const H = dims.height
  const horizonY = H * 0.72

  const clouds = buildClouds(model, rng, dims)

  const stars: Job['stars'] = []
  for (let i = 0; i < model.starCount; i++) {
    stars.push({
      x: rng.range(0, W),
      y: rng.range(0, horizonY - 48),
      r: rng.range(0.5, 1.7),
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.0006, 0.0018),
      alpha: rng.range(0.35, 1),
    })
  }

  const hills = REGION_HILLS[region]
  const distantHil = ridgeProfile(rng, hills.distant, H * hills.distant.baseFrac, hills.peaks)
  const farHil = ridgeProfile(rng, hills.far, H * hills.far.baseFrac, hills.peaks)
  const nearHil = ridgeProfile(rng, hills.near, H * hills.near.baseFrac, hills.peaks)

  // Forested silhouette spikes along the distant ridge crest
  const distantTrees: Job['distantTrees'] = []
  if (region === 'forest') {
    const rich = rng.int(12, 16)
    for (let i = 0; i < rich; i++) {
      const x = W * rng.range(0.03, 0.97)
      distantTrees.push({ x, y: hillY(distantHil, x), h: rng.range(9, 22) })
    }
  }

  const trees: Job['trees'] = []
  const treeCount = rng.int(hills.treeCount[0], hills.treeCount[1])
  for (let i = 0; i < treeCount; i++) {
    const x = W * rng.range(0.04, 0.95)
    const y = hillY(nearHil, x) + rng.range(-4, 6)
    trees.push({ x, y, h: rng.range(hills.treeHeight[0], hills.treeHeight[1]), kind: 'tree' })
  }

  // A little cabin replaces one tree — a small chance per painting, every region.
  // Keep it out of the signature zone (bottom-right corner) where the brush script sits.
  if (trees.length > 2 && rng.range(0, 1) < 0.45) {
    const candidates = trees.filter((t) => t.x < W * 0.72)
    const pool = candidates.length > 0 ? candidates : trees
    const tallest = pool.reduce((best, t) => (t.h > best.h ? t : best), pool[0])
    tallest.kind = 'cabin'
    tallest.h = rng.range(62, 84)
  }

  // Birds — a few small silhouettes drifting through the sky.
  const birds: Job['birds'] = []
  const birdCount = rng.range(0, 1) < 0.66 ? 1 : 2
  for (let i = 0; i < birdCount; i++) {
    birds.push({
      x: W * rng.range(0.16, 0.76),
      y: horizonY * rng.range(0.32, 0.62),
      span: rng.range(12, 22),
      phase: rng.range(0, Math.PI * 2),
    })
  }

  // Foreground litter — region-tinted rocks, dry scrub, pebbles and loose streaks.
  const fg: ForegroundSpec = { tint: groundTintFor(region), rocks: [], scrub: [], pebbles: [], streaks: [] }
  const inSigZone = (x: number, y: number) => x > W * 0.7 && y > H * 0.86
  const rockCount = region === 'mountains' || region === 'coastal' ? rng.int(6, 9) : rng.int(4, 7)
  for (let i = 0; i < rockCount; i++) {
    const x = W * rng.range(0.03, 0.95)
    const y = H * rng.range(0.885, 0.955)
    if (inSigZone(x, y)) continue
    const rx = rng.range(9, 24)
    fg.rocks.push({ x, y, rx, ry: rx * rng.range(0.42, 0.62), shade: rng.range(0, 1) })
  }
  const scrubCount = region === 'coastal' || region === 'desert' || region === 'plains' ? rng.int(7, 12) : rng.int(5, 9)
  const dryRegion = region === 'desert' || region === 'coastal' || region === 'plains'
  for (let i = 0; i < scrubCount; i++) {
    const x = W * rng.range(0.03, 0.95)
    const y = H * rng.range(0.875, 0.955)
    if (inSigZone(x, y)) continue
    fg.scrub.push({
      x, y,
      h: rng.range(13, 30),
      dry: dryRegion ? rng.range(0, 1) < 0.85 : rng.range(0, 1) < 0.3,
      strokes: rng.int(4, 7),
      seed: rng.range(0, 100),
    })
  }
  for (let i = 0; i < rng.int(9, 16); i++) {
    fg.pebbles.push({ x: W * rng.range(0.02, 0.98), y: H * rng.range(0.895, 0.985), r: rng.range(1.4, 3.6) })
  }
  for (let i = 0; i < rng.int(3, 6); i++) {
    fg.streaks.push({
      x: W * rng.range(0.05, 0.72),
      y: H * rng.range(0.9, 0.94),
      w: W * rng.range(0.09, 0.22),
      alpha: rng.range(0.12, 0.22),
    })
  }

  // Ground speckle under snowfall.
  let groundSpecks: GroundSpeck[] | null = null
  if (model.precipitation === 'snow') {
    groundSpecks = []
    const count = rng.int(34, 70)
    for (let i = 0; i < count; i++) {
      groundSpecks.push({
        x: W * rng.range(0.02, 0.98),
        y: H * rng.range(0.82, 0.985),
        r: rng.range(1.2, 3.4),
        alpha: rng.range(0.45, 0.9),
      })
    }
  }

  return {
    model, region, treeStyle: hills.treeStyle, clouds, stars, distantHil, farHil, nearHil,
    distantTrees, trees, birds, foreground: fg, groundSpecks, seed,
  }
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)
}

function windowProgress(elapsed: number, start: number, end: number): number {
  if (elapsed <= start) return 0
  if (elapsed >= end) return 1
  return (elapsed - start) / (end - start)
}

function hash01(n: number): number {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return s - Math.floor(s)
}

function drawPrecipitation(
  ctx: CanvasRenderingContext2D,
  job: Job,
  width: number,
  height: number,
  elapsed: number,
): void {
  const { model } = job
  if (model.precipitation === 'none') return
  const fade = windowProgress(elapsed, TIMELINE.end - 250, TIMELINE.end + 450)
  if (fade <= 0) return

  const intensity = model.precipIntensity ?? 0.5
  const t = Math.max(0, (elapsed - TIMELINE.end) / 1000)
  ctx.save()

  if (model.precipitation === 'rain') {
    const count = Math.round(70 + 90 * intensity)
    const slant = 14 + Math.min(110, (model.windMph ?? 0) * 2.6)
    ctx.lineWidth = 1.3
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#c2d3e8'
    for (let i = 0; i < count; i++) {
      const ySpan = height + 120
      const speed = 560 + hash01(i * 3.1 + 20) * 280
      const y0 = hash01(i * 2.31 + 7) * ySpan
      const x = hash01(i * 1.73 + 5) * (width + 140) - 70
      const y = (((y0 + speed * t) % ySpan) + ySpan) % ySpan - 60
      const len = 10 + hash01(i * 1.11 + 42) * 12
      ctx.globalAlpha = (0.28 + hash01(i * 1.97 + 77) * 0.36) * fade
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - slant * 0.016, y + len)
      ctx.stroke()
    }
  } else {
    const count = Math.round(70 + 78 * intensity)
    for (let i = 0; i < count; i++) {
      const fall = 30 + hash01(i * 1.71 + 60) * 38
      const sway = 10 + hash01(i * 1.33 + 31) * 18
      const wob = Math.sin(t * (0.6 + hash01(i * 2.13 + 12) * 0.9) + hash01(i * 1.97 + 2) * 6.2832) * sway
      const x = hash01(i * 1.37 + 3) * (width + 80) - 40 + wob
      const ySpan = height + 90
      const y0 = hash01(i * 2.71 + 9) * ySpan
      const y = (((y0 + fall * t) % ySpan) + ySpan) % ySpan - 45
      const r = 0.9 + hash01(i * 1.97 + 51) * 3.4
      const soft = hash01(i * 2.33 + 17) < 0.42
      ctx.globalAlpha = (0.4 + hash01(i * 1.43 + 43) * 0.52) * fade
      ctx.fillStyle = soft ? '#e4ecf6' : '#f7fafe'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      if (soft) {
        ctx.globalAlpha = 0.18 * fade
        ctx.beginPath()
        ctx.arc(x, y, r * 1.9, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  ctx.restore()
}

function rgbaOf(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

function ellipseWash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rx)
  g.addColorStop(0, rgbaOf(color, alpha))
  g.addColorStop(0.62, rgbaOf(color, alpha * 0.58))
  g.addColorStop(1, rgbaOf(color, 0))
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1, ry / rx)
  ctx.translate(-x, -y)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, rx, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawCloudBody(ctx: CanvasRenderingContext2D, cloud: Cloud, fade: number): void {
  const { cx, w, h, tint, shadowTint } = cloud
  const alpha = fade * cloud.alpha
  if (alpha <= 0.01) return

  const k = cloud.kind === 'stratus' ? 1.55 : cloud.kind === 'wispy' ? 0.72 : 1
  const cy = cloud.cy

  ctx.save()
  ctx.globalAlpha = 1

  // Soft shadow mass under the cloud — one wide, flat, feathered wash.
  ellipseWash(ctx, cx, cy + h * 0.36, w * 0.66, h * 0.55 * k, shadowTint, 0.5 * alpha)

  // Main volume — three overlapping broad washes for a bumpy silhouette.
  ellipseWash(ctx, cx - w * 0.24, cy + h * 0.02, w * 0.44, h * 0.56 * k, tint, 0.6 * alpha)
  ellipseWash(ctx, cx + w * 0.22, cy + h * 0.04, w * 0.46, h * 0.54 * k, tint, 0.6 * alpha)
  ellipseWash(ctx, cx, cy - h * 0.12, w * 0.5, h * 0.64 * k, tint, 0.7 * alpha)

  // Bright crest — warm-cream wash along the top, catching light.
  const crest = lerpHex(tint, '#ffefc8', 0.64)
  ellipseWash(ctx, cx - w * 0.06, cy - h * 0.34, w * 0.36, h * 0.3 * k, crest, 0.66 * alpha)
  ellipseWash(ctx, cx + w * 0.12, cy - h * 0.32, w * 0.2, h * 0.18 * k, crest, 0.5 * alpha)

  // Tapered skirts at both ends — short narrow washes for the thin edge.
  ellipseWash(ctx, cx - w * 0.48, cy + h * 0.08, w * 0.2, h * 0.26 * k, tint, 0.36 * alpha)
  ellipseWash(ctx, cx + w * 0.48, cy + h * 0.08, w * 0.2, h * 0.26 * k, tint, 0.36 * alpha)

  ctx.restore()
}

function drawCabin(
  ctx: CanvasRenderingContext2D,
  t: TreeShape,
  color: string,
  alpha: number,
  daylight: number,
): void {
  const w = t.h * 1.55
  const bodyH = t.h * 0.7
  const roofH = t.h * 0.44
  const x0 = t.x - w / 2
  const bodyTop = t.y - bodyH

  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color

  // Soft under-shadow, like the trees.
  ctx.globalAlpha = alpha * 0.5
  ctx.beginPath()
  ctx.ellipse(t.x, t.y + 3, Math.max(w * 0.62, 8), Math.max(t.h * 0.12, 3), 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = alpha

  // Chimney on the right slope — a quiet dark silhouette at the roofline.
  const chimX = t.x + w * 0.3
  const chimW = Math.max(5, w * 0.11)
  ctx.globalAlpha = alpha
  ctx.fillRect(chimX - chimW / 2, bodyTop - roofH * 0.92, chimW, roofH * 0.94)

  // Body.
  ctx.beginPath()
  ctx.rect(x0, bodyTop, w, bodyH)
  ctx.fill()

  // Plank siding — thin horizontal seams across the body.
  ctx.save()
  ctx.globalAlpha = alpha * 0.3
  ctx.strokeStyle = lerpHex('#05060b', color, 0.25)
  ctx.lineWidth = 1.1
  const planks = 4
  for (let i = 1; i <= planks; i++) {
    const py = bodyTop + (bodyH * i) / (planks + 1)
    ctx.beginPath()
    ctx.moveTo(x0 + 2, py + Math.sin(i * 2.3 + t.x * 0.01) * 0.8)
    ctx.lineTo(x0 + w - 2, py + Math.cos(i * 1.7 + t.x * 0.013) * 0.8)
    ctx.stroke()
  }
  ctx.restore()

  // Roof — slightly asymmetric gable with a little overhang.
  ctx.beginPath()
  ctx.moveTo(x0 - w * 0.1, bodyTop + 1.5)
  ctx.lineTo(t.x + w * 0.07, bodyTop - roofH)
  ctx.lineTo(x0 + w * 1.1, bodyTop + 1.5)
  ctx.closePath()
  ctx.fill()

  // Warm window — brighter glow when the sun is low, dark glass by day.
  const ww = w * 0.2
  const wh = bodyH * 0.44
  const wx = t.x - w * 0.08 - ww / 2
  const wy = bodyTop + bodyH * 0.28
  const lit = daylight < 0.42
  const litAlpha = 1 - Math.min(1, daylight * 1.35)
  if (lit) {
    const glow = ctx.createRadialGradient(wx + ww / 2, wy + wh / 2, 1, wx + ww / 2, wy + wh / 2, w * 0.58)
    glow.addColorStop(0, `rgba(255, 214, 138, ${0.62 * litAlpha})`)
    glow.addColorStop(1, 'rgba(255, 214, 138, 0)')
    ctx.save()
    ctx.globalAlpha = alpha * 0.8 * litAlpha
    ctx.fillStyle = glow
    ctx.fillRect(x0 - w * 0.34, bodyTop - roofH - 6, w * 1.68, bodyH + roofH + 6)
    ctx.restore()
    ctx.save()
    ctx.globalAlpha = alpha * litAlpha
    ctx.fillStyle = '#ffe1a0'
    ctx.fillRect(wx, wy, ww, wh)
    // Window panes — a dark mullion cross.
    ctx.globalAlpha = alpha * litAlpha * 0.55
    ctx.fillStyle = '#05060b'
    ctx.fillRect(wx + ww / 2 - 0.8, wy, 1.6, wh)
    ctx.fillRect(wx, wy + wh / 2 - 0.8, ww, 1.6)
    ctx.restore()
  } else {
    ctx.save()
    ctx.globalAlpha = alpha * 0.9
    ctx.fillStyle = lerpHex('#0e1218', color, 0.35)
    ctx.fillRect(wx, wy, ww, wh)
    ctx.restore()
  }

  // Door on the opposite side of the window.
  const dw = w * 0.16
  const dh = bodyH * 0.62
  const dx = t.x + w * 0.28 - dw / 2
  const dy = t.y - dh
  ctx.save()
  ctx.globalAlpha = alpha * 0.72
  ctx.fillStyle = lerpHex('#0d0f16', color, 0.55 * daylight)
  ctx.fillRect(dx, dy, dw, dh)
  ctx.restore()

  ctx.restore()
}

function drawTree(
  ctx: CanvasRenderingContext2D,
  t: TreeShape,
  style: TreeStyle,
  color: string,
  alpha: number,
): void {
  const top = t.y - t.h
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color

  // Soft under-shadow, common to every style.
  ctx.globalAlpha = alpha * 0.5
  ctx.beginPath()
  ctx.ellipse(t.x, t.y + 3, Math.max(t.h * 0.46, 6), Math.max(t.h * 0.14, 3), 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = alpha

  if (style === 'pine') {
    ctx.beginPath()
    ctx.moveTo(t.x, top)
    ctx.lineTo(t.x - t.h * 0.34, top + t.h * 0.6)
    ctx.lineTo(t.x + t.h * 0.34, top + t.h * 0.6)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(t.x, top + t.h * 0.28)
    ctx.lineTo(t.x - t.h * 0.44, top + t.h * 0.84)
    ctx.lineTo(t.x + t.h * 0.44, top + t.h * 0.84)
    ctx.closePath()
    ctx.fill()
    ctx.fillRect(t.x - 1.4, top + t.h * 0.8, 2.8, t.h * 0.24)
  } else if (style === 'canopy') {
    const puff = (px: number, py: number, r: number) => {
      ctx.beginPath()
      ctx.arc(px, py, r, 0, Math.PI * 2)
      ctx.fill()
    }
    puff(t.x, top + t.h * 0.38, t.h * 0.36)
    puff(t.x - t.h * 0.2, top + t.h * 0.54, t.h * 0.26)
    puff(t.x + t.h * 0.2, top + t.h * 0.54, t.h * 0.27)
    // Warm dapple — a sunlit highlight catching the crown.
    ctx.save()
    ctx.globalAlpha = alpha * 0.4
    ctx.fillStyle = lerpHex(color, '#ffedc2', 0.26)
    ctx.beginPath()
    ctx.arc(t.x - t.h * 0.1, top + t.h * 0.26, t.h * 0.15, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    ctx.fillRect(t.x - 1.6, top + t.h * 0.55, 3.2, t.h * 0.45)
  } else if (style === 'cypress') {
    ctx.beginPath()
    ctx.ellipse(t.x, top + t.h * 0.44, t.h * 0.16, t.h * 0.46, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(t.x - 1.2, top + t.h * 0.82, 2.4, t.h * 0.18)
  } else if (style === 'shrub') {
    ctx.beginPath()
    ctx.ellipse(t.x, t.y - t.h * 0.32, t.h * 1.05, t.h * 0.5, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(t.x + t.h * 0.55, t.y - t.h * 0.42, t.h * 0.6, t.h * 0.3, 0, 0, Math.PI * 2)
    ctx.fill()
  } else if (style === 'tuft') {
    ctx.strokeStyle = color
    ctx.lineWidth = 1.7
    ctx.lineCap = 'round'
    for (let k = -2; k <= 2; k++) {
      const tipX = t.x + k * t.h * 0.42
      const tipY = t.y - t.h * (0.8 + 0.22 * Math.abs(Math.sin(k * 1.7)))
      ctx.beginPath()
      ctx.moveTo(t.x, t.y)
      ctx.quadraticCurveTo(t.x + k * t.h * 0.2, t.y - t.h * 0.5, tipX, tipY)
      ctx.stroke()
    }
  }
  ctx.restore()
}

function drawSnowCaps(
  ctx: CanvasRenderingContext2D,
  job: Job,
  width: number,
  fade: number,
): void {
  const { distantHil, model } = job
  // Walk the profile and find local peaks above a threshold
  const pts: { x: number; y: number }[] = []
  for (let x = -10; x <= width + 10; x += 6) {
    pts.push({ x, y: hillY(distantHil, x) })
  }
  const threshold = distantHil.baseY - distantHil.amp1 * 0.32
  const snowBase = lerpHex('#eef4ff', model.palette.horizon, 0.28)
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    if (p1.y < p0.y && p1.y < p2.y && p1.y < threshold) {
      const capW = Math.min(64, Math.max(20, distantHil.amp1 * 0.34))
      const capH = Math.max(12, distantHil.amp1 * 0.24)
      ctx.save()
      ctx.globalAlpha = 0.78 * fade
      ctx.fillStyle = snowBase
      ctx.beginPath()
      ctx.moveTo(p1.x, p1.y + 1)
      ctx.lineTo(p1.x - capW * 0.5, p1.y + capH)
      ctx.quadraticCurveTo(p1.x, p1.y + capH * 0.72, p1.x + capW * 0.5, p1.y + capH)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }
}

function fillHills(
  ctx: CanvasRenderingContext2D,
  job: Job,
  width: number,
  height: number,
  distantProgress: number,
  farProgress: number,
  nearProgress: number,
): void {
  const { model, region } = job
  const H = height

  // --- Distant peaks/hills: painted first, sweeping left to right ---
  if (distantProgress > 0) {
    const p = distantProgress
    ctx.save()
    ctx.beginPath()
    ctx.rect(-30, -30, width * p + 30, H + 60)
    ctx.clip()

    const haze = lerpHex(model.palette.horizon, DISTANT_TINT[region], 0.22)
    const mountainBoost = region === 'mountains' ? 1 : 0
    const dLight = lerpHex(haze, model.palette.hillFar, 0.24 + 0.1 * mountainBoost)
    const dDark = lerpHex(haze, model.palette.hillFar, 0.46 + 0.14 * mountainBoost)
    const dGrad = ctx.createLinearGradient(0, H * 0.42, 0, H)
    dGrad.addColorStop(0, dLight)
    dGrad.addColorStop(1, dDark)
    ctx.globalAlpha = 0.88 + 0.12 * mountainBoost
    ctx.fillStyle = dGrad
    ctx.beginPath()
    ctx.moveTo(-30, H + 30)
    for (let x = -30; x <= width + 30; x += 10) ctx.lineTo(x, hillY(job.distantHil, x))
    ctx.lineTo(width + 30, H + 30)
    ctx.closePath()
    ctx.fill()

    if (region === 'mountains') drawSnowCaps(ctx, job, width, p)

    // Forested distant ridge — dark pine spikes along the crest
    if (job.distantTrees.length > 0) {
      ctx.save()
      ctx.globalAlpha = 0.78 * p
      ctx.fillStyle = lerpHex(model.palette.hillFar, '#0e1a1a', 0.55)
      for (const tr of job.distantTrees) {
        const h2 = tr.h
        ctx.beginPath()
        ctx.moveTo(tr.x, tr.y - h2)
        ctx.lineTo(tr.x - h2 * 0.34, tr.y)
        ctx.lineTo(tr.x + h2 * 0.34, tr.y)
        ctx.closePath()
        ctx.fill()
      }
      ctx.restore()
    }

    const crest: { x: number; y: number; width: number; alpha: number }[] = []
    for (let x = 0; x <= width; x += 10) {
      crest.push({ x, y: hillY(job.distantHil, x), width: 2.6, alpha: 0.3 * p })
    }
    drawStroke(ctx, crest, model.palette.mist, { passes: 2, fade: p, seed: 37, bristle: false })
    ridgeEdge(ctx, job.distantHil, width, lerpHex(model.palette.hillFar, '#06080f', 0.42), 1.1, 0.34 * p)

    // Loose slope brush-strokes tucked under the distant ridge.
    for (let i = 0; i < 2; i++) {
      const dy = 12 + i * 20
      const pts: { x: number; y: number; width: number; alpha: number }[] = []
      for (let x = -10; x <= width + 10; x += 36) {
        pts.push({
          x,
          y: hillY(job.distantHil, x) + dy + Math.sin(x * 0.009 + i * 1.7) * 6,
          width: 26 - i * 5,
          alpha: 0.14 * p,
        })
      }
      drawStroke(ctx, pts, model.palette.hillFar, { passes: 2, fade: p, seed: 31 + i * 7, bristle: false })
    }
    ctx.restore()

    if (p < 1) {
      const fx = Math.min(width, width * p)
      ellipseWash(ctx, fx, hillY(job.distantHil, fx) - 2, 26, 13, dLight, 0.42 * p)
    }
  }

  // --- Far hill: painted first, sweeping left to right ---
  if (farProgress > 0) {
    const p = farProgress
    ctx.save()
    ctx.beginPath()
    ctx.rect(-30, -30, width * p + 30, H + 60)
    ctx.clip()

    const farGrad = ctx.createLinearGradient(0, H * 0.6, 0, H)
    farGrad.addColorStop(0, model.palette.hillFar)
    farGrad.addColorStop(1, lerpHex(model.palette.hillNear, '#10142a', 0.3))
    ctx.fillStyle = farGrad
    ctx.beginPath()
    ctx.moveTo(-30, H + 30)
    for (let x = -30; x <= width + 30; x += 12) ctx.lineTo(x, hillY(job.farHil, x))
    ctx.lineTo(width + 30, H + 30)
    ctx.closePath()
    ctx.fill()

    const farRidge: { x: number; y: number; width: number; alpha: number }[] = []
    for (let x = 0; x <= width; x += 14) {
      farRidge.push({ x, y: hillY(job.farHil, x), width: 3.2, alpha: 0.42 * p })
    }
    drawStroke(ctx, farRidge, model.palette.mist, { passes: 2, fade: p, seed: 53, bristle: false })
    ridgeEdge(ctx, job.farHil, width, lerpHex(model.palette.hillNear, '#05070e', 0.5), 1.6, 0.5 * p)

    const fPts: { x: number; y: number; width: number; alpha: number }[] = []
    for (let x = -10; x <= width + 10; x += 34) {
      fPts.push({
        x,
        y: hillY(job.farHil, x) + 16 + Math.sin(x * 0.008 + 1.2) * 7,
        width: 22,
        alpha: 0.15 * p,
      })
    }
    drawStroke(ctx, fPts, model.palette.hillFar, { passes: 2, fade: p, seed: 55, bristle: false })
    ctx.restore()

    // Soft brush blob riding the leading edge — the "painting" brush.
    if (p < 1) {
      const fx = Math.min(width, width * p)
      ellipseWash(ctx, fx, hillY(job.farHil, fx) - 2, 30, 16, model.palette.hillFar, 0.5 * p)
      ellipseWash(ctx, fx, hillY(job.farHil, fx) - 2, 15, 10, model.palette.hillNear, 0.62 * p)
    }
  }

  // --- Near hill: painted over the far one, full sweep ---
  if (nearProgress > 0) {
    const p = nearProgress
    ctx.save()
    ctx.beginPath()
    ctx.rect(-30, -30, width * p + 30, H + 60)
    ctx.clip()

    const nearGrad = ctx.createLinearGradient(0, H * 0.68, 0, H)
    nearGrad.addColorStop(0, model.palette.hillNear)
    nearGrad.addColorStop(1, lerpHex('#05070e', model.palette.hillNear, 0.5 * model.daylight + 0.18))
    ctx.fillStyle = nearGrad
    ctx.beginPath()
    ctx.moveTo(-30, H + 30)
    for (let x = -30; x <= width + 30; x += 12) ctx.lineTo(x, hillY(job.nearHil, x))
    ctx.lineTo(width + 30, H + 30)
    ctx.closePath()
    ctx.fill()

    // Painted ridge along the silhouette.
    const nearRidge: { x: number; y: number; width: number; alpha: number }[] = []
    for (let x = 0; x <= width; x += 8) {
      nearRidge.push({ x, y: hillY(job.nearHil, x), width: 5.2, alpha: 0.6 * p })
    }
    drawStroke(ctx, nearRidge, model.palette.tree, { passes: 2, fade: p, seed: 71, bristle: false })
    ridgeEdge(ctx, job.nearHil, width, model.palette.tree, 2.4, 0.82 * p)

    // A stream cut through the scene — drawn inside the same sweep.

    // Loose horizontal smears across the near hill.
    for (let s = 0; s < 3; s++) {
      const y0 = hillY(job.nearHil, 0) - 4 + s * 20
      const sweep: { x: number; y: number; width: number; alpha: number }[] = []
      for (let x = -10; x <= width + 10; x += 32) {
        sweep.push({
          x,
          y: y0 + Math.sin(x * 0.006 + s * 2.2) * 9 + Math.sin(x * 0.017 + s) * 4,
          width: 26 - s * 5,
          alpha: 0.2 * p,
        })
      }
      drawStroke(ctx, sweep, model.palette.hillNear, { passes: 2, fade: p, seed: 41 + s, bristle: false })
    }

    // Foreground meadow bank — soft saturated ground plane at the base, warm-lit
    const gt = job.foreground?.tint ?? groundTintFor(job.region)
    const grassTint = model.daylight > 0
      ? lerpHex(gt.lite, model.palette.sun, 0.16 * model.daylight)
      : gt.base
    const meadowGrad = ctx.createLinearGradient(0, H * 0.86, 0, H)
    meadowGrad.addColorStop(0, grassTint)
    meadowGrad.addColorStop(0.5, lerpHex(gt.dark, gt.base, 0.35))
    meadowGrad.addColorStop(1, lerpHex('#0a0d15', gt.base, 0.5 * model.daylight + 0.14))
    ctx.save()
    ctx.globalAlpha = 0.85 * p
    ctx.fillStyle = meadowGrad
    ctx.fillRect(-30, H * 0.9, width + 60, H * 0.1 + 30)
    ctx.restore()

    // Warm sun wash over the foreground — late-light haze lying on the ground.
    if (model.daylight > 0) {
      const lift = ctx.createLinearGradient(0, H * 0.6, 0, H)
      lift.addColorStop(0, 'rgba(0,0,0,0)')
      lift.addColorStop(1, rgbaOf(lerpHex(model.palette.sun, '#d9a45e', 0.4), 0.9))
      ctx.save()
      ctx.globalAlpha = 0.5 * model.daylight * p
      ctx.globalCompositeOperation = 'screen'
      ctx.fillStyle = lift
      ctx.fillRect(-30, H * 0.6, width + 60, H * 0.4 + 30)
      ctx.restore()
    }

    // Trees, appearing as the sweep passes them.
    for (const tree of job.trees) {
      if (tree.kind === 'cabin') {
        drawCabin(ctx, tree, model.palette.tree, 0.95 * p, model.daylight)
      } else {
        drawTree(ctx, tree, job.treeStyle, model.palette.tree, 0.95 * p)
      }
    }
    ctx.restore()

    if (p < 1) {
      const fx = Math.min(width, width * p)
      ellipseWash(ctx, fx, hillY(job.nearHil, fx) - 2, 42, 22, model.palette.hillNear, 0.62 * p)
      ellipseWash(ctx, fx, hillY(job.nearHil, fx) - 2, 17, 12, '#0a0d18', 0.4 * p)
    }
  }

}

export function renderJob(
  ctx: CanvasRenderingContext2D,
  job: Job,
  elapsed: number,
  width: number,
  height: number,
  signatureCanvas?: HTMLCanvasElement | null,
): void {
  const { model } = job
  const horizonY = height * 0.72

  ctx.clearRect(0, 0, width, height)

  // Sky gradient — deep rich top, saturated warm band tucked up from the horizon.
  const g = ctx.createLinearGradient(0, 0, 0, horizonY)
  if (!model.night) {
    const hot = lerpHex(model.palette.horizon, model.palette.sun, 0.88)
    const peak = lerpHex(model.palette.mid, model.palette.horizon, 0.66)
    g.addColorStop(0, model.palette.top)
    g.addColorStop(0.34, model.palette.mid)
    g.addColorStop(0.66, peak)
    g.addColorStop(0.86, hot)
    g.addColorStop(1, model.palette.horizon)
  } else {
    g.addColorStop(0, model.palette.top)
    g.addColorStop(0.55, model.palette.mid)
    g.addColorStop(1, model.palette.horizon)
  }
  ctx.fillStyle = g
  ctx.fillRect(0, 0, width, horizonY + 1)

  // A broad warm wash hugging the horizon — the low-sun haze of the inspiration art.
  const sunWin2 = easeOutCubic(windowProgress(elapsed, TIMELINE.sunStart, TIMELINE.sunEnd))
  if (!model.night && sunWin2 > 0) {
    const hazeX = model.sunX
    const horizonWash = ctx.createLinearGradient(0, horizonY - height * 0.26, 0, horizonY)
    const warm = lerpHex(model.palette.horizon, model.palette.sun, 0.58)
    horizonWash.addColorStop(0, 'rgba(0,0,0,0)')
    horizonWash.addColorStop(1, rgbaOf(warm, 0.32 * model.sunBrightness * sunWin2))
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.fillStyle = horizonWash
    ctx.fillRect(0, horizonY - height * 0.24, width, height * 0.24 + 1)
    ctx.restore()
    ellipseWash(ctx, hazeX, horizonY - 2, width * 0.56, height * 0.115, warm, 0.18 * model.sunBrightness * sunWin2)
  } else if (model.night && sunWin2 > 0) {
    ellipseWash(ctx, model.moonX, horizonY, width * 0.6, height * 0.17, '#7f8ab8', 0.13)
  }

  // Extend the base sky below the horizon so the canvas can never go transparent.
  const skyDown = ctx.createLinearGradient(0, horizonY, 0, height)
  skyDown.addColorStop(0, model.palette.horizon)
  skyDown.addColorStop(0.38, model.palette.hillFar)
  skyDown.addColorStop(1, model.palette.hillNear)
  ctx.fillStyle = skyDown
  ctx.fillRect(0, horizonY, width, height - horizonY)

  // Sun glow + disc
  const sunWin = easeOutCubic(windowProgress(elapsed, TIMELINE.sunStart, TIMELINE.sunEnd))
  if (!model.night && sunWin > 0) {
    const r = model.sunRadius
    const glow = ctx.createRadialGradient(model.sunX, model.sunY, 2, model.sunX, model.sunY, r * 4.6)
    glow.addColorStop(0, model.palette.sun)
    glow.addColorStop(0.3, model.palette.sun)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.save()
    ctx.globalAlpha = 0.34 * model.sunBrightness * sunWin
    ctx.fillStyle = glow
    ctx.fillRect(model.sunX - r * 4.6, model.sunY - r * 4.6, r * 9.2, r * 9.2)
    ctx.restore()
    ctx.save()
    ctx.globalAlpha = 0.92 * model.sunBrightness * sunWin
    ctx.fillStyle = model.palette.sun
    ctx.beginPath()
    ctx.arc(model.sunX, model.sunY, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Stars
  const starWin = windowProgress(elapsed, TIMELINE.starStart, TIMELINE.starEnd)
  if (starWin > 0) {
    ctx.save()
    for (const star of job.stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(elapsed * star.speed + star.phase)
      ctx.globalAlpha = star.alpha * starWin * (0.35 + 0.65 * twinkle)
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
  if (model.night && starWin > 0) {
    const mr = model.moonRadius
    const phase = model.moonPhase
    const cosT = Math.cos(2 * Math.PI * phase)
    const waxing = phase < 0.5
    const illumination = (1 - cosT) / 2

    const glow = ctx.createRadialGradient(model.moonX, model.moonY, 2, model.moonX, model.moonY, mr * 4.4)
    glow.addColorStop(0, `rgba(244,238,216,${0.16 + 0.44 * illumination})`)
    glow.addColorStop(1, 'rgba(0,0,0,0)')

    // The unlit silhouette — visible faintly against the night sky.
    ctx.save()
    ctx.globalAlpha = starWin * (0.5 + 0.5 * illumination)
    ctx.fillStyle = glow
    ctx.fillRect(model.moonX - mr * 4.4, model.moonY - mr * 4.4, mr * 8.8, mr * 8.8)
    ctx.restore()

    if (illumination > 0.02) {
      const SID = '#1d2238'
      const LIT = '#f2ead6'
      ctx.save()
      ctx.globalAlpha = starWin
      ctx.fillStyle = SID
      ctx.beginPath()
      ctx.arc(model.moonX, model.moonY, mr, 0, Math.PI * 2)
      ctx.fill()

      // Lit half-disc — waxing moons light the eastern (right) side.
      ctx.fillStyle = LIT
      ctx.beginPath()
      if (waxing) ctx.arc(model.moonX, model.moonY, mr, -Math.PI / 2, Math.PI / 2)
      else ctx.arc(model.moonX, model.moonY, mr, Math.PI / 2, (3 * Math.PI) / 2)
      ctx.closePath()
      ctx.fill()

      // The elliptical terminator — thin crescent or wide gibbous.
      const rx = Math.abs(cosT) * mr
      if (rx > 1.5) {
        ctx.beginPath()
        ctx.ellipse(model.moonX, model.moonY, rx, mr, 0, 0, Math.PI * 2)
        ctx.fillStyle = cosT > 0 ? SID : LIT
        ctx.fill()
      }

      // Faint crater hints on the lit side.
      if (illumination > 0.55) {
        const s = waxing ? 1 : -1
        ctx.fillStyle = 'rgba(120,116,96,0.32)'
        const craters: [number, number, number][] = [
          [0.26, -0.2, 0.15],
          [0.16, 0.31, 0.1],
          [0.42, 0.3, 0.08],
        ]
        for (const [fx, fy, fr] of craters) {
          ctx.beginPath()
          ctx.arc(model.moonX + s * fx * mr, model.moonY + fy * mr, fr * mr, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()
    }
  }

  // Warm bloom — broad, soft ambient light radiating from the sun/moon.
  {
    const br = model.night ? model.moonRadius : model.sunRadius
    const bloomX = model.night ? model.moonX : model.sunX
    const bloomY = model.night ? model.moonY : model.sunY
    const bright = model.night ? 0.07 : 0.11 * model.sunBrightness
    const bloom = ctx.createRadialGradient(bloomX, bloomY, 2, bloomX, bloomY, br * 8.5)
    bloom.addColorStop(0, model.night ? `rgba(214,220,242,${bright})` : rgbaOf(lerpHex(model.palette.sun, '#f59a54', 0.45), bright))
    bloom.addColorStop(0.46, model.night ? `rgba(178,188,228,${bright * 0.42})` : rgbaOf(model.palette.streak, bright * 0.46))
    bloom.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.save()
    ctx.globalCompositeOperation = model.night ? 'source-over' : 'screen'
    ctx.fillStyle = bloom
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  // Clouds — painted wash with a soft shadow base.
  const drift = Math.sin(elapsed / 9000) * 3
  ctx.save()
  ctx.translate(drift, 0)

  for (const cloud of job.clouds) {
    const fade = windowProgress(elapsed, cloud.born, cloud.born + 850)
    if (fade > 0) drawCloudBody(ctx, cloud, fade)
  }

  ctx.restore()
  ctx.globalAlpha = 1

  // Birds — small silhouettes drifting through the sky.
  const birdFade = windowProgress(elapsed, TIMELINE.whiteStart + 300, TIMELINE.whiteStart + 1500)
  if (birdFade > 0 && job.birds.length > 0) {
    drawBirds(ctx, job.birds, lerpHex(model.palette.tree, '#0b0c14', 0.55), birdFade)
  }

  // Hills — painted progressively, distant ridge then far then near.
  const hillSpan = TIMELINE.hillsEnd - TIMELINE.hillsStart
  const distantProgress = easeOutCubic(
    windowProgress(elapsed, TIMELINE.hillsStart, TIMELINE.hillsStart + hillSpan * 0.42),
  )
  const farProgress = easeOutCubic(
    windowProgress(elapsed, TIMELINE.hillsStart + hillSpan * 0.16, TIMELINE.hillsStart + hillSpan * 0.68),
  )
  const nearProgress = easeOutCubic(
    windowProgress(elapsed, TIMELINE.hillsStart + hillSpan * 0.28, TIMELINE.hillsEnd),
  )
  if (distantProgress > 0 || farProgress > 0 || nearProgress > 0) {
    fillHills(ctx, job, width, height, distantProgress, farProgress, nearProgress)
  }

  // Foreground litter — rocks, scrub and pebbles on the near bank.
  if (job.foreground && nearProgress > 0) {
    drawForeground(ctx, job.foreground, nearProgress, model.daylight)
  }

  // Warm lit haze over the lower half — the sun-lit fall of light on the ground.
  if (!model.night && model.daylight > 0.02) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    ctx.globalAlpha = 0.5 * model.daylight
    const low = ctx.createLinearGradient(0, height * 0.6, 0, height)
    low.addColorStop(0, 'rgba(0,0,0,0)')
    low.addColorStop(1, rgbaOf(lerpHex(model.palette.sun, '#f4a55c', 0.42), 0.12))
    ctx.fillStyle = low
    ctx.fillRect(0, height * 0.58, width, height * 0.42)
    ctx.restore()
  }

  // Mist band — always carries a little haze at the horizon.
  {
    const mistWin = windowProgress(elapsed, TIMELINE.mistStart, TIMELINE.mistEnd)
    const mistBase = model.mist > 0 ? model.mist : 0.09
    if (mistWin > 0 && mistBase > 0) {
      const mistGrad = ctx.createLinearGradient(0, horizonY - 36, 0, horizonY + 92)
      mistGrad.addColorStop(0, 'rgba(0,0,0,0)')
      mistGrad.addColorStop(0.42, rgbaOf(model.palette.mist, 0.58))
      mistGrad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.save()
      ctx.globalAlpha = mistBase * mistWin
      ctx.fillStyle = mistGrad
      ctx.fillRect(0, horizonY - 36, width, 176)
      ctx.restore()
    }
  }

  // Soft paper grain + vignette
  const grainWin = windowProgress(elapsed, TIMELINE.grainStart, TIMELINE.grainEnd)
  if (grainWin > 0) {
    ctx.save()
    ctx.globalAlpha = 0.36 * grainWin
    ctx.globalCompositeOperation = 'overlay'
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(grainSource(), 0, 0, width, height)
    ctx.restore()
    const vignette = ctx.createRadialGradient(
      width / 2,
      height / 2,
      height * 0.34,
      width / 2,
      height / 2,
      height * 0.88,
    )
    vignette.addColorStop(0, 'rgba(0,0,0,0)')
    vignette.addColorStop(1, 'rgba(8,8,16,0.46)')
    ctx.save()
    ctx.globalAlpha = grainWin
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }

  // Precipitation — animated falling rain/snow, above the grain but under the signature.
  drawPrecipitation(ctx, job, width, height, elapsed)

  // Ground speckle as snow piles up on the meadow.
  if (job.groundSpecks && elapsed > TIMELINE.end - 250) {
    const snowFade = windowProgress(elapsed, TIMELINE.end - 250, TIMELINE.end + 450)
    if (snowFade > 0) drawGroundSnow(ctx, job.groundSpecks, snowFade)
  }

  // Signature — baked offscreen once, drawn in on top of everything.
  if (signatureCanvas && elapsed > TIMELINE.sigStart) {
    const fade = windowProgress(elapsed, TIMELINE.sigStart, TIMELINE.sigEnd)
    if (fade > 0) {
      ctx.save()
      ctx.globalAlpha = fade
      ctx.drawImage(signatureCanvas, 0, 0, width, height)
      ctx.restore()
    }
  }
}

let grainTile: HTMLCanvasElement | null = null
function grainSource(): HTMLCanvasElement {
  if (grainTile) return grainTile
  const size = 96
  const tile = document.createElement('canvas')
  tile.width = size
  tile.height = size
  const ctx = tile.getContext('2d')!
  const img = ctx.createImageData(size, size)
  const n = 9
  const grid: number[] = []
  for (let i = 0; i < (n + 1) * (n + 1); i++) grid.push(0.32 + Math.random() * 0.5)
  const sample = (x: number, y: number): number => {
    const gx = (x / size) * n
    const gy = (y / size) * n
    const x0 = Math.floor(gx)
    const y0 = Math.floor(gy)
    const x1 = Math.min(x0 + 1, n)
    const y1 = Math.min(y0 + 1, n)
    const tx = gx - x0
    const ty = gy - y0
    const sm = (t: number) => t * t * (3 - 2 * t)
    const ex = sm(tx)
    const ey = sm(ty)
    const a = grid[y0 * (n + 1) + x0]
    const b = grid[y0 * (n + 1) + x1]
    const c = grid[y1 * (n + 1) + x0]
    const d = grid[y1 * (n + 1) + x1]
    const lerp = (p: number, q: number, t: number) => p + (q - p) * t
    return lerp(lerp(a, b, ex), lerp(c, d, ex), ey)
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = sample(x, y)
      const i = (y * size + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(v * 255)
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  grainTile = tile
  return tile
}
