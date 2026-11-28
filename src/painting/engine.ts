import { Rng } from '../rng'
import type { SkyModel } from '../sky'
import { buildClouds, TIMELINE, LOGICAL_W, LOGICAL_H, type Cloud, type Wisp } from './clouds'
import { drawStroke, strokePoints } from './brush'

export interface Job {
  model: SkyModel
  clouds: Cloud[]
  wisps: Wisp[]
  stars: { x: number; y: number; r: number; phase: number; speed: number; alpha: number }[]
  farHil: { amp1: number; amp2: number; w1: number; w2: number; p1: number; p2: number; baseY: number }
  nearHil: { amp1: number; amp2: number; w1: number; w2: number; p1: number; p2: number; baseY: number }
  pines: { x: number; y: number; h: number }[]
  seed: number
}

function hillPoints(rng: Rng, baseY: number, ampBase: number): Job['farHil'] {
  return {
    baseY,
    amp1: ampBase * rng.range(0.6, 1.1),
    amp2: ampBase * rng.range(0.3, 0.7),
    w1: rng.range(0.004, 0.009),
    w2: rng.range(0.01, 0.02),
    p1: rng.range(0, Math.PI * 2),
    p2: rng.range(0, Math.PI * 2),
  }
}

function hillY(
  h: Job['farHil'],
  x: number,
): number {
  return h.baseY - (Math.sin(x * h.w1 + h.p1) * h.amp1 + Math.sin(x * h.w2 + h.p2) * h.amp2)
}

export function createJob(model: SkyModel, seed: number): Job {
  const rng = new Rng(seed)
  const W = LOGICAL_W
  const H = LOGICAL_H
  const horizonY = H * 0.72

  const { clouds, wisps } = buildClouds(model, rng)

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

  const farHil = hillPoints(rng, horizonY + 4, 36)
  const nearHil = hillPoints(rng, H * 0.8, 52)

  const pines: Job['pines'] = []
  const pineCount = rng.int(8, 13)
  for (let i = 0; i < pineCount; i++) {
    const x = W * rng.range(0.04, 0.95)
    const y = hillY(nearHil, x) + rng.range(-4, 6)
    pines.push({ x, y, h: rng.range(26, 60) })
  }

  return { model, clouds, wisps, stars, farHil, nearHil, pines, seed }
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)
}

function windowProgress(elapsed: number, start: number, end: number): number {
  if (elapsed <= start) return 0
  if (elapsed >= end) return 1
  return (elapsed - start) / (end - start)
}

function rgbaOf(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

function fillHills(
  ctx: CanvasRenderingContext2D,
  job: Job,
  width: number,
  height: number,
  hillWin: number,
): void {
  const H = height
  const farGrad = ctx.createLinearGradient(0, H * 0.64, 0, H)
  farGrad.addColorStop(0, job.model.palette.hillFar)
  farGrad.addColorStop(1, '#0b0e1a')

  const nearGrad = ctx.createLinearGradient(0, H * 0.72, 0, H)
  nearGrad.addColorStop(0, job.model.palette.hillNear)
  nearGrad.addColorStop(1, '#080a13')

  const offset = (1 - hillWin) * 220
  ctx.save()
  ctx.translate(0, offset)

  ctx.fillStyle = farGrad
  ctx.beginPath()
  ctx.moveTo(-10, H + 10)
  for (let x = -10; x <= width + 10; x += 28) ctx.lineTo(x, hillY(job.farHil, x))
  ctx.lineTo(width + 10, H + 10)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = nearGrad
  ctx.beginPath()
  ctx.moveTo(-10, H + 10)
  for (let x = -10; x <= width + 10; x += 28) ctx.lineTo(x, hillY(job.nearHil, x))
  ctx.lineTo(width + 10, H + 10)
  ctx.closePath()
  ctx.fill()

  // Feathered ridge strokes along the silhouette — one far, one near.
  ctx.save()
  const ridgePts: { x: number; y: number; width: number; alpha: number }[] = []
  for (let x = 0; x <= width; x += 6) {
    ridgePts.push({ x, y: hillY(job.farHil, x), width: 2.6, alpha: 0.5 * hillWin })
  }
  drawStroke(ctx, ridgePts, job.model.palette.mist, { passes: 2, fade: 1, seed: 17, bristle: true })
  ctx.restore()

  // Horizontal feathered strokes across the ridge — loose brushwork.
  for (let s = 0; s < 3; s++) {
    const y0 = hillY(job.nearHil, 0) - 8 + s * 14
    const sweep: { x: number; y: number; width: number; alpha: number }[] = []
    for (let x = -10; x <= width + 10; x += 24) {
      sweep.push({ x, y: y0 + Math.sin(x * 0.006 + s * 2.2) * 9 + Math.sin(x * 0.017 + s) * 5, width: 26 - s * 6, alpha: 0.24 * hillWin })
    }
    drawStroke(ctx, sweep, job.model.palette.hillNear, { passes: 3, fade: 1, seed: 33 + s, bristle: true })
  }

  // Near ridge — a solid wet pass.
  ctx.save()
  ctx.globalAlpha = 0.8 * hillWin
  ctx.strokeStyle = job.model.palette.tree
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 5
  ctx.beginPath()
  for (let x = -10; x <= width + 10; x += 8) {
    const y = hillY(job.nearHil, x)
    if (x === -10) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
  ctx.restore()

  ctx.fillStyle = job.model.palette.tree
  for (const pine of job.pines) {
    const x = pine.x
    const topY = pine.y - pine.h
    ctx.beginPath()
    ctx.moveTo(x, topY)
    ctx.lineTo(x - pine.h * 0.34, topY + pine.h * 0.58)
    ctx.lineTo(x + pine.h * 0.34, topY + pine.h * 0.58)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(x, topY + pine.h * 0.3)
    ctx.lineTo(x - pine.h * 0.44, topY + pine.h * 0.82)
    ctx.lineTo(x + pine.h * 0.44, topY + pine.h * 0.82)
    ctx.closePath()
    ctx.fill()
    ctx.fillRect(x - 1.4, topY + pine.h * 0.8, 2.8, pine.h * 0.24)
  }

  ctx.restore()
}

export function renderJob(
  ctx: CanvasRenderingContext2D,
  job: Job,
  elapsed: number,
  width: number,
  height: number,
): void {
  const { model } = job
  const horizonY = height * 0.72

  ctx.clearRect(0, 0, width, height)

  // Sky gradient
  const g = ctx.createLinearGradient(0, 0, 0, horizonY)
  g.addColorStop(0, model.palette.top)
  g.addColorStop(0.55, model.palette.mid)
  g.addColorStop(1, model.palette.horizon)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, width, horizonY + 1)

  // Extend the base sky below the horizon so the canvas can never go transparent.
  const skyDown = ctx.createLinearGradient(0, horizonY, 0, height)
  skyDown.addColorStop(0, model.palette.horizon)
  skyDown.addColorStop(0.38, model.palette.hillFar)
  skyDown.addColorStop(1, model.palette.hillNear)
  ctx.fillStyle = skyDown
  ctx.fillRect(0, horizonY, width, height - horizonY)

  // Criss-cross brush streaks — painted in place, fading in as the sky wets.
  const streakWin = windowProgress(elapsed, TIMELINE.streakStart, TIMELINE.streakEnd)
  if (streakWin > 0) {
    const alpha = 0.13 * easeOutCubic(streakWin)
    ctx.globalAlpha = 1
    const streakCount = 6
    for (let i = 0; i < streakCount; i++) {
      const yFrac = [0.1, 0.2, 0.31, 0.45, 0.56, 0.66][i]
      const y = height * yFrac
      const pts = strokePoints(
        -width * 0.05,
        y,
        width * 1.05,
        y + Math.sin(i * 2.1) * 26,
        24 + i * 13,
        alpha,
        9,
        9,
        i * 7.3,
      )
      drawStroke(ctx, pts, model.palette.streak, { seed: i * 7.3, passes: 3, bristle: true })
    }
  }

  // Sun glow + disc (glow is soft airy light; a radial gradient reads correctly)
  const sunWin = easeOutCubic(windowProgress(elapsed, TIMELINE.sunStart, TIMELINE.sunEnd))
  if (!model.night && sunWin > 0) {
    const r = model.sunRadius
    const glow = ctx.createRadialGradient(model.sunX, model.sunY, 2, model.sunX, model.sunY, r * 4.6)
    glow.addColorStop(0, model.palette.sun)
    glow.addColorStop(0.3, model.palette.sun)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.save()
    ctx.globalAlpha = 0.5 * model.sunBrightness * sunWin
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

  // Stars + moon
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
    ctx.save()
    ctx.globalAlpha = 0.9 * starWin
    const glow = ctx.createRadialGradient(model.moonX, model.moonY, 2, model.moonX, model.moonY, mr * 4.2)
    glow.addColorStop(0, 'rgba(244,238,216,0.5)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(model.moonX - mr * 4.2, model.moonY - mr * 4.2, mr * 8.4, mr * 8.4)
    ctx.fillStyle = '#f0e8d4'
    ctx.beginPath()
    ctx.arc(model.moonX, model.moonY, mr, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = model.palette.top
    ctx.beginPath()
    ctx.arc(model.moonX + mr * 0.42, model.moonY - mr * 0.22, mr * 0.86, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Clouds — shadow, highlight, wispy, blend, fluff. Each pass is a set of
  // feathered strokes appearing in the order the artist would lay pigment down.
  const drift = Math.sin(elapsed / 9000) * 5
  ctx.save()
  ctx.translate(drift, 0)

  for (const cloud of job.clouds) {
    for (const stroke of cloud.shadowStrokes) {
      if (elapsed < stroke.born) continue
      const fade = windowProgress(elapsed, stroke.born, stroke.born + 420)
      drawStroke(ctx, stroke.points, model.shadowTint, { passes: 1, fade, seed: stroke.seed, bristle: true })
    }
  }

  for (const cloud of job.clouds) {
    for (const stroke of cloud.whiteStrokes) {
      if (elapsed < stroke.born) continue
      const fade = windowProgress(elapsed, stroke.born, stroke.born + 380)
      drawStroke(ctx, stroke.points, cloud.tint, { passes: 3, fade, seed: stroke.seed, bristle: true })
    }
  }

  for (const wisp of job.wisps) {
    if (elapsed < wisp.born) continue
    const fade = windowProgress(elapsed, wisp.born, wisp.born + 460)
    drawStroke(ctx, wisp.points, model.palette.cloud, { passes: 2, fade, seed: wisp.seed, bristle: true })
  }

  for (const cloud of job.clouds) {
    for (const stroke of cloud.blendStrokes) {
      if (elapsed < stroke.born) continue
      const p = windowProgress(elapsed, stroke.born, stroke.born + 700)
      drawStroke(ctx, stroke.points, model.palette.horizon, { passes: 2, fade: p, seed: stroke.seed, bristle: true })
    }
  }

  for (const cloud of job.clouds) {
    for (const stroke of cloud.fluffStrokes) {
      if (elapsed < stroke.born) continue
      const fade = windowProgress(elapsed, stroke.born, stroke.born + 560)
      drawStroke(ctx, stroke.points, cloud.tint, { passes: 2, fade, seed: stroke.seed, bristle: true })
    }
  }

  ctx.restore()
  ctx.globalAlpha = 1

  // Hills
  const hillWin = easeOutCubic(windowProgress(elapsed, TIMELINE.hillsStart, TIMELINE.hillsEnd))
  if (hillWin > 0) fillHills(ctx, job, width, height, hillWin)

  // Mist band
  if (model.mist > 0) {
    const mistWin = windowProgress(elapsed, TIMELINE.mistStart, TIMELINE.mistEnd)
    if (mistWin > 0) {
      const mistGrad = ctx.createLinearGradient(0, horizonY - 36, 0, horizonY + 92)
      mistGrad.addColorStop(0, 'rgba(0,0,0,0)')
      mistGrad.addColorStop(0.42, rgbaOf(model.palette.mist, 0.5))
      mistGrad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.save()
      ctx.globalAlpha = model.mist * mistWin
      ctx.fillStyle = mistGrad
      ctx.fillRect(0, horizonY - 36, width, 176)
      ctx.restore()
    }
  }

  // Soft paper grain + vignette
  const grainWin = windowProgress(elapsed, TIMELINE.grainStart, TIMELINE.grainEnd)
  if (grainWin > 0) {
    ctx.save()
    ctx.globalAlpha = 0.3 * grainWin
    ctx.globalCompositeOperation = 'overlay'
    ctx.imageSmoothingEnabled = true
    // soft blotchy grain — upscale a low-res tile so there is no checkerboard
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
    vignette.addColorStop(1, 'rgba(8,8,16,0.4)')
    ctx.save()
    ctx.globalAlpha = grainWin
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }
}

let grainTile: HTMLCanvasElement | null = null
function grainSource(): HTMLCanvasElement {
  if (grainTile) return grainTile
  // Value-noise tile: soft blotches, drawn upscaled (smoothing on) so the
  // paper stays soft — never a checkerboard or TV-static.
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
