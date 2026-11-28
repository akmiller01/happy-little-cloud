import { LOGICAL_W, LOGICAL_H } from './clouds'
import type { Job } from './engine'
import { renderJob } from './engine'
import { strokePoints, drawStroke } from './brush'

export interface SignatureSpec {
  signature: string
  zip: string
  timeLabel: string
}

const RED = '#cf3a32'

function hashSeed(text: string, salt: number): number {
  let h = salt >>> 0
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0
    h ^= h >>> 13
  }
  return h >>> 0
}

interface Baked {
  w: number
  h: number
  data: Uint8ClampedArray
}

function bake(text: string, font: string): Baked {
  const canary = document.createElement('canvas').getContext('2d')!
  canary.font = font
  const w = Math.ceil(canary.measureText(text).width) + 24
  const h = 100
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.font = font
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, w / 2, h / 2 + 2)
  const data = ctx.getImageData(0, 0, w, h).data
  return { w, h, data }
}

function drawBrushText(
  ctx: CanvasRenderingContext2D,
  text: string,
  right: number,
  centerY: number,
  rotate: number,
  opts: { font: string; color: string; alpha: number; stride: number; width: number; segLength: number; cap: number },
): void {
  const bk = bake(text, opts.font)
  const alpha = opts.alpha
  const seeds = hashSeed(text, 17)
  const rng = (() => {
    let s = seeds
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      return s / 4294967296
    }
  })()

  const candidates: { px: number; py: number }[] = []
  for (let py = 2; py < bk.h - 2; py += opts.stride) {
    for (let px = 2; px < bk.w - 2; px += opts.stride) {
      if (bk.data[(py * bk.w + px) * 4 + 3] < 95) continue
      candidates.push({ px, py })
    }
  }
  const cap = Math.min(candidates.length, opts.cap)
  const sampled: { px: number; py: number }[] = []
  for (let i = 0; i < cap; i++) {
    sampled.push(candidates[Math.floor((i / cap) * candidates.length)])
  }

  ctx.save()
  ctx.translate(right, centerY)
  ctx.rotate(rotate)
  ctx.translate(-right, -centerY)
  ctx.translate(right - bk.w, centerY - bk.h / 2)

  for (const p of sampled) {
    const ang = (rng() - 0.5) * 0.9
    const jitter = (rng() - 0.5) * 2.6
    const len = opts.segLength * (0.6 + rng() * 0.75)
    const pts = strokePoints(
      p.px + jitter,
      p.py + jitter,
      p.px + jitter + Math.cos(ang) * len,
      p.py + jitter + Math.sin(ang) * len,
      opts.width * (0.72 + rng() * 0.5),
      alpha * (0.55 + rng() * 0.45),
      3,
      0.7,
      (p.px * 0.37 + p.py * 0.11) & 0xfff,
    )
    drawStroke(ctx, pts, opts.color, { passes: 3, fade: 1, seed: (p.px * 0.37 + p.py * 0.11) & 0xfff, bristle: false })
  }
  ctx.restore()
}

export function drawSignature(ctx: CanvasRenderingContext2D, width: number, height: number, spec: SignatureSpec): void {
  ctx.save()

  const anchorRight = width - 54

  // Soft vignette so the signature reads over the near hill.
  const m = ctx.createRadialGradient(anchorRight - 120, height - 66, 24, anchorRight - 120, height - 66, 270)
  m.addColorStop(0, 'rgba(0,0,0,0.5)')
  m.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = m
  ctx.fillRect(width - 460, height - 210, 460, 210)

  const rotate = -0.05

  drawBrushText(ctx, spec.signature, anchorRight, height - 112, rotate, {
    font: 'italic 500 46px Fraunces, Georgia, serif',
    color: RED,
    alpha: 1,
    stride: 2,
    width: 3.8,
    segLength: 13,
    cap: 1500,
  })

  // Flourish underline drawn as one long feathered stroke.
  const flourish = strokePoints(anchorRight - 288, height - 78, anchorRight + 5, height - 74, 3.6, 1, 12, 8, 91)
  drawStroke(ctx, flourish, RED, { passes: 3, fade: 1, seed: 91, bristle: false })

  drawBrushText(ctx, spec.zip, anchorRight, height - 52, rotate, {
    font: 'italic 400 19px Fraunces, Georgia, serif',
    color: RED,
    alpha: 1,
    stride: 2,
    width: 2.6,
    segLength: 8,
    cap: 340,
  })
  drawBrushText(ctx, spec.timeLabel, anchorRight, height - 26, rotate, {
    font: 'italic 400 19px Fraunces, Georgia, serif',
    color: RED,
    alpha: 1,
    stride: 2,
    width: 2.6,
    segLength: 8,
    cap: 380,
  })

  ctx.restore()
}

export async function downloadPainting(job: Job, spec: SignatureSpec, filename: string): Promise<void> {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const off = document.createElement('canvas')
  off.width = Math.round(LOGICAL_W * dpr)
  off.height = Math.round(LOGICAL_H * dpr)
  const octx = off.getContext('2d')
  if (!octx) return
  octx.setTransform(dpr, 0, 0, dpr, 0, 0)
  renderJob(octx, job, 999999, LOGICAL_W, LOGICAL_H)
  drawSignature(octx, LOGICAL_W, LOGICAL_H, spec)
  const blob = await new Promise<Blob | null>((resolve) => off.toBlob(resolve, 'image/png'))
  if (!blob) return
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
