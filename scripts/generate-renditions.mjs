import { chromium } from 'playwright-core';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const REPO = '/home/alex/git/happy-little-cloud';
const OUT_DIR = REPO + '/renditions';
const LIMIT = Number(process.env.JOBS || 400);
const CONCURRENCY = Number(process.env.CONCURRENCY || 4);

const TIMES = [
  { key: 'dawn',    time: '2026-11-29T07:10', sunrise: '2026-11-29T07:20', sunset: '2026-11-29T17:05' },
  { key: 'morning', time: '2026-11-29T09:00', sunrise: '2026-11-29T07:20', sunset: '2026-11-29T17:05' },
  { key: 'midday',  time: '2026-11-29T12:30', sunrise: '2026-11-29T07:20', sunset: '2026-11-29T17:05' },
  { key: 'sunset',  time: '2026-11-29T16:40', sunrise: '2026-11-29T07:20', sunset: '2026-11-29T17:05' },
  { key: 'night',   time: '2026-11-29T22:30', sunrise: '2026-11-29T07:20', sunset: '2026-11-29T17:05' },
];

const CONDITIONS = [
  { key: 'clear',    cloudCover: 15, dewSpread: 11, vis: 19000, code: 1,  rain: 0,    snowfall: 0,    precip: 0,    wind: 9 },
  { key: 'overcast', cloudCover: 85, dewSpread: 4,  vis: 9000,  code: 3,  rain: 0,    snowfall: 0,    precip: 0,    wind: 16 },
  { key: 'fog',      cloudCover: 95, dewSpread: 2,  vis: 2200,  code: 45, rain: 0,    snowfall: 0,    precip: 0,    wind: 5 },
  { key: 'rain',     cloudCover: 90, dewSpread: 6,  vis: 4500,  code: 63, rain: 0.22, snowfall: 0,    precip: 0.22, wind: 20 },
  { key: 'snow',     cloudCover: 82, dewSpread: 5,  vis: 3400,  code: 75, rain: 0,    snowfall: 0.14, precip: 0.22, wind: 14 },
];

const ZIPs = {
  coastal:    [ { zip: '94110', city: 'San Francisco', state: 'California' },
                { zip: '33101', city: 'Miami', state: 'Florida' },
                { zip: '20737', city: 'Riverdale', state: 'Maryland' } ],
  desert:     [ { zip: '85001', city: 'Phoenix', state: 'Arizona' },
                { zip: '89101', city: 'Las Vegas', state: 'Nevada' },
                { zip: '85201', city: 'Tucson', state: 'Arizona' } ],
  mountains:  [ { zip: '98109', city: 'Seattle', state: 'Washington' },
                { zip: '97210', city: 'Portland', state: 'Oregon' },
                { zip: '80202', city: 'Denver', state: 'Colorado' },
                { zip: '28804', city: 'Grand Junction', state: 'Colorado' } ],
  plains:     [ { zip: '60601', city: 'Chicago', state: 'Illinois' },
                { zip: '75201', city: 'Dallas', state: 'Texas' },
                { zip: '55401', city: 'Minneapolis', state: 'Minnesota' },
                { zip: '58102', city: 'Fargo', state: 'North Dakota' } ],
  forest:     [ { zip: '10001', city: 'New York', state: 'New York' },
                { zip: '19101', city: 'Philadelphia', state: 'Pennsylvania' },
                { zip: '02108', city: 'Boston', state: 'Massachusetts' } ],
  highlands:  [ { zip: '37203', city: 'Nashville', state: 'Tennessee' },
                { zip: '40202', city: 'Lexington', state: 'Kentucky' },
                { zip: '28015', city: 'Asheville', state: 'North Carolina' } ],
};

const REGION_NAMES = ['coastal', 'desert', 'mountains', 'plains', 'forest', 'highlands'];

const NIGHT_PHASES = [0.05, 0.25, 0.50, 0.75, 0.92];
const regionNightCount = Object.fromEntries(REGION_NAMES.map((r) => [r, 0]));

function build(i) {
  // region-first enumeration: j = i within region, guarantees distinct (time, cond, zip) filenames
  const region = REGION_NAMES[Math.floor(i / 67)];
  const j = i % 67;
  const cityIndex = j % ZIPs[region].length;
  const timeIdx = j % 5;
  const condIdx = Math.floor(j / 5) % 5;
  const place = ZIPs[region][cityIndex];
  const timeKey = TIMES[timeIdx].key;
  let phase = null;
  if (timeKey === 'night') {
    phase = NIGHT_PHASES[regionNightCount[region] % NIGHT_PHASES.length];
    regionNightCount[region] += 1;
  }
  return {
    region, timeKey, time: TIMES[timeIdx],
    condKey: CONDITIONS[condIdx].key, cond: CONDITIONS[condIdx], place,
    temperature: 40 + (i % 19),
    phase,
  };
}

const INIT_SCRIPT = `
  (function () {
    const sc = new URLSearchParams(window.location.search).get('sc');
    if (!sc) return;
    const s = JSON.parse(decodeURIComponent(sc));
    const { city, state, time, sunrise, sunset, temp, cond, phase } = s;
    const current = {
      time, temperature_2m: temp, relative_humidity_2m: 62,
      dew_point_2m: Math.max(0, temp - cond.dewSpread),
      cloud_cover: cond.cloudCover, cloud_cover_low: Math.max(15, cond.cloudCover - 10),
      cloud_cover_mid: null, cloud_cover_high: cond.cloudCover >= 70 ? 15 : 30,
      wind_speed_10m: cond.wind, wind_direction_10m: 215, weather_code: cond.code,
      is_day: 1, precipitation: cond.precip, rain: cond.rain, snowfall: cond.snowfall,
      visibility: cond.vis,
    };
    const body = {
      current,
      daily: { time: [current.time.slice(0, 10)], sunrise: [sunrise], sunset: [sunset], moon_phase: [phase ?? 0.42] },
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

async function launchBrowser() {
  return await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox'] });
}

async function freshPages(browser) {
  const pages = [];
  for (let i = 0; i < CONCURRENCY; i++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(INIT_SCRIPT);
    pages.push(page);
  }
  return pages;
}

function filenameFor(sc) {
  const prefix = `${sc.timeKey}-${sc.condKey}-${sc.place.zip}`;
  if (sc.phase == null) return `${prefix}-`;
  const pct = String(Math.round(sc.phase * 100)).padStart(2, '0');
  return `${prefix}-${pct}-`;
}

async function captureOne(page, scenario) {
  const scenarioEncoded = encodeURIComponent(JSON.stringify({
    city: scenario.place.city, state: scenario.place.state,
    time: scenario.time.time, sunrise: scenario.time.sunrise, sunset: scenario.time.sunset,
    temp: scenario.temperature,
    cond: scenario.cond,
    phase: scenario.phase,
  }));
  const url = `http://127.0.0.1:4173/?z=${scenario.place.zip}&sc=${scenarioEncoded}`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(8600);
  const cabin = await page.evaluate(() => !!(window.__HLC_CABIN));
  const dataUrl = await page.evaluate(() => document.getElementById('painting')?.toDataURL('image/png'));
  if (!dataUrl) throw new Error('canvas missing');
  const outDir = join(OUT_DIR, scenario.region);
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `${filenameFor(scenario)}${cabin ? 'cabin' : 'nocabin'}.png`);
  writeFileSync(outPath, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return { outPath, cabin };
}

async function main() {
  const total = Math.min(LIMIT, 400);
  const scenarios = Array.from({ length: total }, (_, i) => build(i));
  // resume support: skip files that already exist
  const pending = scenarios.filter((sc) => {
    const outDir = join(OUT_DIR, sc.region);
    const cabinName = filenameFor(sc) + 'cabin.png';
    const nocabinName = filenameFor(sc) + 'nocabin.png';
    return !existsSync(join(outDir, cabinName)) && !existsSync(join(outDir, nocabinName));
  });
  console.log(`pending: ${pending.length} (total requested: ${total}, already done: ${total - pending.length})`);

  let browser = await launchBrowser();
  let pages = await freshPages(browser);

  const failures = [];
  const queue = [...pending];
  const workers = Array.from({ length: CONCURRENCY }, async (_, w) => {
    for (;;) {
      const sc = queue.shift();
      if (!sc) return;
      try {
        await captureOne(pages[w], sc);
      } catch (err) {
        failures.push({ sc, err: String(err) });
        // browser may have died — relaunch
        try { await browser.close(); } catch {}
        browser = await launchBrowser();
        for (const p of pages) { try { await p.close(); } catch {} }
        pages = await freshPages(browser);
        queue.unshift(sc); // retry this item with a fresh worker page
      }
      const done = pending.length - queue.length;
      if (done % 25 === 0 && done > 0) console.log(`[${done}/${pending.length}] failed=${failures.length}`);
    }
  });

  await Promise.all(workers);
  console.log(`done: ok=${pending.length - failures.length} failed=${failures.length}`);
  for (const f of failures) {
    console.log(`FAILED: ${f.sc.region} ${f.sc.timeKey} ${f.sc.condKey} ${f.sc.place.zip} — ${f.err}`);
  }
  try { await browser.close(); } catch {}
}

main().catch((e) => { console.error(e); process.exit(1); });
