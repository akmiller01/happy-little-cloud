import type { CurrentWeather } from './weather'

export type Phase = 'night' | 'dawn' | 'sunrise' | 'morning' | 'midday' | 'dusk' | 'sunset'

export const PHASE_LABELS: Record<Phase, string> = {
  night: 'night',
  dawn: 'dawn',
  sunrise: 'sunrise',
  morning: 'morning',
  midday: 'midday',
  dusk: 'dusk',
  sunset: 'sunset',
}

export interface SkyPalette {
  top: string
  mid: string
  horizon: string
  sun: string
  shadow: string
  cloud: string
  hillFar: string
  hillNear: string
  tree: string
  mist: string
  streak: string
}

export const PHASE_PALETTES: Record<Phase, SkyPalette> = {
  night: {
    top: '#070a1c', mid: '#131a30', horizon: '#232840',
    sun: '#f4ead2', shadow: '#161c30', cloud: '#c9d2e4',
    hillFar: '#1b2136', hillNear: '#10141f', tree: '#0b0e1a',
    mist: '#9aa3c0', streak: '#3a4160',
  },
  dawn: {
    top: '#2a2749', mid: '#7a5578', horizon: '#ef9f5c',
    sun: '#ffc98a', shadow: '#2c2746', cloud: '#f4e3d0',
    hillFar: '#382c48', hillNear: '#221b2f', tree: '#150f21',
    mist: '#d9b7a9', streak: '#e8a884',
  },
  sunrise: {
    top: '#383d6b', mid: '#9a7fae', horizon: '#f0ae6a',
    sun: '#ffd9a0', shadow: '#312a4c', cloud: '#ffe6c6',
    hillFar: '#413254', hillNear: '#241e2e', tree: '#181226',
    mist: '#d8bfb0', streak: '#f0b47a',
  },
  morning: {
    top: '#2e5fa0', mid: '#8fb3d4', horizon: '#e9e0b4',
    sun: '#fff3c4', shadow: '#2b3a5e', cloud: '#fff6e4',
    hillFar: '#43547a', hillNear: '#25304a', tree: '#171e33',
    mist: '#c4d3de', streak: '#f2e2a4',
  },
  midday: {
    top: '#1d5cc0', mid: '#5fa0db', horizon: '#d2e7f0',
    sun: '#fff9e0', shadow: '#233048', cloud: '#fbfdff',
    hillFar: '#39506e', hillNear: '#1d283e', tree: '#121b2e',
    mist: '#cbdcea', streak: '#e9e0c2',
  },
  dusk: {
    top: '#252245', mid: '#6e4a72', horizon: '#e58a52',
    sun: '#ffb26e', shadow: '#2b2342', cloud: '#f6ddc2',
    hillFar: '#3b2944', hillNear: '#21182c', tree: '#150e1f',
    mist: '#b39a8f', streak: '#e09a68',
  },
  sunset: {
    top: '#1c1c3a', mid: '#5b3a63', horizon: '#ef704d',
    sun: '#ffc57a', shadow: '#29203e', cloud: '#f4cdb2',
    hillFar: '#312342', hillNear: '#1a1327', tree: '#120d1c',
    mist: '#b28d84', streak: '#ef9259',
  },
}

export const PHASE_CLOUD_TINT: Record<Phase, string> = {
  night: '#c2cee0',
  dawn: '#f0d6c4',
  sunrise: '#ffd9ad',
  morning: '#fff4e0',
  midday: '#fafdff',
  dusk: '#f0cdae',
  sunset: '#ecc19c',
}

export interface SkyModel {
  phase: Phase
  label: string
  night: boolean
  palette: SkyPalette
  sunX: number
  sunY: number
  sunRadius: number
  sunBrightness: number
  moonX: number
  moonY: number
  moonRadius: number
  starCount: number
  cloudCount: number
  baseHeight: number
  isStratus: boolean
  isWispy: boolean
  wisps: number
  stretch: number
  mist: number
  cloudTint: string
  shadowTint: string
  gray: number
}

export function lerpHex(a: string, b: string, t: number): string {
  const pa = hexToRgb(a)
  const pb = hexToRgb(b)
  return rgbString(
    Math.round(pa[0] + (pb[0] - pa[0]) * t),
    Math.round(pa[1] + (pb[1] - pa[1]) * t),
    Math.round(pa[2] + (pb[2] - pa[2]) * t),
  )
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

export function rgbString(r: number, g: number, b: number): string {
  return `rgb(${r},${g},${b})`
}

export function phaseOf(now: Date, sunrise: Date, sunset: Date): { phase: Phase; f: number } {
  const r = sunrise.getTime()
  const s = sunset.getTime()
  const t = now.getTime()
  const mid = (r + s) / 2
  const f = Math.min(1, Math.max(0, (t - r) / (s - r)))
  if (t < r - 45 * 60000) return { phase: 'night', f }
  if (t < r) return { phase: 'dawn', f }
  if (t < r + 45 * 60000) return { phase: 'sunrise', f }
  if (t < mid - 1.5 * 3600000) return { phase: 'morning', f }
  if (t <= mid + 1.5 * 3600000) return { phase: 'midday', f }
  if (t < s - 45 * 60000) return { phase: 'dusk', f }
  if (t < s) return { phase: 'sunset', f }
  return { phase: 'night', f }
}

const GRAY_DAY = '#a9a9b2'
const GRAY_NIGHT = '#505065'

function mixGray(hex: string, gray: string, t: number): string {
  return lerpHex(hex, gray, t)
}

export function cloudBaseMeters(spreadF: number): number {
  const spreadC = spreadF / 1.8
  return Math.max(0, 125 * spreadC)
}

export function buildSkyModel(weather: CurrentWeather, width: number, height: number): SkyModel {
  const { phase, f } = phaseOf(weather.time, weather.sunrise, weather.sunset)
  const spreadF = Math.max(0, weather.temperatureF - weather.dewF)
  const spreadC = spreadF / 1.8
  const baseM = cloudBaseMeters(spreadF)
  const night = phase === 'night'
  const cloudCover = Math.max(0, Math.min(100, weather.cloudCover))
  const gray = Math.min(0.6, cloudCover / 100 * 0.72)

  const palette = { ...PHASE_PALETTES[phase] }
  let grayTone = night ? GRAY_NIGHT : GRAY_DAY
  palette.top = mixGray(palette.top, grayTone, gray)
  palette.mid = mixGray(palette.mid, grayTone, gray)
  palette.horizon = mixGray(palette.horizon, grayTone, gray * 0.8)

  // Sun path: east (left) at sunrise → west (right) at sunset along an arc.
  const arcHeight = 0.34
  const sunX = width * (0.12 + 0.76 * f)
  const sunY = height * (0.72 - Math.sin(Math.PI * Math.min(1, f)) * arcHeight)
  const elev = Math.sin(Math.PI * Math.min(1, f))
  const dimmer = 1 - Math.min(1, cloudCover / 100) * 0.62
  const sunBrightness = night ? 0 : Math.max(0.22, Math.min(1, 0.32 + 0.74 * elev)) * dimmer
  const sunRadius = 30 + 26 * elev

  // Clouds
  let isStratus = spreadC < 3
  let isWispy = spreadC >= 8
  const cloudCoverDriven = 2 + Math.round(cloudCover / 18)
  const lowBoost = (weather.cloudLow ?? 0) >= 22 ? 1 : 0
  const cloudCount = Math.max(isStratus ? 3 : 2, Math.min(8, cloudCoverDriven + lowBoost))

  const maxWisp = weather.cloudHigh !== null ? weather.cloudHigh : 0
  let wisps = 0
  if (maxWisp >= 20) wisps = 1 + Math.round(maxWisp / 40)
  if (isWispy) wisps = Math.max(wisps, 2)

  // Screen base position from physical height
  let baseHeight: number
  if (isStratus) baseHeight = 0.085
  else if (isWispy) baseHeight = 0.55 + Math.min(0.12, spreadC * 0.012)
  else baseHeight = 0.2 + Math.min(0.32, spreadC * 0.045)

  const base = Math.min(1, Math.max(0.12, baseM / 5200))
  if (!isStratus && !isWispy) baseHeight = 0.14 + (1 - base) * 0.36

  const stretch = 1 + Math.min(1, weather.windMph / 62) * 0.6
  const tempF = weather.temperatureF
  const warmCloud = tempF >= 78 ? '#fff4df' : tempF <= 34 ? '#e9eefb' : '#ffffff'
  const phaseTint = PHASE_CLOUD_TINT[phase]
  const cloudTint = lerpHex(lerpHex(phaseTint, warmCloud, 0.35), palette.cloud, 0.2)
  const stormy = cloudCover >= 72
  const shadowTint = mixGray(palette.shadow, stormy ? '#241f2e' : palette.hillNear, 0.22)

  const mist = (spreadC <= 1.8 || weather.visibilityM < 4200)
    ? Math.min(0.85, (spreadC <= 1.8 ? 0.55 : 0.38) + (1.5 - Math.min(1.5, spreadC)) * 0.12)
    : 0

  const starCount = night ? Math.round(96 * (1 - gray * 0.85)) : Math.round(24 * (1 - gray * 0.6))

  return {
    phase,
    label: PHASE_LABELS[phase],
    night,
    palette,
    sunX,
    sunY,
    sunRadius,
    sunBrightness,
    moonX: width * 0.72,
    moonY: height * 0.16,
    moonRadius: 24,
    starCount,
    cloudCount,
    baseHeight,
    isStratus,
    isWispy,
    wisps,
    stretch,
    mist,
    cloudTint,
    shadowTint,
    gray,
  }
}


