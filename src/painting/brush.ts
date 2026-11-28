// Brush stroke primitives — one stroke is a polyline whose width tapers at
// both ends; drawing it three times (dry wide edge, medium stroke, wet
// narrow core) yields a wet, feathered paint feel.

export interface BrushPoint {
  x: number
  y: number
  width: number
  alpha: number
}

const PASSES = [
  { scale: 3.0, alpha: 0.14 },
  { scale: 1.65, alpha: 0.44 },
  { scale: 0.6, alpha: 0.95 },
]

export function drawStroke(
  ctx: CanvasRenderingContext2D,
  points: BrushPoint[],
  color: string,
  passes = PASSES.length,
  fade = 1,
): void {
  if (points.length < 2) return
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let p = 0; p < passes; p++) {
    const pass = PASSES[p]
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      const midWidth = Math.max(0.35, ((a.width + b.width) / 2) * pass.scale)
      const midAlpha = (a.alpha + b.alpha) / 2
      ctx.globalAlpha = Math.min(1, midAlpha * pass.alpha * 1.6 * fade)
      ctx.lineWidth = midWidth
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  }
  ctx.restore()
}

export function strokePoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  alpha: number,
  segments = 7,
  wobble = 0,
  seed = 0,
): BrushPoint[] {
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.hypot(dx, dy) || 0.001
  const px = -dy / len
  const py = dx / len
  const pts: BrushPoint[] = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const bow = Math.sin(t * Math.PI) * wobble
    const side = Math.sin(seed * 1.7 + t * 6.0)
    const nx = x0 + dx * t + px * bow * side + px * wobble * 0.35 * Math.sin(t * Math.PI * 2.3 + seed)
    const ny = y0 + dy * t + py * bow * side + py * wobble * 0.35 * Math.cos(t * Math.PI * 1.9 + seed)
    const belly = Math.sin(t * Math.PI)
    pts.push({
      x: nx,
      y: ny,
      width: Math.max(0.4, width * (0.2 + 0.8 * belly)),
      alpha: alpha * (0.55 + 0.45 * belly),
    })
  }
  return pts
}
