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
    hillFar: '#27304e', hillNear: '#12172a', tree: '#090c18',
    mist: '#9aa3c0', streak: '#3a4160',
  },
  dawn: {
    top: '#2a2749', mid: '#7a5578', horizon: '#ef9f5c',
    sun: '#ffc98a', shadow: '#2c2746', cloud: '#f4e3d0',
    hillFar: '#463a5c', hillNear: '#261d33', tree: '#170f24',
    mist: '#d9b7a9', streak: '#e8a884',
  },
  sunrise: {
    top: '#383d6b', mid: '#9a7fae', horizon: '#f0ae6a',
    sun: '#ffd9a0', shadow: '#312a4c', cloud: '#ffe6c6',
    hillFar: '#4c4468', hillNear: '#281f39', tree: '#191227',
    mist: '#d8bfb0', streak: '#f0b47a',
  },
  morning: {
    top: '#2e5fa0', mid: '#8fb3d4', horizon: '#e9e0b4',
    sun: '#fff3c4', shadow: '#2b3a5e', cloud: '#fff6e4',
    hillFar: '#4e6285', hillNear: '#242f49', tree: '#161e31',
    mist: '#c4d3de', streak: '#f2e2a4',
  },
  midday: {
    top: '#1d5cc0', mid: '#5fa0db', horizon: '#d2e7f0',
    sun: '#fff9e0', shadow: '#233048', cloud: '#fbfdff',
    hillFar: '#4a6787', hillNear: '#22304b', tree: '#121c30',
    mist: '#cbdcea', streak: '#e9e0c2',
  },
  dusk: {
    top: '#252245', mid: '#6e4a72', horizon: '#e58a52',
    sun: '#ffb26e', shadow: '#2b2342', cloud: '#f6ddc2',
    hillFar: '#492f57', hillNear: '#241a30', tree: '#160e1f',
    mist: '#b39a8f', streak: '#e09a68',
  },
  sunset: {
    top: '#1c1c3a', mid: '#5b3a63', horizon: '#ef704d',
    sun: '#ffc57a', shadow: '#29203e', cloud: '#f4cdb2',
    hillFar: '#453352', hillNear: '#201730', tree: '#130e20',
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
  daylight: number
  palette: SkyPalette
  sunX: number
  sunY: number
  sunRadius: number
  sunBrightness: number
  moonX: number
  moonY: number
  moonRadius: number
  moonPhase: number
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
  windMph: number
  precipitation: 'none' | 'rain' | 'snow'
  precipIntensity: number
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

// Lifts a hex color's saturation (keeping hue and mostly value).
export function liftColor(hex: string, boost: number): string {
  const [r, g, b] = hexToRgb(hex)
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const d = mx - mn
  if (d === 0) return hex
  const l = (mx + mn) / 2
  const s = d === 0 ? 0 : d / (255 - Math.abs(2 * l - 255))
  let hue = 0
  if (mx === r) hue = (((g - b) / d) % 6 + 6) % 6 * 60
  else if (mx === g) hue = ((b - r) / d + 2) * 60
  else hue = ((r - g) / d + 4) * 60
  const nb = Math.min(1, s * boost)
  const lb = l / 255
  const c = (1 - Math.abs(2 * lb - 1)) * nb
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1))
  const m = lb - c / 2
  let rgb: [number, number, number]
  if (hue < 60) rgb = [c, x, 0]
  else if (hue < 120) rgb = [x, c, 0]
  else if (hue < 180) rgb = [0, c, x]
  else if (hue < 240) rgb = [0, x, c]
  else if (hue < 300) rgb = [x, 0, c]
  else rgb = [c, 0, x]
  return rgbString(
    Math.round((rgb[0] + m) * 255),
    Math.round((rgb[1] + m) * 255),
    Math.round((rgb[2] + m) * 255),
  )
}

export function rgbString(r: number, g: number, b: number): string {
  const p = (n: number) => String(Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0'))
  return `#${p(r)}${p(g)}${p(b)}`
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
  const precipitation = weather.precipitationType
  const precipIntensity = weather.precipitationIntensity
  let gray = Math.min(0.6, cloudCover / 100 * 0.72)
  if (precipitation === 'rain') gray = Math.max(gray, 0.78)
  else if (precipitation === 'snow') gray = Math.max(gray, 0.6)

  const palette = { ...PHASE_PALETTES[phase] }
  let grayTone = night ? GRAY_NIGHT : GRAY_DAY
  palette.top = mixGray(palette.top, grayTone, gray)
  palette.mid = mixGray(palette.mid, grayTone, gray)
  palette.horizon = mixGray(palette.horizon, grayTone, gray * 0.8)

  // Lift saturation of the sky colors — the inspiration art is saturated, not muted.
  const boost = night ? 1.34 : 1.66
  palette.top = liftColor(palette.top, boost)
  palette.mid = liftColor(palette.mid, boost)
  palette.horizon = liftColor(palette.horizon, boost)
  palette.streak = liftColor(palette.streak, 1.42)

  // Sun path: east (left) at sunrise → west (right) at sunset along an arc.
  const arcHeight = 0.34
  const sunX = width * (0.12 + 0.76 * f)
  const sunY = height * (0.72 - Math.sin(Math.PI * Math.min(1, f)) * arcHeight)
  const elev = Math.sin(Math.PI * Math.min(1, f))
  const daylight = night ? 0 : Math.min(1, Math.max(0, elev * 1.22))

  // Foreground takes the sun's light — warm the tree/hill palette toward a sunlit tone.
  if (daylight > 0) {
    // Sunlit ground vs. dark warm-brown silhouettes — the inspiration look.
    const sunWarm = lerpHex(palette.sun, '#d9a45e', 0.5)
    const silhouette = lerpHex(palette.tree, '#5c4227', 0.42 * daylight)
    palette.tree = lerpHex(palette.tree, silhouette, 0.35 * daylight)
    palette.hillNear = lerpHex(palette.hillNear, sunWarm, 0.52 * daylight)
    palette.hillFar = lerpHex(palette.hillFar, sunWarm, 0.18 * daylight)
  }
  const dimmer = 1 - Math.min(1, cloudCover / 100) * 0.62
  let sunBrightness = night ? 0 : Math.max(0.22, Math.min(1, 0.32 + 0.74 * elev)) * dimmer
  if (precipitation !== 'none') sunBrightness = 0
  const sunRadius = 30 + 26 * elev

  // Clouds
  let isStratus = spreadC < 3
  let isWispy = spreadC >= 8
  if (precipitation === 'rain' || precipitation === 'snow') {
    isStratus = false
    isWispy = false
  }
  const cloudCoverDriven = 2 + Math.round(cloudCover / 18)
  const lowBoost = (weather.cloudLow ?? 0) >= 22 ? 1 : 0
  let cloudCount = Math.max(isStratus ? 3 : 2, Math.min(8, cloudCoverDriven + lowBoost))
  if (precipitation === 'rain') cloudCount = Math.max(cloudCount, 5)
  else if (precipitation === 'snow') cloudCount = Math.max(cloudCount, 4)

  const maxWisp = weather.cloudHigh !== null ? weather.cloudHigh : 0
  let wisps = 0
  if (maxWisp >= 20) wisps = 1 + Math.round(maxWisp / 40)
  if (isWispy) wisps = Math.max(wisps, 2)
  // More cirrus streaks in warm/night light — the inspiration art always carries wisps
  if (!night && (phase === 'dawn' || phase === 'sunrise' || phase === 'dusk' || phase === 'sunset')) wisps = Math.max(wisps, 2)
  if (night) wisps = Math.max(wisps, 1)
  if (precipitation !== 'none') wisps = 0

  // Screen base position from physical height
  let baseHeight: number
  if (precipitation === 'rain') baseHeight = 0.34
  else if (precipitation === 'snow') baseHeight = 0.3
  else if (isStratus) baseHeight = 0.085
  else baseHeight = Math.min(0.42, 0.14 + (1 - Math.min(1, Math.max(0.12, baseM / 5200))) * 0.36)

  const stretch = 1 + Math.min(1, weather.windMph / 62) * 0.6

  let cloudTint: string
  let shadowTint: string
  if (precipitation === 'rain') {
    cloudTint = '#545d72'
    shadowTint = '#2c3140'
  } else if (precipitation === 'snow') {
    cloudTint = '#8b93a4'
    shadowTint = '#454b5e'
  } else {
    const tempF = weather.temperatureF
    const warmCloud = tempF >= 78 ? '#fff4df' : tempF <= 34 ? '#e9eefb' : '#ffffff'
    const phaseTint = PHASE_CLOUD_TINT[phase]
    cloudTint = lerpHex(lerpHex(phaseTint, warmCloud, 0.35), palette.cloud, 0.2)
    shadowTint = lerpHex(palette.shadow, palette.cloud, 0.42)
  }

  const mist = (spreadC <= 1.8 || weather.visibilityM < 4200)
    ? Math.min(0.85, (spreadC <= 1.8 ? 0.55 : 0.38) + (1.5 - Math.min(1.5, spreadC)) * 0.12)
    : 0

  const starCount = precipitation !== 'none' || !night ? 0 : Math.round(96 * (1 - gray * 0.85))

  let mistFinal = mist
  if (precipitation === 'rain') mistFinal = Math.max(mistFinal, 0.55)
  else if (precipitation === 'snow') mistFinal = Math.max(mistFinal, 0.5)

  return {
    phase,
    label: PHASE_LABELS[phase],
    night,
    daylight,
    palette,
    sunX,
    sunY,
    sunRadius,
    sunBrightness,
    moonX: width * 0.72,
    moonY: height * 0.16,
    moonRadius: 24,
    moonPhase: weather.moonPhase ?? 0.5,
    starCount,
    cloudCount,
    baseHeight,
    isStratus,
    isWispy,
    wisps,
    stretch,
    mist: mistFinal,
    cloudTint,
    shadowTint,
    gray,
    windMph: weather.windMph,
    precipitation,
    precipIntensity,
  }
}


