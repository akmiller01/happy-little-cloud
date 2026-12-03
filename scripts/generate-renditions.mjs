import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  permutations,
  seedFor,
  buildBinWeather,
  renderFileName,
  STATE_PER_REGION,
  SEED_INDEX_COUNT,
} from '../src/bins.ts';

const REPO = new URL('..', import.meta.url).pathname;
const MOBILE = !!process.env.MOBILE;
const MOBILE_VIEWPORT = {
  width: Number(process.env.MOBILE_W || 390),
  height: Number(process.env.MOBILE_H || 844),
};
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const VIEWPORT = MOBILE ? MOBILE_VIEWPORT : DESKTOP_VIEWPORT;
const OUT_DIR = join(REPO, MOBILE ? 'renditions-mobile' : 'renditions');
const MANIFEST = join(OUT_DIR, 'manifest.json');
const IMAGE_PREFIX = MOBILE ? 'renditions-mobile' : 'renditions';
const PAINTED_PREFIX = MOBILE ? 'painted-mobile' : 'painted';
const SEED_INDEXES = MOBILE ? [0] : [0, 1];
const LIMIT = Number(process.env.LIMIT || 0) || Infinity;
const CONCURRENCY = Number(process.env.CONCURRENCY || 4);
const CAPTURE_TIMEOUT_MS = 10000;

const INIT_SCRIPT = `
  (function () {
    const sc = new URLSearchParams(window.location.search).get('sc');
    if (!sc) return;
    const s = JSON.parse(decodeURIComponent(sc));
    const { city, state, weather } = s;
    const w = weather;
    const current = {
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
    };
    const body = {
      current,
      daily: {
        time: [w.time.slice(0, 10)],
        sunrise: [w.sunrise],
        sunset: [w.sunset],
        moon_phase: [w.moonPhase],
      },
    };
    window.fetch = async (input) => {
      const u = typeof input === 'string' ? input : input.url;
      const headers = { 'Content-Type': 'application/json' };
      if (u.includes('geocoding-api.open-meteo.com')) {
        return new Response(JSON.stringify({
          results: [{ name: city, admin1: state, latitude: 40.0, longitude: -105.0, timezone: 'UTC', elevation: 500 }],
        }), { status: 200, headers });
      }
      if (u.includes('api.open-meteo.com/v1/forecast')) {
        return new Response(JSON.stringify(body), { status: 200, headers });
      }
      return new Response('{}', { status: 404, headers });
    };
  })();
`;

function fileNameFor(spec, seed, cabin) {
  return renderFileName(spec, seed, cabin);
}

function parseFileName(name) {
  const m = name.match(/^(night|golden|day)-(clear|fog|rain|snow)-(cold|warm)-(light|mid|heavy)-seed(\d+)-(cabin|nocabin)\.png$/);
  if (!m) return null;
  return {
    timeBin: m[1],
    weather: m[2],
    tempBin: m[3],
    coverBin: m[4],
    seed: parseInt(m[5], 10),
    cabin: m[6] === 'cabin',
  };
}

function scanExisting() {
  const found = [];
  for (const entry of readdirSync(OUT_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const region = entry.name;
    for (const file of readdirSync(join(OUT_DIR, region))) {
      if (!file.endsWith('.png')) continue;
      const parsed = parseFileName(file);
      if (!parsed) continue;
      const spec = { region, timeBin: parsed.timeBin, weather: parsed.weather, tempBin: parsed.tempBin, coverBin: parsed.coverBin };
      const weather = buildBinWeather(spec);
      const seedIndex = (Number(parsed.seed) - 1_000_000) % SEED_INDEX_COUNT;
      const stem = file.replace(/-(cabin|nocabin)\.png$/, '');
      const paintedImage = `${PAINTED_PREFIX}/${region}/${stem}-painted.png`;
      // seed = 1_000_000 + specIndex * 2 + seedIndex -> specIndex is not stored in filename,
      // so manifest leaves it out; image is keyed by filename/seed instead.
      found.push({
        image: `${IMAGE_PREFIX}/${region}/${file}`,
        paintedImage,
        seed: parsed.seed,
        seedIndex,
        cabin: parsed.cabin,
        region,
        timeBin: parsed.timeBin,
        weather: parsed.weather,
        tempBin: parsed.tempBin,
        coverBin: parsed.coverBin,
        moonPhase: 0.5,
        weatherConditions: weather,
      });
    }
  }
  return found;
}

function writeManifest() {
  const images = scanExisting().sort((a, b) => a.image.localeCompare(b.image));
  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    bins: {
      regions: 6,
      timeBins: ['night', 'golden', 'day'],
      weatherBins: ['clear', 'fog', 'rain', 'snow'],
      tempBins: ['cold', 'warm'],
      coverBins: ['light', 'mid', 'heavy'],
      moonPhase: 'full',
      seedsPerPermutation: SEED_INDEXES.length,
      permutations: permutations().length,
      imagesPerPermutation: SEED_INDEXES.length,
      totalImages: permutations().length * SEED_INDEXES.length,
      mobile: MOBILE,
      viewport: VIEWPORT,
    },
    images,
  };
  writeFileSync(MANIFEST, JSON.stringify(payload, null, 2));
  return images.length;
}

function jobs() {
  const perms = permutations();
  const list = [];
  for (const { index, spec } of perms) {
    for (const seedIndex of SEED_INDEXES) {
      list.push({ permutationIndex: index, spec, seedIndex, seed: seedFor(index, seedIndex) });
    }
  }
  return list;
}

const FILTERS = {
  region: process.env.REGION || null,
  timeBin: process.env.TIME_BIN || null,
  weather: process.env.WEATHER || null,
  tempBin: process.env.TEMP_BIN || null,
  coverBin: process.env.COVER_BIN || null,
};

function passesFilters(spec) {
  for (const [key, value] of Object.entries(FILTERS)) {
    if (value && spec[key] !== value) return false;
  }
  return true;
}

function pendingJobs() {
  // cabin is RNG, so either cabin/nocabin variant of the same seed counts as done
  const pending = jobs().filter((job) => {
    if (!passesFilters(job.spec)) return false;
    const regionDir = join(OUT_DIR, job.spec.region);
    for (const cabin of [true, false]) {
      if (existsSync(join(regionDir, fileNameFor(job.spec, job.seed, cabin)))) return false;
    }
    return true;
  });
  return pending.slice(0, LIMIT);
}

function scPayload(spec, seed) {
  const weather = buildBinWeather(spec);
  return {
    city: 'Nowhere',
    state: STATE_PER_REGION[spec.region],
    region: spec.region,
    weather,
  };
}

async function launchBrowser() {
  return await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox'] });
}

async function freshPages(browser) {
  const pages = [];
  for (let i = 0; i < CONCURRENCY; i++) {
    const page = await browser.newPage({ viewport: VIEWPORT });
    await page.addInitScript(INIT_SCRIPT);
    pages.push(page);
  }
  return pages;
}

async function captureOne(page, job) {
  const sc = encodeURIComponent(JSON.stringify(scPayload(job.spec, job.seed)));
  const url = `http://127.0.0.1:4173/?z=00000&sc=${sc}&seed=${job.seed}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(8600);
  const cabin = await page.evaluate(() => !!(window.__HLC_CABIN));
  const dataUrl = await page.evaluate(() => document.getElementById('painting')?.toDataURL('image/png'));
  if (!dataUrl) throw new Error('canvas missing');
  const outDir = join(OUT_DIR, job.spec.region);
  mkdirSync(outDir, { recursive: true });
  const name = fileNameFor(job.spec, job.seed, cabin);
  const outPath = join(outDir, name);
  writeFileSync(outPath, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return { outPath, cabin, name };
}

async function main() {
  const allJobs = pendingJobs();
  const total = jobs().length;
  console.log(`filters: ${JSON.stringify(FILTERS)}`)
  console.log(`total per-seed captures: ${total}, pending: ${allJobs.length}`);

  let browser = await launchBrowser();
  let pages = await freshPages(browser);

  const failures = [];
  const queue = [...allJobs];
  const workers = Array.from({ length: CONCURRENCY }, async (_, w) => {
    for (;;) {
      const job = queue.shift();
      if (!job) return;
      try {
        await captureOne(pages[w], job);
      } catch (err) {
        failures.push({ job, err: String(err) });
        try { await browser.close(); } catch {}
        browser = await launchBrowser();
        for (const p of pages) { try { await p.close(); } catch {} }
        pages = await freshPages(browser);
        queue.unshift(job);
      }
      const done = allJobs.length - queue.length;
      if (done % 25 === 0 && done > 0) console.log(`[${done}/${allJobs.length}] failed=${failures.length}`);
    }
  });

  await Promise.all(workers);
  const images = writeManifest();
  console.log(`done: ok=${allJobs.length - failures.length} failed=${failures.length} manifest=${images} images`);
  for (const f of failures) {
    console.log(`FAILED: ${f.job.spec.region} ${f.job.spec.timeBin} ${f.job.spec.weather} ${f.job.spec.tempBin} ${f.job.spec.coverBin} seed${f.job.seed} — ${f.err}`);
  }
  try { await browser.close(); } catch {}
}

main().catch((e) => { console.error(e); process.exit(1); });
