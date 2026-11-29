import { LOGICAL_W, LOGICAL_H } from './clouds'
import type { Job } from './engine'
import { renderJob } from './engine'
import { drawStroke, type BrushPoint } from './brush'

export interface SignatureSpec {
  signature: string
  zip: string
  timeLabel: string
  bottomY?: number
}

const RED = '#cf3a32'

const SCRIPT_FONT = '700 48px Caveat, Fraunces, Georgia, serif'
const SCRIPT_FONT_SMALL = '600 22px Caveat, Fraunces, Georgia, serif'

interface Baked {
  canvas: HTMLCanvasElement
  w: number
  h: number
  textW: number
}

function bake(text: string, font: string, color: string): Baked {
  const canary = document.createElement('canvas').getContext('2d')!
  canary.font = font
  const textW = Math.ceil(canary.measureText(text).width)
  const w = textW + 40
  const h = 110
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, w / 2, h / 2 + 3)
  return { canvas: c, w, h, textW }
}

function renderBrushGlyph(
  ctx: CanvasRenderingContext2D,
  text: string,
  right: number,
  centerY: number,
  rotate: number,
  opts: { font: string; color: string; alpha: number },
): void {
  const bk = bake(text, opts.font, opts.color)
  const drawOffsetX = right - bk.w + (bk.w - bk.textW) / 2
  const drawOffsetY = centerY - bk.h / 2

  ctx.save()
  ctx.translate(right, centerY)
  ctx.rotate(rotate)
  ctx.translate(-right, -centerY)

  // Soft blurred painted body.
  ctx.save()
  try { ctx.filter = 'blur(2.8px)' } catch { /* filter unsupported — plain body */ }
  ctx.globalAlpha = 0.32
  ctx.drawImage(bk.canvas, drawOffsetX, drawOffsetY, bk.w, bk.h)
  ctx.restore()

  // Crisp glyph on top.
  ctx.globalAlpha = opts.alpha
  ctx.drawImage(bk.canvas, drawOffsetX, drawOffsetY, bk.w, bk.h)

  ctx.restore()
}

function swashPoints(x0: number, y0: number, x1: number, y1: number, width: number): BrushPoint[] {
  const N = 26
  const pts: BrushPoint[] = []
  for (let i = 0; i <= N; i++) {
    const t = i / N
    const x = x0 + (x1 - x0) * t
    const y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI * 0.82) * 17 - Math.sin(t * Math.PI * 3.1) * 4
    const taper = 0.1 + 0.9 * Math.sin(Math.PI * Math.pow(t, 0.72))
    pts.push({ x, y, width: Math.max(0.5, width * taper), alpha: 1 })
  }
  return pts
}

function drawSignatureShape(ctx: CanvasRenderingContext2D, width: number, height: number, spec: SignatureSpec): void {
  ctx.save()

  const anchorRight = width - 46
  const bottomY = spec.bottomY ?? height - 60

  // Soft vignette so the signature reads over the near hill.
  const m = ctx.createRadialGradient(anchorRight - 110, bottomY - 62, 24, anchorRight - 110, bottomY - 62, 250)
  m.addColorStop(0, 'rgba(0,0,0,0.55)')
  m.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = m
  ctx.fillRect(width - 440, bottomY - 210, 440, 210)

  const rotate = -0.045

  renderBrushGlyph(ctx, spec.signature, anchorRight, bottomY - 84, rotate, {
    font: SCRIPT_FONT,
    color: RED,
    alpha: 0.94,
  })

  // Flowing flourish under the word — a dip, swell, and rise like a hand-signed swash.
  const swash = swashPoints(anchorRight - 310, bottomY - 50, anchorRight + 6, bottomY - 46, 5.2)
  drawStroke(ctx, swash, RED, { passes: 3, fade: 1, seed: 131, bristle: false })

  renderBrushGlyph(ctx, `· ${spec.zip} ·`, anchorRight, bottomY - 36, rotate, {
    font: SCRIPT_FONT_SMALL,
    color: RED,
    alpha: 0.94,
  })
  renderBrushGlyph(ctx, spec.timeLabel, anchorRight, bottomY - 15, rotate, {
    font: SCRIPT_FONT_SMALL,
    color: RED,
    alpha: 0.94,
  })

  ctx.restore()
}

export async function bakeSignature(spec: SignatureSpec, width = LOGICAL_W, height = LOGICAL_H): Promise<HTMLCanvasElement> {
  await document.fonts.ready
  const off = document.createElement('canvas')
  off.width = width
  off.height = height
  const ctx = off.getContext('2d')!
  drawSignatureShape(ctx, width, height, spec)
  return off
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
  const sig = await bakeSignature(spec, LOGICAL_W, LOGICAL_H)
  octx.drawImage(sig, 0, 0, LOGICAL_W, LOGICAL_H)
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
