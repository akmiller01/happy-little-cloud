import { LOGICAL_W, LOGICAL_H } from './clouds'
import type { Job } from './engine'
import { renderJob } from './engine'

export interface SignatureSpec {
  signature: string
  place: string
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

function drawSignatureShape(ctx: CanvasRenderingContext2D, width: number, height: number, spec: SignatureSpec): void {
  ctx.save()

  const anchorRight = width - 46
  const bottomY = spec.bottomY ?? height - 60

  const rotate = -0.045

  renderBrushGlyph(ctx, spec.signature, anchorRight, bottomY - 88, rotate, {
    font: SCRIPT_FONT,
    color: RED,
    alpha: 0.94,
  })

  renderBrushGlyph(ctx, `· ${spec.place} · ${spec.zip} ·`, anchorRight, bottomY - 38, rotate, {
    font: SCRIPT_FONT_SMALL,
    color: RED,
    alpha: 0.94,
  })
  renderBrushGlyph(ctx, spec.timeLabel, anchorRight, bottomY - 14, rotate, {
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
