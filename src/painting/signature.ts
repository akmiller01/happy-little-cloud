import type { Job } from './engine'
import { renderJob } from './engine'
import { LOGICAL_W, LOGICAL_H } from './clouds'

export interface SignatureSpec {
  signature: string
  zip: string
  timeLabel: string
}

const RED = '#cf3a32'

export function drawSignature(ctx: CanvasRenderingContext2D, width: number, height: number, spec: SignatureSpec): void {
  ctx.save()
  ctx.translate(width - 36, height - 34)

  const m = ctx.createLinearGradient(-320, 0, 0, 0)
  m.addColorStop(0, 'rgba(0,0,0,0)')
  m.addColorStop(0.75, 'rgba(0,0,0,0.28)')
  m.addColorStop(1, 'rgba(0,0,0,0.4)')
  ctx.fillStyle = m
  ctx.fillRect(-320, -168, 326, 196)

  ctx.save()
  ctx.rotate(-0.055)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'

  ctx.font = 'italic 500 37px Fraunces, Georgia, serif'
  ctx.strokeStyle = RED
  ctx.fillStyle = RED
  ctx.shadowColor = 'rgba(0,0,0,0.4)'
  ctx.shadowBlur = 3
  ctx.lineWidth = 1.1
  ctx.globalAlpha = 0.92
  ctx.strokeText(spec.signature, 0, -56)
  ctx.globalAlpha = 0.3
  ctx.fillText(spec.signature, 0, -56)

  ctx.lineWidth = 1.4
  ctx.globalAlpha = 0.92
  ctx.beginPath()
  ctx.moveTo(-200, -32)
  ctx.quadraticCurveTo(-92, -26, 8, -29)
  ctx.stroke()

  ctx.font = 'italic 400 15px Fraunces, Georgia, serif'
  ctx.globalAlpha = 0.9
  ctx.fillStyle = RED
  ctx.fillText(spec.zip, 0, -14)
  ctx.fillText(spec.timeLabel, 0, 6)
  ctx.restore()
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
