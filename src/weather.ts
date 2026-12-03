import { zonedDate } from './timezone.ts'
export interface PlaceResult {
  zip: string
  city: string
  state: string
  lat: number
  lon: number
  timezone: string
  elevation: number | null
}

export type PrecipitationType = 'none' | 'rain' | 'snow'

export interface CurrentWeather {
  time: Date
  temperatureF: number
  humidity: number
  dewF: number
  cloudCover: number
  cloudLow: number | null
  cloudMid: number | null
  cloudHigh: number | null
  windMph: number
  windDeg: number
  visibilityM: number
  isDay: boolean
  precipitation: number
  rain: number
  snowfall: number
  precipitationType: PrecipitationType
  precipitationIntensity: number
  weatherCode: number
  sunrise: Date
  sunset: Date
  moonPhase: number | null
}

export class ZipNotFoundError extends Error {}

const GEOCODING = 'https://geocoding-api.open-meteo.com/v1/search'
const ZIPPOT = 'https://zippopotam.us/us'
const FORECAST = 'https://api.open-meteo.com/v1/forecast'
const NOMINATIM_REVERSE = 'https://nominatim.openstreetmap.org/reverse'

async function fetchJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new Error(`Request failed (${res.status})`)
  const body = await res.json()
  if (body && body.error) throw new Error(body.reason ?? 'Request rejected')
  return body
}

export async function reverseGeocodeZip(lat: number, lon: number): Promise<string | null> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '18',
    lat: String(lat),
    lon: String(lon),
  })
  const url = `${NOMINATIM_REVERSE}?${params.toString()}`
  const body = await fetchJson(url)
  const address = body?.address
  if (address?.country_code !== 'us') return null
  const postcode: unknown = address?.postcode
  if (typeof postcode !== 'string') return null
  const match = postcode.match(/\b([0-9]{5})(?:-[0-9]{4})?\b/)
  return match ? match[1] : null
}

export async function geocodeZip(zip: string): Promise<PlaceResult> {
  const url = `${GEOCODING}?name=${encodeURIComponent(zip)}&count=1&countryCode=US&language=en`
  try {
    const body = await fetchJson(url)
    const result = Array.isArray(body?.results) ? body.results[0] : null
    if (result) {
      return {
        zip,
        city: result.name ?? zip,
        state: result.admin1 ?? '',
        lat: result.latitude,
        lon: result.longitude,
        timezone: result.timezone ?? 'UTC',
        elevation: typeof result.elevation === 'number' ? result.elevation : null,
      }
    }
  } catch {
    // Geocoder missing this ZIP — fall through to the US postcode lookup.
  }
  return geocodeZipPostcode(zip)
}

async function geocodeZipPostcode(zip: string): Promise<PlaceResult> {
  let body: any
  try {
    body = await fetchJson(`${ZIPPOT}/${encodeURIComponent(zip)}`)
  } catch (err) {
    throw new ZipNotFoundError('The zip code could not be resolved.')
  }
  const place = Array.isArray(body?.places) ? body.places[0] : null
  if (!place) throw new ZipNotFoundError('The zip code could not be resolved.')
  return {
    zip,
    city: String(place['place name'] ?? zip),
    state: place.state ?? '',
    lat: parseFloat(place.latitude),
    lon: parseFloat(place.longitude),
    timezone: 'UTC',
    elevation: null,
  }
}

const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99])
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86])
const HEAVY_CODES = new Set([56, 57, 65, 75, 82, 85, 86, 95, 96, 99])
const MODERATE_CODES = new Set([53, 55, 63, 73, 77, 80, 81, 61, 66, 67, 71])

function precipitationType(code: number, rain: number, snowfall: number, precipitation: number): PrecipitationType {
  if (RAIN_CODES.has(code)) return 'rain'
  if (SNOW_CODES.has(code)) return 'snow'
  // Code says nothing but mm values disagree — trust the intensity of the fall.
  if (rain > 0) return 'rain'
  if (snowfall > 0) return 'snow'
  if (precipitation > 0) return 'rain'
  return 'none'
}

export function precipIntensity(code: number, precipitation: number): number {
  let base = 0.42
  if (HEAVY_CODES.has(code)) base = 0.85
  else if (MODERATE_CODES.has(code)) base = 0.6
  return Math.min(1, base + Math.min(0.3, precipitation * 8))
}

export async function fetchWeather(place: PlaceResult): Promise<CurrentWeather> {
  const params = new URLSearchParams({
    latitude: String(place.lat),
    longitude: String(place.lon),
    current:
      'temperature_2m,relative_humidity_2m,dew_point_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,weather_code,is_day,precipitation,rain,snowfall,visibility',
    daily: 'sunrise,sunset,moon_phase',
    timezone: 'auto',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    forecast_days: '1',
  })
  const url = `${FORECAST}?${params.toString()}`
  const body = await fetchJson(url)
  const cur = body?.current
  const daily = body?.daily
  if (!cur || !daily?.time?.length) throw new Error('Weather data unavailable')
  const timezone = typeof body?.timezone === 'string' ? body.timezone : place.timezone
  place.timezone = timezone
  const sunrise = zonedDate(daily.sunrise[0], timezone)
  const sunset = zonedDate(daily.sunset[0], timezone)
  if (Number.isNaN(sunrise.getTime()) || Number.isNaN(sunset.getTime())) {
    throw new Error('Sun times unavailable')
  }
  return {
    time: zonedDate(cur.time, timezone),
    temperatureF: cur.temperature_2m,
    humidity: cur.relative_humidity_2m,
    dewF: cur.dew_point_2m,
    cloudCover: cur.cloud_cover,
    cloudLow: typeof cur.cloud_cover_low === 'number' ? cur.cloud_cover_low : null,
    cloudMid: typeof cur.cloud_cover_mid === 'number' ? cur.cloud_cover_mid : null,
    cloudHigh: typeof cur.cloud_cover_high === 'number' ? cur.cloud_cover_high : null,
    windMph: cur.wind_speed_10m,
    windDeg: cur.wind_direction_10m,
    visibilityM: cur.visibility,
    isDay: !!(cur.is_day === 1 || cur.is_day === true),
    precipitation: cur.precipitation ?? 0,
    rain: typeof cur.rain === 'number' ? cur.rain : 0,
    snowfall: typeof cur.snowfall === 'number' ? cur.snowfall : 0,
    weatherCode: cur.weather_code ?? 0,
    precipitationType: precipitationType(
      cur.weather_code ?? 0,
      typeof cur.rain === 'number' ? cur.rain : 0,
      typeof cur.snowfall === 'number' ? cur.snowfall : 0,
      cur.precipitation ?? 0,
    ),
    precipitationIntensity: precipIntensity(cur.weather_code ?? 0, cur.precipitation ?? 0),
    sunrise,
    sunset,
    moonPhase: typeof daily?.moon_phase?.[0] === 'number' ? daily.moon_phase[0] : null,
  }
}
