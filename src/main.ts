import './style.css'
import { geocodeZip, fetchWeather, ZipNotFoundError, type PlaceResult, type CurrentWeather } from './weather'
import { buildSkyModel } from './sky'
import { regionForState } from './regions'
import { Painter, PAINTING_TIME } from './painting/painter'
import { downloadPainting, bakeSignature, type SignatureSpec } from './painting/signature'
import { RAND_ZIPS } from './zipcodes'
import { drawPrecipitation, type Job } from './painting/engine'
import {
  snapSpec,
  permutationIndexFor,
  seedFor,
  renderFileName,
  buildBinWeather,
  STATE_PER_REGION,
  REGION_BINS,
  TIME_BINS,
  WEATHER_BINS,
  TEMP_BINS,
  COVER_BINS,
  type BinSpec,
} from './bins'
import type { Region } from './regions'
import type { TimeBin, WeatherBin, TempBin, CoverBin } from './bins'

const SIGNATURE_TEXT = 'happy-little.cloud'

const canvas = document.getElementById('painting') as HTMLCanvasElement
const statusEl = document.getElementById('stage') as HTMLElement
const errorEl = document.getElementById('zip-error') as HTMLElement
const locationEl = document.getElementById('r-location') as HTMLElement
const timeEl = document.getElementById('r-time') as HTMLElement
const tempEl = document.getElementById('r-temp') as HTMLElement
const dewEl = document.getElementById('r-dew') as HTMLElement
const windEl = document.getElementById('r-wind') as HTMLElement
const coverEl = document.getElementById('r-cover') as HTMLElement
const phaseEl = document.getElementById('r-phase') as HTMLElement
const redrawBtn = document.getElementById('btn-redraw') as HTMLButtonElement
const downloadBtn = document.getElementById('btn-download') as HTMLButtonElement
const form = document.getElementById('zip-form') as HTMLFormElement
const zipInput = document.getElementById('zip-input') as HTMLInputElement

const painter = new Painter(canvas)

let paintStartTime = 0
let precipAnimation = 0
let twinRevealed = false

// ?force=region/timeBin/weather/tempBin/coverBin injects synthetic weather for a bin
// (the same mechanism the rendition generator uses) so a chosen bin can be previewed.
const DEMO_CITY_PER_REGION: Record<Region, string> = {
  coastal: 'San Francisco',
  desert: 'Phoenix',
  mountains: 'Seattle',
  plains: 'Dallas',
  forest: 'New York',
  highlands: 'Nashville',
}
const ZIP_PER_REGION: Record<Region, string> = {
  coastal: '94110',
  desert: '85001',
  mountains: '98109',
  plains: '75201',
  forest: '10001',
  highlands: '37203',
}
const REGION_TZ_PER_REGION: Record<Region, string> = {
  coastal: 'America/Los_Angeles',
  desert: 'America/Phoenix',
  mountains: 'America/Los_Angeles',
  plains: 'America/Chicago',
  forest: 'America/New_York',
  highlands: 'America/Chicago',
}

interface ForcedSpec {
  spec: BinSpec
  city: string
  state: string
  zip: string
  timezone: string
}

function forceSpecFromUrl(): ForcedSpec | null {
  const raw = new URLSearchParams(window.location.search).get('force')
  if (!raw) return null
  const [region, timeBin, weather, tempBin, coverBin] = raw.split('/')
  if (!region || !timeBin || !weather || !tempBin || !coverBin) return null
  if (!REGION_BINS.includes(region as Region)) return null
  if (!TIME_BINS.includes(timeBin as TimeBin)) return null
  if (!WEATHER_BINS.includes(weather as WeatherBin)) return null
  if (!TEMP_BINS.includes(tempBin as TempBin)) return null
  if (!COVER_BINS.includes(coverBin as CoverBin)) return null
  const spec: BinSpec = {
    region: region as Region,
    timeBin: timeBin as TimeBin,
    weather: weather as WeatherBin,
    tempBin: tempBin as TempBin,
    coverBin: coverBin as CoverBin,
  }
  return {
    spec,
    city: DEMO_CITY_PER_REGION[spec.region],
    state: STATE_PER_REGION[spec.region],
    zip: ZIP_PER_REGION[spec.region],
    timezone: REGION_TZ_PER_REGION[spec.region],
  }
}

function injectSyntheticWeather(forced: ForcedSpec): void {
  const w = buildBinWeather(forced.spec)
  const state = forced.state
  window.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const headers = { 'Content-Type': 'application/json' }
    if (url.includes('geocoding-api.open-meteo.com')) {
      return new Response(
        JSON.stringify({
          results: [{ name: forced.city, admin1: state, latitude: 40.0, longitude: -105.0, timezone: forced.timezone, elevation: 500 }],
        }),
        { status: 200, headers },
      )
    }
    if (url.includes('api.open-meteo.com/v1/forecast')) {
      const body = {
        current: {
          time: w.time,
          temperature_2m: w.temperatureF,
          relative_humidity_2m: w.humidity,
          dew_point_2m: w.dewPointF,
          cloud_cover: w.cloudCover,
          cloud_cover_low: w.cloudLow,
          cloud_cover_mid: w.cloudMid,
          cloud_cover_high: w.cloudHigh,
          wind_speed_10m: w.windMph,
          wind_direction_10m: w.windDeg,
          weather_code: w.weatherCode,
          is_day: w.isDay ? 1 : 0,
          precipitation: w.precipitationIn,
          rain: w.rainIn,
          snowfall: w.snowfallIn,
          visibility: w.visibilityM,
        },
        daily: {
          time: [w.time.slice(0, 10)],
          sunrise: [w.sunrise],
          sunset: [w.sunset],
          moon_phase: [w.moonPhase],
        },
      }
      return new Response(JSON.stringify(body), { status: 200, headers })
    }
    return new Response('{}', { status: 404, headers })
  }
}

const FORCED = forceSpecFromUrl()
if (FORCED) injectSyntheticWeather(FORCED)

interface RunState {
  place: PlaceResult
  weather: CurrentWeather
  displayTime: Date
}

let currentRun: RunState | null = null
let runToken = 0
let readyTimers: ReturnType<typeof setTimeout>[] = []

function setStatus(text: string): void {
  statusEl.textContent = text
}

function setButtons(enabled: { redraw?: boolean; download?: boolean }): void {
  if (enabled.redraw !== undefined) redrawBtn.disabled = !enabled.redraw
  if (enabled.download !== undefined) downloadBtn.disabled = !enabled.download
}

function clearTimers(): void {
  for (const t of readyTimers) clearTimeout(t)
  readyTimers = []
}

function errorNote(text: string): void {
  errorEl.textContent = text
}

function localTime(d: Date, tz: string | undefined): string {
  try {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz })
  } catch {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  }
}

function localStamp(d: Date, tz: string | undefined): string {
  try {
    const date = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric', timeZone: tz })
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: tz })
    return `${date} · ${time}`
  } catch {
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} · ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  }
}

function formatDeg(f: number): string {
  return `${Math.round(f)}°F`
}

function locationLabel(place: PlaceResult): string {
  if (!place.state || place.state === place.city) return place.city
  return `${place.city}, ${place.state}`
}

function updateReadouts(place: PlaceResult, weather: CurrentWeather, phaseLabel: string, displayTime: Date): void {
  locationEl.textContent = `${locationLabel(place)} · ${place.zip}`
  timeEl.textContent = localTime(displayTime, place.timezone)
  tempEl.textContent = formatDeg(weather.temperatureF)
  dewEl.textContent = formatDeg(weather.dewF)
  windEl.textContent = `${Math.round(weather.windMph)} mph`
  coverEl.textContent = `${Math.round(weather.cloudCover)}%`
  phaseEl.textContent = phaseLabel
}

async function run(zip: string, manual: boolean): Promise<void> {
  const token = ++runToken
  clearTimers()
  painter.clearSignature()
  setButtons({ redraw: false, download: false })
  errorNote('')
  if (manual) zipInput.disabled = true
  setStatus('Warming up the palette…')

  try {
    const place = await geocodeZip(zip)
    const weather = await fetchWeather(place)
    const model = buildSkyModel(weather, canvasDims().width, canvasDims().height)
    if (token !== runToken) return
    const paintLabel = model.precipitation === 'none' ? model.label : `${model.label} · ${model.precipitation}`
    const region = regionForState(place.state)
    const snap = FORCED
      ? FORCED.spec
      : snapSpec(
          {
            time: weather.time,
            sunrise: weather.sunrise,
            sunset: weather.sunset,
            precipitationType: weather.precipitationType,
            temperatureF: weather.temperatureF,
            dewF: weather.dewF,
            visibilityM: weather.visibilityM,
            cloudCover: weather.cloudCover,
          },
          region,
        )
    const displayTime = FORCED ? new Date() : weather.time
    const permIndex = snap ? permutationIndexFor(snap) : undefined
    const forcedSeed = sharedSeedFromUrl()
    const seed =
      forcedSeed ?? (snap && permIndex !== undefined ? seedFor(permIndex, 0) : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0)

    paintStartTime = performance.now()
    painter.start(model, seed, region)
    const job = painter.job
    const cabin = !!job?.trees?.some((tr) => tr.kind === 'cabin')
    ;(window as { __HLC_CABIN?: boolean }).__HLC_CABIN = cabin
    currentRun = { place, weather, displayTime }
    clearSnapLayer()
    updateUrl(place.zip)
    updateReadouts(place, weather, paintLabel, displayTime)

    setStatus(`Painting strokes over ${locationLabel(place)}…`)
    readyTimers.push(
      setTimeout(async () => {
        if (token !== runToken) return
        const dims = canvasDims()
        const sigSpec = buildSignatureSpec(place, displayTime)
        const sigCanvas = await bakeSignature(sigSpec, dims.width, dims.height)
        if (token !== runToken) return
        if (snap && permIndex !== undefined && job) {
          fadeToTwin(snap, seed, cabin, sigCanvas, dims, job, () => {
            if (token !== runToken) return
            setStatus(`Your sky is ready — over ${locationLabel(place)}.`)
            setButtons({ redraw: true, download: true })
          })
          return
        }
        painter.setSignature(sigCanvas)
        setStatus(`Your sky is ready — over ${locationLabel(place)}.`)
        setButtons({ redraw: true, download: true })
      }, PAINTING_TIME + 800),
    )
  } catch (err) {
    if (token !== runToken) return
    if (err instanceof ZipNotFoundError) {
      errorNote('We could not find that ZIP code.')
      setStatus('Try another ZIP — the sky is patient.')
    } else {
      errorNote('Weather is unavailable right now.')
      setStatus('The palette is cold for a moment — please try again.')
    }
    setButtons({ redraw: !!currentRun, download: !!currentRun })
  } finally {
    if (manual) zipInput.disabled = false
  }
}

function snapLayerEl(): HTMLDivElement {
  return document.getElementById('snap-layer') as HTMLDivElement
}

function clearSnapLayer(): void {
  stopPrecipAnimation()
  twinRevealed = false
  const layer = snapLayerEl()
  if (!layer) return
  layer.classList.remove('reveal')
  layer.innerHTML = ''
}

function startPrecipAnimation(job: Job, layer: HTMLDivElement, dims: { width: number; height: number }): void {
  stopPrecipAnimation()
  const cnv = document.createElement('canvas')
  cnv.className = 'precip-layer'
  cnv.width = dims.width
  cnv.height = dims.height
  layer.appendChild(cnv)
  const ctx = cnv.getContext('2d')
  if (!ctx) return
  let raf = 0
  const frame = (): void => {
    ctx.clearRect(0, 0, dims.width, dims.height)
    const elapsed = Math.max(0, performance.now() - paintStartTime)
    drawPrecipitation(ctx, job, dims.width, dims.height, elapsed)
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  precipAnimation = raf
}

function stopPrecipAnimation(): void {
  if (precipAnimation) {
    cancelAnimationFrame(precipAnimation)
    precipAnimation = 0
  }
}

function fadeToTwin(
  snap: BinSpec,
  seed: number,
  cabin: boolean,
  sigCanvas: HTMLCanvasElement,
  dims: { width: number; height: number },
  job: Job,
  onComplete: () => void,
): void {
  const layer = snapLayerEl()
  if (!layer) {
    onComplete()
    return
  }
  const stem = renderFileName(snap, seed, cabin).replace(/-(cabin|nocabin)\.png$/, '')
  const twinUrl = `/painted/${snap.region}/${stem}-painted.png`
  const img = new Image()
  img.addEventListener('load', () => {
    twinRevealed = true
    layer.appendChild(img)
    // precip animation keeps falling over the Qwen painting — rain/snow only
    if (job.model.precipitation === 'rain' || job.model.precipitation === 'snow') {
      startPrecipAnimation(job, layer, dims)
    }
    // force reflow, then reveal
    void layer.offsetWidth
    layer.classList.add('reveal')
    window.setTimeout(() => {
      // stop the live painting now that the rendition is fully visible beneath the precip
      painter.stop()
      const cnv = document.createElement('canvas')
      cnv.className = 'signature-layer'
      cnv.width = dims.width
      cnv.height = dims.height
      const ctx = cnv.getContext('2d')
      if (ctx) ctx.drawImage(sigCanvas, 0, 0, dims.width, dims.height)
      layer.appendChild(cnv)
      onComplete()
    }, 900)
  })
  img.addEventListener('error', () => {
    // twin not available (e.g. seed unseen by Qwen) — fall back to the canvas signature
    clearSnapLayer()
    painter.setSignature(sigCanvas)
    onComplete()
  })
  img.src = twinUrl
}

function pickRandomZip(): string {
  return RAND_ZIPS[Math.floor(Math.random() * RAND_ZIPS.length)]
}

function canvasDims(): { width: number; height: number } {
  const canvas = document.getElementById('painting') as HTMLCanvasElement | null
  const w = canvas?.clientWidth || window.innerWidth || 1280
  const h = canvas?.clientHeight || window.innerHeight || 800
  return { width: Math.round(w), height: Math.round(h) }
}

function signatureGeometry(): { bottomY: number; anchorRight: number; scale: number } {
  const canvas = document.getElementById('painting') as HTMLCanvasElement | null
  const dock = document.querySelector<HTMLElement>('.dock')
  if (!canvas || !dock) return { bottomY: 740, anchorRight: 1234, scale: 1 }
  const cr = canvas.getBoundingClientRect()
  const dr = dock.getBoundingClientRect()
  const scale = Math.max(0.45, Math.min(1, cr.width / 620))
  const cssTop = dr.top - cr.top
  return {
    bottomY: Math.max(240, Math.min(cssTop - 24, cr.height - 40)),
    anchorRight: cr.width - 40,
    scale,
  }
}

function buildSignatureSpec(place: PlaceResult, displayTime: Date): SignatureSpec {
  const geom = signatureGeometry()
  return { signature: SIGNATURE_TEXT, place: locationLabel(place), zip: place.zip, timeLabel: localStamp(displayTime, place.timezone), ...geom }
}

function filenameStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function downloadTwin(filename: string): Promise<boolean> {
  return new Promise((resolve) => {
    const layer = snapLayerEl()
    if (!layer || !twinRevealed) {
      resolve(false)
      return
    }
    const img = layer.querySelector('img')
    if (!img) {
      resolve(false)
      return
    }
    const { width, height } = canvasDims()
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const off = document.createElement('canvas')
    off.width = Math.round(width * dpr)
    off.height = Math.round(height * dpr)
    const ctx = off.getContext('2d')
    if (!ctx) {
      resolve(false)
      return
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.drawImage(img, 0, 0, width, height)
    const precip = layer.querySelector('.precip-layer')
    if (precip instanceof HTMLCanvasElement) {
      ctx.drawImage(precip, 0, 0, width, height)
    }
    const sig = layer.querySelector('.signature-layer')
    if (sig instanceof HTMLCanvasElement) {
      ctx.drawImage(sig, 0, 0, width, height)
    }
    off.toBlob((blob) => {
      if (!blob) {
        resolve(false)
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 3000)
      resolve(true)
    }, 'image/png')
  })
}

// --- wiring ---
const readoutToggle = document.querySelector('.readout-toggle') as HTMLButtonElement | null
const readout = document.getElementById('weather-readout') as HTMLElement | null
readoutToggle?.addEventListener('click', () => {
  if (!readout) return
  const open = !readout.classList.contains('open')
  readout.classList.toggle('open', open)
  readoutToggle.setAttribute('aria-expanded', String(open))
})

redrawBtn.addEventListener('click', () => {
  const zip = currentRun?.place.zip
  if (zip) run(zip, false)
})

form.addEventListener('submit', (e) => {
  e.preventDefault()
  const zip = zipInput.value.trim()
  if (!/^[0-9]{5}$/.test(zip)) {
    errorNote('Enter a 5-digit ZIP code.')
    zipInput.focus()
    return
  }
  run(zip, true)
})

downloadBtn.addEventListener('click', async () => {
  if (!currentRun) return
  const filename = `happy-little-cloud-${currentRun.place.zip}-${filenameStamp(currentRun.weather.time)}.png`
  try {
    if (await downloadTwin(filename)) return
    const job = painter.job
    if (!job) return
    const spec = buildSignatureSpec(currentRun.place, currentRun.displayTime)
    await downloadPainting(job, spec, filename, canvasDims())
  } catch {
    setStatus('Could not save this painting — please try again.')
  }
})

function sharedSeedFromUrl(): number | null {
  try {
    const s = new URLSearchParams(window.location.search).get('seed')
    if (s && /^[0-9]{1,10}$/.test(s)) return parseInt(s, 10) >>> 0
  } catch {
    // URL sharing is best-effort
  }
  return null
}

function sharedZipFromUrl(): string | null {
  try {
    const z = new URLSearchParams(window.location.search).get('z')
    return z && /^[0-9]{5}$/.test(z) ? z : null
  } catch {
    return null
  }
}

function updateUrl(zip: string): void {
  try {
    const params = new URLSearchParams(window.location.search)
    params.set('z', zip)
    window.history.replaceState(null, '', `?${params.toString()}`)
  } catch {
    // URL sharing is best-effort
  }
}

// boot
errorEl.textContent = ''
const sharedZip = sharedZipFromUrl()
run(FORCED ? FORCED.zip : (sharedZip ?? pickRandomZip()), false)
