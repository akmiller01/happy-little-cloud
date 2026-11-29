import './style.css'
import { geocodeZip, fetchWeather, ZipNotFoundError, type PlaceResult, type CurrentWeather } from './weather'
import { buildSkyModel } from './sky'
import { regionForState } from './regions'
import { Painter, PAINTING_TIME } from './painting/painter'
import { downloadPainting, bakeSignature, type SignatureSpec } from './painting/signature'
import { RAND_ZIPS } from './zipcodes'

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

interface RunState {
  place: PlaceResult
  weather: CurrentWeather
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

function formatClock(d: Date): string {
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function formatStamp(d: Date): string {
  const date = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return `${date} · ${time}`
}

function formatDeg(f: number): string {
  return `${Math.round(f)}°F`
}

function locationLabel(place: PlaceResult): string {
  if (!place.state || place.state === place.city) return place.city
  return `${place.city}, ${place.state}`
}

function updateReadouts(place: PlaceResult, weather: CurrentWeather, phaseLabel: string): void {
  locationEl.textContent = `${locationLabel(place)} · ${place.zip}`
  timeEl.textContent = formatClock(weather.time)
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

    const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0
    painter.start(model, seed, regionForState(place.state))
    const job = painter.job
    ;(window as { __HLC_CABIN?: boolean }).__HLC_CABIN = !!job?.trees?.some((tr) => tr.kind === 'cabin')
    currentRun = { place, weather }
    updateUrl(place.zip)
    updateReadouts(place, weather, paintLabel)

    setStatus(`Brushing strokes over ${locationLabel(place)}…`)
    readyTimers.push(
      setTimeout(async () => {
        if (token !== runToken) return
        try {
          const spec = buildSignatureSpec(place, weather)
          const sigCanvas = await bakeSignature(spec, canvasDims().width, canvasDims().height)
          if (token !== runToken) return
          painter.setSignature(sigCanvas)
        } catch {
          // signature is decorative — the painting still counts as complete
        }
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

function buildSignatureSpec(place: PlaceResult, weather: CurrentWeather): SignatureSpec {
  const geom = signatureGeometry()
  return { signature: SIGNATURE_TEXT, place: locationLabel(place), zip: place.zip, timeLabel: formatStamp(weather.time), ...geom }
}

function filenameStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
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
  const job = painter.job
  if (!currentRun || !job) return
  const filename = `happy-little-cloud-${currentRun.place.zip}-${filenameStamp(currentRun.weather.time)}.png`
  try {
    const spec = buildSignatureSpec(currentRun.place, currentRun.weather)
    await downloadPainting(job, spec, filename, canvasDims())
  } catch {
    setStatus('Could not save this painting — please try again.')
  }
})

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
run(sharedZip ?? pickRandomZip(), false)
