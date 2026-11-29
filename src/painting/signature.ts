import { LOGICAL_W, LOGICAL_H } from './clouds'
import type { Job } from './engine'
import { renderJob } from './engine'

export interface SignatureSpec {
  signature: string
  place: string
  zip: string
  timeLabel: string
  bottomY?: number
  anchorRight?: number
  scale?: number
}

const RED = '#cf3a32'

function SCRIPT_FONT(scale: number): string {
  return `700 ${Math.max(14, Math.round(48 * scale))}px Caveat, Fraunces, Georgia, serif`
}
function SCRIPT_FONT_SMALL(scale: number): string {
  return `600 ${Math.max(9, Math.round(22 * scale))}px Caveat, Fraunces, Georgia, serif`
}

function hashJitter(text: string): [number, number] {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const x = ((h >>> 8) % 1000) / 1000 - 0.5
  const y = ((h >>> 18) % 1000) / 1000 - 0.5
  return [x * 2.4, y * 2]
}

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
  const [jx, jy] = hashJitter(text)

  ctx.save()
  ctx.translate(right, centerY)
  ctx.rotate(rotate)
  ctx.translate(-right, -centerY)

  // Soft blurred painted body — the wet ink underlay.
  ctx.save()
  try { ctx.filter = 'blur(3.2px)' } catch { /* filter unsupported — plain body */ }
  ctx.globalAlpha = 0.36
  ctx.drawImage(bk.canvas, drawOffsetX, drawOffsetY, bk.w, bk.h)
  ctx.restore()

  // Crisp glyph on top.
  ctx.globalAlpha = opts.alpha
  ctx.drawImage(bk.canvas, drawOffsetX, drawOffsetY, bk.w, bk.h)

  // Wet-ink bleed — the same stroke at a low alpha with a tiny jitter.
  ctx.save()
  ctx.translate(jx, jy)
  ctx.globalAlpha = 0.17
  ctx.drawImage(bk.canvas, drawOffsetX, drawOffsetY, bk.w, bk.h)
  ctx.restore()

  ctx.restore()
}

function drawSignatureShape(ctx: CanvasRenderingContext2D, width: number, height: number, spec: SignatureSpec): void {
  ctx.save()

  const scale = spec.scale ?? 1
  const anchorRight = spec.anchorRight ?? width - 46
  const bottomY = spec.bottomY ?? height - 60

  const rotate = -0.045

  renderBrushGlyph(ctx, spec.signature, anchorRight, bottomY - 100 * scale, rotate, {
    font: SCRIPT_FONT(scale),
    color: RED,
    alpha: 0.94,
  })

  renderBrushGlyph(ctx, `· ${spec.place} · ${spec.zip} ·`, anchorRight, bottomY - 34 * scale, rotate, {
    font: SCRIPT_FONT_SMALL(scale),
    color: RED,
    alpha: 0.94,
  })
  renderBrushGlyph(ctx, spec.timeLabel, anchorRight, bottomY - 15 * scale, rotate, {
    font: SCRIPT_FONT_SMALL(scale),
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
