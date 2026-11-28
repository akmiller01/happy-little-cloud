// Brush stroke primitives.
//
// A stroke is a polyline with per-point width and alpha (tapered at both
// ends, slightly bowed for a handmade feel). It is rendered three ways:
// a soft wide underlay for body, narrow core strokes for shape, and many
// hair-like bristle strands on the edges to mimic a dry brush.

export interface BrushPoint {
  x: number
  y: number
  width: number
  alpha: number
}

const PASSES = [
  { scale: 2.7, alpha: 0.16 },
  { scale: 1.45, alpha: 0.5 },
  { scale: 0.6, alpha: 0.92 },
]

function srand(seed: number, i: number): number {
  let s = (Math.imul(seed, 2654435761) + i * 97 + 13) >>> 0
  s = Math.imul(s ^ (s >>> 15), 1597334677) >>> 0
  s = (s ^ (s >>> 13)) >>> 0
  return (s % 1000) / 1000
}

export interface DrawStrokeOptions {
  passes?: number
  fade?: number
  bristle?: boolean
  seed?: number
}

export function drawStroke(
  ctx: CanvasRenderingContext2D,
  points: BrushPoint[],
  color: string,
  opts: DrawStrokeOptions = {},
): void {
  if (!points || points.length < 2) return
  const passes = opts.passes ?? PASSES.length
  const fade = opts.fade ?? 1
  const bristle = opts.bristle ?? true
  const seed = opts.seed ?? 0

  ctx.save()
  ctx.strokeStyle = color
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (let p = 0; p < Math.min(passes, PASSES.length); p++) {
    const pass = PASSES[p]
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      const midW = ((a.width + b.width) / 2) * pass.scale
      const midA = ((a.alpha + b.alpha) / 2) * pass.alpha * fade
      if (midW < 0.55) continue
      ctx.globalAlpha = Math.min(1, midA)
      ctx.lineWidth = midW
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
  }

  if (bristle) {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      const midW = (a.width + b.width) / 2
      const midA = ((a.alpha + b.alpha) / 2) * fade
      if (midW < 4.5) continue // too thin to be a dry brush; keep it smooth
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      const nx = -Math.sin(ang)
      const ny = Math.cos(ang)
      const strandCount = Math.max(2, Math.min(6, Math.round(midW / 5)))
      for (let k = 0; k < strandCount; k++) {
        const off = (srand(seed + i * 13, k) - 0.5) * 1.5 * midW
        const strandW = Math.max(0.6, midW * (0.09 + srand(seed, i * 7 + k) * 0.15))
        const strandA = midA * (0.38 + srand(seed + k, i * 5) * 0.5)
        ctx.globalAlpha = Math.min(1, strandA * 0.6)
        ctx.lineWidth = strandW
        ctx.beginPath()
        ctx.moveTo(a.x + nx * off, a.y + ny * off)
        ctx.lineTo(b.x + nx * off, b.y + ny * off)
        ctx.stroke()
      }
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
