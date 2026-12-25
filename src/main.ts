import './style.css'
import { geocodeZip, fetchWeather, reverseGeocodeZip, ZipNotFoundError, type PlaceResult, type CurrentWeather } from './weather'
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
  syntheticWeatherFor,
  type BinSpec,
} from './bins'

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
const shareBtn = document.getElementById('btn-share') as HTMLButtonElement
const locateBtn = document.getElementById('btn-locate') as HTMLButtonElement
const announceEl = document.getElementById('sr-announce') as HTMLElement
const toastEl = document.getElementById('toast') as HTMLElement
const form = document.getElementById('zip-form') as HTMLFormElement
const zipInput = document.getElementById('zip-input') as HTMLInputElement

const painter = new Painter(canvas)

let paintStartTime = 0
let precipAnimation = 0
let twinRevealed = false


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

function setButtons(enabled: { redraw?: boolean; download?: boolean; share?: boolean }): void {
  if (enabled.redraw !== undefined) redrawBtn.disabled = !enabled.redraw
  if (enabled.download !== undefined) downloadBtn.disabled = !enabled.download
  if (enabled.share !== undefined) shareBtn.disabled = !enabled.share
}

function announce(message: string): void {
  if (!announceEl) return
  announceEl.textContent = ''
  setTimeout(() => {
    announceEl.textContent = message
  }, 60)
}

let toastTimer = 0
function showToast(text: string): void {
  if (!toastEl) return
  toastEl.textContent = text
  toastEl.classList.add('show')
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400)
}

function imageDescription(spec: BinSpec): string {
  return `a ${spec.region} ${spec.timeBin} sky — ${spec.weather}, ${spec.tempBin}, ${spec.coverBin}`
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
  setButtons({ redraw: false, download: false, share: false })
  errorNote('')
  if (manual) zipInput.disabled = true
  setStatus('Warming up the palette…')
  announce('Warming up the palette.')

  try {
    const place = await geocodeZip(zip)
    const weather = await fetchWeather(place)
    const region = regionForState(place.state)
    const snap = snapSpec(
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
    const synthetic = syntheticWeatherFor(snap, place.timezone)
    const dims = canvasDims()
    const model = buildSkyModel(synthetic, dims.width, dims.height)
    if (token !== runToken) return
    announce(`Painting ${imageDescription(snap)}.`)
    const paintLabel = model.precipitation === 'none' ? model.label : `${model.label} · ${model.precipitation}`
    const displayTime = weather.time
    const permIndex = snap ? permutationIndexFor(snap) : undefined
    const sharedSeed = sharedSeedFromUrl()
    const seed =
      sharedSeed ?? (snap && permIndex !== undefined ? seedFor(permIndex, 0) : (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0)

    paintStartTime = performance.now()
    painter.start(model, seed, region)
    const job = painter.job
    const cabin = !!job?.trees?.some((tr) => tr.kind === 'cabin')
    ;(window as { __HLC_CABIN?: boolean }).__HLC_CABIN = cabin
    currentRun = { place, weather, displayTime }
    // Start fetching the painted twin now so the fade can begin as soon as the
    // animation finishes, instead of waiting on the network at reveal time.
    const twinImage =
      snap && permIndex !== undefined && job ? preloadTwinImage(snap, seed, cabin) : null
    clearSnapLayer()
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
            announce(`Your sky is ready — ${imageDescription(snap)}.`)
            setButtons({ redraw: true, download: true, share: true })
          }, twinImage ?? undefined)
          return
        }
        painter.setSignature(sigCanvas)
        setStatus(`Your sky is ready — over ${locationLabel(place)}.`)
        announce(`Your sky is ready — ${snap ? imageDescription(snap) : 'the sky'}.`)
        setButtons({ redraw: true, download: true, share: true })
      }, PAINTING_TIME + 250),
    )
  } catch (err) {
    if (token !== runToken) return
    if (err instanceof ZipNotFoundError) {
      errorNote('We could not find that ZIP code.')
      setStatus('Try another ZIP — the sky is patient.')
      announce('We could not find that ZIP code.')
    } else {
      errorNote('Weather is unavailable right now.')
      setStatus('The palette is cold for a moment — please try again.')
      announce('Weather is unavailable right now.')
    }
    setButtons({ redraw: !!currentRun, download: !!currentRun, share: !!currentRun })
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

const TWIN_BASE_URL = 'https://huggingface.co/datasets/alex-miller/painted-landscape-renditions-v2/resolve/main/'

function mobileLayout(): boolean {
  return window.innerWidth < 600
}

function twinUrlFor(snap: BinSpec, seed: number, cabin: boolean): string {
  const stem = renderFileName(snap, seed, cabin).replace(/-(cabin|nocabin)\.png$/, '')
  return `${TWIN_BASE_URL}${mobileLayout() ? 'painted-mobile' : 'painted'}/${snap.region}/${stem}-painted.png`
}

function preloadTwinImage(snap: BinSpec, seed: number, cabin: boolean): HTMLImageElement {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = twinUrlFor(snap, seed, cabin)
  return img
}

function fadeToTwin(
  snap: BinSpec,
  seed: number,
  cabin: boolean,
  sigCanvas: HTMLCanvasElement,
  dims: { width: number; height: number },
  job: Job,
  onComplete: () => void,
  preloaded?: HTMLImageElement,
): void {
  const layer = snapLayerEl()
  if (!layer) {
    onComplete()
    return
  }
  const img = preloaded ?? new Image()
  if (!preloaded) img.crossOrigin = 'anonymous'
  const reveal = (): void => {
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
    }, 500)
  }
  const fail = (): void => {
    // twin not available (e.g. seed unseen by Qwen) — fall back to the canvas signature
    clearSnapLayer()
    painter.setSignature(sigCanvas)
    onComplete()
  }
  if (img.complete) {
    if (img.naturalWidth > 0) reveal()
    else fail()
    return
  }
  img.addEventListener('load', reveal, { once: true })
  img.addEventListener('error', fail, { once: true })
  if (!preloaded) img.src = twinUrlFor(snap, seed, cabin)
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
    try {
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
    } catch {
      // canvas tainted by a cross-origin image (no CORS headers) — caller falls back
      resolve(false)
      return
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

// --- share / locate ---
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to legacy copy
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

shareBtn.addEventListener('click', async () => {
  const zip = currentRun?.place.zip
  if (!zip) return
  const url = `https://happy-little.cloud?z=${zip}`
  const ok = await copyText(url)
  showToast(ok ? 'Link copied to clipboard' : 'Could not copy the link')
  announce(ok ? 'Link copied to clipboard.' : 'Could not copy the link.')
})

locateBtn.addEventListener('click', () => {
  if (zipInput.disabled) {
    announce('Wait for the current painting to finish.')
    return
  }
  if (!navigator.geolocation) {
    errorNote('Geolocation is unavailable in this browser.')
    announce('Geolocation is unavailable in this browser.')
    return
  }
  locateBtn.disabled = true
  announce('Getting your location.')
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      locateBtn.disabled = false
      try {
        const zip = await reverseGeocodeZip(pos.coords.latitude, pos.coords.longitude)
        if (zip) {
          zipInput.value = zip
          showToast(`ZIP ${zip} pre-filled`)
          announce(`Pre-filled your ZIP code: ${zip}.`)
          run(zip, true)
        } else {
          errorNote('Could not find a US ZIP for your current location.')
          announce('Could not find a US ZIP for your current location.')
        }
      } catch {
        errorNote('Location could not be resolved to a ZIP code.')
        announce('Location could not be resolved to a ZIP code.')
      }
    },
    (err) => {
      locateBtn.disabled = false
      const denied = err.code === err.PERMISSION_DENIED
      const msg = denied
        ? 'Location access was denied — enter your ZIP code instead.'
        : 'Could not get your location — enter your ZIP code instead.'
      errorNote(msg)
      announce(msg)
    },
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
  )
})

// boot
errorEl.textContent = ''
const sharedZip = sharedZipFromUrl()
run(sharedZip ?? pickRandomZip(), false)
