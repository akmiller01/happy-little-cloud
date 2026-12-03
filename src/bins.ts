import type { Region } from './regions'
import type { CurrentWeather, PrecipitationType } from './weather'
import { zonedDate } from './timezone.ts'
import { precipIntensity } from './weather.ts'
import { phaseOf } from './sky.ts'

export type TimeBin = 'night' | 'golden' | 'day'
export type WeatherBin = 'clear' | 'fog' | 'rain' | 'snow'
export type TempBin = 'cold' | 'warm'
export type CoverBin = 'light' | 'mid' | 'heavy'

export interface BinSpec {
  region: Region
  timeBin: TimeBin
  weather: WeatherBin
  tempBin: TempBin
  coverBin: CoverBin
}

export const REGION_BINS: Region[] = ['coastal', 'desert', 'mountains', 'plains', 'forest', 'highlands']
export const TIME_BINS: TimeBin[] = ['night', 'golden', 'day']
export const WEATHER_BINS: WeatherBin[] = ['clear', 'fog', 'rain', 'snow']
export const TEMP_BINS: TempBin[] = ['cold', 'warm']
export const COVER_BINS: CoverBin[] = ['light', 'mid', 'heavy']

export const SEED_INDEX_COUNT = 2

// One representative state per region — regionForState() maps state back to the region.
export const STATE_PER_REGION: Record<Region, string> = {
  coastal: 'California',
  desert: 'Arizona',
  mountains: 'Washington',
  plains: 'Texas',
  forest: 'New York',
  highlands: 'Tennessee',
}

export interface Permutation {
  index: number
  spec: BinSpec
}

export function permutations(): Permutation[] {
  const out: Permutation[] = []
  let index = 0
  for (const region of REGION_BINS) {
    for (const timeBin of TIME_BINS) {
      for (const weather of WEATHER_BINS) {
        for (const tempBin of TEMP_BINS) {
          for (const coverBin of COVER_BINS) {
            out.push({ index: index++, spec: { region, timeBin, weather, tempBin, coverBin } })
          }
        }
      }
    }
  }
  return out
}

export function seedFor(specIndex: number, seedIndex: number): number {
  return 1_000_000 + specIndex * 2 + seedIndex
}

// --- Snapping: map live weather onto a bin ──────────────────────────────────

export function timeBinFor(time: Date, sunrise: Date, sunset: Date): TimeBin {
  const phase = phaseOf(time, sunrise, sunset).phase
  if (phase === 'night') return 'night'
  if (phase === 'dawn' || phase === 'sunrise' || phase === 'dusk' || phase === 'sunset') return 'golden'
  return 'day'
}

export interface SnapWeather {
  time: Date
  sunrise: Date
  sunset: Date
  precipitationType: string
  temperatureF: number
  dewF: number
  visibilityM: number
  cloudCover: number
}

export function weatherBinFor(w: SnapWeather): WeatherBin {
  if (w.precipitationType === 'rain') return 'rain'
  if (w.precipitationType === 'snow') return 'snow'
  const spreadC = Math.max(0, w.temperatureF - w.dewF) / 1.8
  if (spreadC <= 1.8 || w.visibilityM < 4200) return 'fog'
  return 'clear'
}

export function tempBinFor(temperatureF: number): TempBin {
  return temperatureF <= 34 ? 'cold' : 'warm'
}

export function coverBinFor(cloudCover: number): CoverBin {
  if (cloudCover <= 30) return 'light'
  if (cloudCover <= 70) return 'mid'
  return 'heavy'
}

export function snapSpec(w: SnapWeather, region: Region): BinSpec {
  return {
    region,
    timeBin: timeBinFor(w.time, w.sunrise, w.sunset),
    weather: weatherBinFor(w),
    tempBin: tempBinFor(w.temperatureF),
    coverBin: coverBinFor(w.cloudCover),
  }
}

export function specKey(spec: BinSpec): string {
  return `${spec.region}|${spec.timeBin}|${spec.weather}|${spec.tempBin}|${spec.coverBin}`
}

const PERMUTATION_INDEX = new Map<string, number>(permutations().map((p) => [specKey(p.spec), p.index]))

export function permutationIndexFor(spec: BinSpec): number | undefined {
  return PERMUTATION_INDEX.get(specKey(spec))
}

// --- Synthetic weather for one bin -------------------------------------------

export interface BinWeather {
  time: string
  sunrise: string
  sunset: string
  temperatureF: number
  dewPointF: number
  cloudCover: number
  cloudLow: number
  cloudMid: number | null
  cloudHigh: number | null
  visibilityM: number
  windMph: number
  windDeg: number
  weatherCode: number
  precipitationIn: number
  rainIn: number
  snowfallIn: number
  moonPhase: number
  humidity: number
  isDay: boolean
}

const SUNRISE = '2026-11-29T07:20'
const SUNSET = '2026-11-29T17:05'

const TIME_PER_BIN: Record<TimeBin, string> = {
  night: '2026-11-29T22:30',
  golden: '2026-11-29T16:40',
  day: '2026-11-29T12:30',
}

const COVER_PER_BIN: Record<CoverBin, number> = {
  light: 15,
  mid: 50,
  heavy: 85,
}

const TEMP_PER_BIN: Record<TempBin, number> = {
  cold: 30,
  warm: 85,
}

const WEATHER_PER_BIN: Record<
  WeatherBin,
  { code: number; vis: number; dewSpread: number; rain: number; snowfall: number; precip: number }
> = {
  clear: { code: 1, vis: 19000, dewSpread: 11, rain: 0, snowfall: 0, precip: 0 },
  fog: { code: 45, vis: 2200, dewSpread: 2, rain: 0, snowfall: 0, precip: 0 },
  rain: { code: 63, vis: 4500, dewSpread: 6, rain: 0.22, snowfall: 0, precip: 0.22 },
  snow: { code: 75, vis: 3400, dewSpread: 5, rain: 0, snowfall: 0.14, precip: 0.22 },
}

export const MOON_PHASE_FULL = 0.5
export const WIND_MPH = 14
export const HUMIDITY = 62
export const WIND_DEG = 215

export function buildBinWeather(spec: BinSpec): BinWeather {
  const w = WEATHER_PER_BIN[spec.weather]
  const temperatureF = TEMP_PER_BIN[spec.tempBin]
  const cover = COVER_PER_BIN[spec.coverBin]
  return {
    time: TIME_PER_BIN[spec.timeBin],
    sunrise: SUNRISE,
    sunset: SUNSET,
    temperatureF,
    dewPointF: Math.max(0, temperatureF - w.dewSpread),
    cloudCover: cover,
    cloudLow: Math.max(15, cover - 10),
    cloudMid: null,
    cloudHigh: cover >= 70 ? 15 : 30,
    visibilityM: w.vis,
    windMph: WIND_MPH,
    windDeg: WIND_DEG,
    weatherCode: w.code,
    precipitationIn: w.precip,
    rainIn: w.rain,
    snowfallIn: w.snowfall,
    moonPhase: MOON_PHASE_FULL,
    humidity: HUMIDITY,
    isDay: spec.timeBin !== 'night',
  }
}

// --- Filenames & labels ------------------------------------------------------

export function binLabel(spec: BinSpec): string {
  return `${spec.timeBin} · ${spec.weather} · ${spec.tempBin} · ${spec.coverBin} · ${spec.region}`
}

export function renderFileName(spec: BinSpec, seed: number, cabin: boolean): string {
  const cabinSuffix = cabin ? 'cabin' : 'nocabin'
  return `${spec.timeBin}-${spec.weather}-${spec.tempBin}-${spec.coverBin}-seed${seed}-${cabinSuffix}.png`
}

// --- Synthetic weather for the snapped scene (mirrors the generator's mock) ---

export function syntheticWeatherFor(spec: BinSpec, tz: string): CurrentWeather {
  const w = buildBinWeather(spec)
  const precipitationType: PrecipitationType =
    w.snowfallIn > 0 ? 'snow' : w.rainIn > 0 ? 'rain' : w.precipitationIn > 0 ? 'rain' : 'none'
  return {
    time: zonedDate(w.time, tz),
    temperatureF: w.temperatureF,
    humidity: w.humidity,
    dewF: w.dewPointF,
    cloudCover: w.cloudCover,
    cloudLow: w.cloudLow,
    cloudMid: w.cloudMid,
    cloudHigh: w.cloudHigh,
    windMph: w.windMph,
    windDeg: w.windDeg,
    visibilityM: w.visibilityM,
    isDay: w.isDay,
    precipitation: w.precipitationIn,
    rain: w.rainIn,
    snowfall: w.snowfallIn,
    weatherCode: w.weatherCode,
    precipitationType,
    precipitationIntensity: precipIntensity(w.weatherCode, w.precipitationIn),
    sunrise: zonedDate(w.sunrise, tz),
    sunset: zonedDate(w.sunset, tz),
    moonPhase: w.moonPhase,
  }
}
