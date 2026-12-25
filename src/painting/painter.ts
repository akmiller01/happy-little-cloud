import { TIMELINE, type Dims } from './clouds'
import { renderJob, createJob, type Job } from './engine'
import type { SkyModel } from '../sky'
import type { Region } from '../regions'

export const PAINTING_TIME = TIMELINE.end

export class Painter {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private currentJob: Job | null = null
  private jobMeta: { model: SkyModel; region: Region; seed: number } | null = null
  private raf = 0
  private startTime = 0
  private lastElapsed = 0
  private frozen = false
  private signatureCanvas: HTMLCanvasElement | null = null
  private dims: Dims = { width: 1280, height: 800 }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D unavailable')
    this.ctx = ctx
    this.resize()
    window.addEventListener('resize', () => this.resize())
    document.addEventListener('visibilitychange', () => this.onVisibility())
  }

  get dimsNow(): Dims {
    return this.dims
  }

  private resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const cssW = this.canvas.clientWidth || window.innerWidth || 1280
    const cssH = this.canvas.clientHeight || window.innerHeight || 800
    this.canvas.width = Math.max(1, Math.round(cssW * dpr))
    this.canvas.height = Math.max(1, Math.round(cssH * dpr))
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.dims = { width: cssW, height: cssH }
    this.signatureCanvas = null
    if (this.jobMeta) {
      const { model, region, seed } = this.jobMeta
      this.currentJob = createJob(model, seed, region, this.dims)
    }
    this.render(this.lastElapsed)
  }

  private render(elapsed: number): void {
    if (!this.currentJob) return
    renderJob(this.ctx, this.currentJob, elapsed, this.dims.width, this.dims.height, this.signatureCanvas)
  }

  setSignature(canvas: HTMLCanvasElement | null): void {
    this.signatureCanvas = canvas
    this.render(this.lastElapsed)
  }

  clearSignature(): void {
    this.signatureCanvas = null
  }

  renderNow(): void {
    this.render(this.lastElapsed)
  }

  start(model: SkyModel, seed: number, region: Region): void {
    this.stop()
    this.jobMeta = { model, region, seed }
    this.currentJob = createJob(model, seed, region, this.dims)
    this.lastElapsed = 0
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      this.frozen = true
      this.render(PAINTING_TIME + 1000)
      return
    }
    this.frozen = false
    this.startLoop(0)
  }

  private startLoop(elapsed: number): void {
    this.raf = 0
    this.startTime = performance.now() - elapsed
    const loop = () => {
      if (this.frozen) return
      this.lastElapsed = performance.now() - this.startTime
      this.render(this.lastElapsed)
      this.raf = requestAnimationFrame(loop)
    }
    this.raf = requestAnimationFrame(loop)
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  get job(): Job | null {
    return this.currentJob
  }

  private onVisibility(): void {
    if (document.hidden) {
      if (this.raf) cancelAnimationFrame(this.raf)
      this.raf = 0
      this.lastElapsed = performance.now() - this.startTime
      return
    }
    if (this.currentJob && !this.frozen) {
      this.startLoop(this.lastElapsed)
    }
  }
}
