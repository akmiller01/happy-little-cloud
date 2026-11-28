export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Rng {
  private readonly nextFloat: () => number
  constructor(seed: number) {
    this.nextFloat = mulberry32(seed >>> 0)
  }
  get(): number {
    return this.nextFloat()
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.nextFloat()
  }
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1))
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.nextFloat() * items.length)]
  }
  gaussian(spread = 1): number {
    const u = Math.max(this.nextFloat(), 1e-9)
    const v = Math.max(this.nextFloat(), 1e-9)
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
    return z * spread
  }
}
