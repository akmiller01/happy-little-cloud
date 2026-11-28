import { Rng } from '../rng'
import type { SkyModel } from '../sky'
import { buildClouds, TIMELINE, LOGICAL_W, LOGICAL_H, type Cloud, type Wisp } from './clouds'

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

function hillPoints(
  rng: Rng,
  baseY: number,
  ampBase: number,
): { amp1: number; amp2: number; w1: number; w2: number; p1: number; p2: number; baseY: number } {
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
  h: { baseY: number; amp1: number; amp2: number; w1: number; w2: number; p1: number; p2: number },
  x: number,
): number {
  return (
    h.baseY -
    (Math.sin(x * h.w1 + h.p1) * h.amp1 + Math.sin(x * h.w2 + h.p2) * h.amp2)
  )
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
      y: rng.range(0, horizonY - 40),
      r: rng.range(0.5, 1.7),
      phase: rng.range(0, Math.PI * 2),
      speed: rng.range(0.0006, 0.0018),
      alpha: rng.range(0.35, 1),
    })
  }

  const farHil = hillPoints(rng, horizonY + 6, 34)
  const nearHil = hillPoints(rng, H * 0.8, 46)

  const pines: Job['pines'] = []
  const pineCount = rng.int(8, 13)
  for (let i = 0; i < pineCount; i++) {
    const x = W * rng.range(0.04, 0.95)
    const y = hillY(nearHil, x) + rng.range(-4, 6)
    pines.push({ x, y, h: rng.range(26, 58) })
  }

  return { model, clouds, wisps, stars, farHil, nearHil, pines, seed }
}

function easeOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return 1 - Math.pow(1 - x, 3)
}

function windowProgress(elapsed: number, start: number, end: number): number {
  if (elapsed <= start) return 0
  if (elapsed >= end) return 1
  return (elapsed - start) / (end - start)
}

export function renderJob(ctx: CanvasRenderingContext2D, job: Job, elapsed: number, width: number, height: number): void {
  const { model } = job
  const horizonY = height * 0.72

  // Sky gradient
  const streakWin = windowProgress(elapsed, TIMELINE.streakStart, TIMELINE.streakEnd)
  const g = ctx.createLinearGradient(0, 0, 0, horizonY)
  g.addColorStop(0, model.palette.top)
  g.addColorStop(0.55, model.palette.mid)
  g.addColorStop(1, model.palette.horizon)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, width, horizonY + 1)

  // Loose criss-cross streaks (wet paint feel)
  const streakAlpha = 0.16 * easeOutCubic(streakWin)
  if (streakAlpha > 0.01) {
    ctx.save()
    ctx.globalAlpha = streakAlpha
    ctx.fillStyle = model.palette.streak
    const streaks = [0.12, 0.22, 0.33, 0.47, 0.58, 0.68]
    for (let i = 0; i < streaks.length; i++) {
      const sy = height * streaks[i]
      const sweep = easeOutCubic(streakWin) * (width * 1.15) - width * 0.12
      const sw = width * (0.55 + i * 0.05)
      ctx.beginPath()
      ctx.ellipse(sweep, sy, sw, 11 + i * 2.5, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // Sun or moon
  const sunWin = easeOutCubic(windowProgress(elapsed, TIMELINE.sunStart, TIMELINE.sunEnd))
  if (!model.night && sunWin > 0) {
    const r = model.sunRadius
    const glow = ctx.createRadialGradient(model.sunX, model.sunY, 2, model.sunX, model.sunY, r * 4.4)
    const warm = model.palette.sun
    glow.addColorStop(0, warm)
    glow.addColorStop(0.32, warm)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.save()
    ctx.globalAlpha = 0.5 * model.sunBrightness * sunWin
    ctx.fillStyle = glow
    ctx.fillRect(model.sunX - r * 4.4, model.sunY - r * 4.4, r * 8.8, r * 8.8)
    ctx.restore()
    ctx.save()
    ctx.globalAlpha = 0.92 * model.sunBrightness * sunWin
    ctx.fillStyle = model.palette.sun
    ctx.beginPath()
    ctx.arc(model.sunX, model.sunY, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // Stars (night & twilight)
  const starWin = windowProgress(elapsed, TIMELINE.starStart, TIMELINE.starEnd)
  if (starWin > 0) {
    ctx.save()
    for (const star of job.stars) {
      const twinkle = 0.5 + 0.5 * Math.sin(elapsed * star.speed + star.phase)
      const a = star.alpha * starWin * (0.35 + 0.65 * twinkle)
      ctx.globalAlpha = a
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // Moon at night
  if (model.night) {
    const moonAlpha = windowProgress(elapsed, TIMELINE.starStart, TIMELINE.starEnd)
    if (moonAlpha > 0) {
      const mr = model.moonRadius
      ctx.save()
      ctx.globalAlpha = 0.9 * moonAlpha
      const glow = ctx.createRadialGradient(model.moonX, model.moonY, 2, model.moonX, model.moonY, mr * 4)
      glow.addColorStop(0, 'rgba(244,238,216,0.55)')
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(model.moonX - mr * 4, model.moonY - mr * 4, mr * 8, mr * 8)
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
  }

  // Clouds — shadow pass, white pass, blend pass, fluff pass
  const drift = Math.sin(elapsed / 9000) * 5
  for (const cloud of job.clouds) {
    ctx.save()
    ctx.translate(drift, 0)
    ctx.fillStyle = model.shadowTint
    for (const d of cloud.shadowDabs) {
      if (elapsed < d.born) continue
      ctx.globalAlpha = d.alpha * windowProgress(elapsed, d.born, d.born + 420)
      ctx.beginPath()
      ctx.ellipse(d.x, d.y, d.r * 1.35, d.r, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
  for (const cloud of job.clouds) {
    for (const d of cloud.whiteDabs) {
      if (elapsed < d.born) continue
      ctx.globalAlpha = d.alpha * windowProgress(elapsed, d.born, d.born + 380)
      ctx.fillStyle = cloud.tint
      ctx.beginPath()
      ctx.ellipse(d.x, d.y, d.r * 1.18, d.r * 0.82, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  for (const wisp of job.wisps) {
    if (elapsed < wisp.born) continue
    ctx.globalAlpha = wisp.alpha * windowProgress(elapsed, wisp.born, wisp.born + 500)
    ctx.fillStyle = model.palette.cloud
    ctx.beginPath()
    ctx.ellipse(wisp.x, wisp.y, wisp.w, wisp.h, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  // Bottom-edge blend pass: sky bleeds under crisp top
  for (const cloud of job.clouds) {
    for (const s of cloud.blendStrokes) {
      if (elapsed < s.born) continue
      const p = windowProgress(elapsed, s.born, s.born + 700)
      const horizonColor = model.palette.horizon
      ctx.globalAlpha = s.alpha * p
      ctx.fillStyle = horizonColor
      ctx.beginPath()
      ctx.ellipse(s.x, s.y, s.w, s.h, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = s.alpha * 0.7 * p
      ctx.beginPath()
      ctx.ellipse(s.x, s.y, s.w * 0.66, s.h * 0.6, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Fluff pass: upward lifting + one gentle horizontal sweep
  for (const cloud of job.clouds) {
    const fluffT = easeOutCubic(windowProgress(elapsed, TIMELINE.fluffStart, TIMELINE.fluffEnd))
    if (fluffT <= 0) continue
    for (const s of cloud.fluffStrokes) {
      if (elapsed < s.born) continue
      const p = windowProgress(elapsed, s.born, s.born + 620)
      const isSweep = !!s.sweep
      ctx.globalAlpha = s.alpha * p
      ctx.fillStyle = cloud.tint
      ctx.beginPath()
      if (isSweep) {
        ctx.ellipse(s.x, s.y, s.w, s.h, 0, 0, Math.PI * 2)
      } else {
        ctx.ellipse(s.x, s.y, s.w * 0.55, s.h, 0.22, 0, Math.PI * 2)
      }
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1

  // Hills
  const hillWin = easeOutCubic(windowProgress(elapsed, TIMELINE.hillsStart, TIMELINE.hillsEnd))
  if (hillWin > 0) {
    const offset = (1 - hillWin) * 220
    const farGrad = ctx.createLinearGradient(0, horizonY - 30, 0, height)
    farGrad.addColorStop(0, model.palette.hillFar)
    farGrad.addColorStop(1, '#0c0f1c')
    ctx.save()
    ctx.translate(0, offset)
    ctx.fillStyle = farGrad
    ctx.beginPath()
    ctx.moveTo(-10, height + 10)
    for (let x = -10; x <= width + 10; x += 24) {
      ctx.lineTo(x, hillY(job.farHil, x))
    }
    ctx.lineTo(width + 10, height + 10)
    ctx.closePath()
    ctx.fill()

    const nearGrad = ctx.createLinearGradient(0, height * 0.62, 0, height)
    nearGrad.addColorStop(0, model.palette.hillNear)
    nearGrad.addColorStop(1, '#090b14')
    ctx.fillStyle = nearGrad
    ctx.beginPath()
    ctx.moveTo(-10, height + 10)
    for (let x = -10; x <= width + 10; x += 24) {
      ctx.lineTo(x, hillY(job.nearHil, x))
    }
    ctx.lineTo(width + 10, height + 10)
    ctx.closePath()
    ctx.fill()

    // pines along near ridge
    ctx.fillStyle = model.palette.tree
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

  // Mist band near horizon
  if (model.mist > 0) {
    const mistWin = windowProgress(elapsed, TIMELINE.mistStart, TIMELINE.mistEnd)
    if (mistWin > 0) {
      const mistGrad = ctx.createLinearGradient(0, horizonY - 34, 0, horizonY + 92)
      mistGrad.addColorStop(0, 'rgba(0,0,0,0)')
      mistGrad.addColorStop(0.42, rgbaOf(model.palette.mist, 0.5))
      mistGrad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.save()
      ctx.globalAlpha = model.mist * mistWin
      ctx.fillStyle = mistGrad
      ctx.fillRect(0, horizonY - 34, width, 160)
      ctx.restore()
    }
  }

  // Paper grain + vignette
  const grainWin = windowProgress(elapsed, TIMELINE.grainStart, TIMELINE.grainEnd)
  if (grainWin > 0) {
    ctx.save()
    ctx.globalAlpha = 0.45 * grainWin
    ctx.globalCompositeOperation = 'overlay'
    ctx.fillStyle = noisePattern(ctx)
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
    const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.35, width / 2, height / 2, height * 0.85)
    vignette.addColorStop(0, 'rgba(0,0,0,0)')
    vignette.addColorStop(1, 'rgba(8,8,16,0.38)')
    ctx.save()
    ctx.globalAlpha = grainWin
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }
}

function rgbaOf(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

let noiseCanvas: HTMLCanvasElement | null = null
function noiseSource(): HTMLCanvasElement {
  if (noiseCanvas) return noiseCanvas
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const nctx = c.getContext('2d')!
  const img = nctx.createImageData(256, 256)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  nctx.putImageData(img, 0, 0)
  noiseCanvas = c
  return c
}

function noisePattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  const src = noiseSource()
  const pattern = ctx.createPattern(src, 'repeat')
  if (!pattern) return 'transparent'
  return pattern
}
