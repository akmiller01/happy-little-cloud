# happy-little-cloud

A website for painting artistic and meteorologically-accurate happy little clouds.

Land on the page and a fresh, unique skyscape is painted in your browser — built stroke by stroke from real weather data at a small US ZIP code. Repaint it to watch it draw again, choose another ZIP code, or download the finished painting as a PNG signed like an artist's work.

## How it works

1. **Pick a ZIP.** On load, the site chooses a random US ZIP code (from a curated list of cities and mountains across the country). A few options: New York, Chicago, Miami, San Francisco, Seattle, Phoenix, Denver, Las Vegas, Houston, Dallas, Minneapolis, Nashville, Portland, Philadelphia, Austin, Fargo, Grand Junction, Tucson.
2. **Look it up.** Open-Meteo resolves the ZIP code to coordinates and timezone, then fetches current weather (temperature, dew point, humidity, total/low/mid/high cloud cover, wind speed/direction, weather code, visibility, daylight/sunrise/sunset).
3. **Model the sky.** The physics-based model reads the temperature–dew-point spread (cloud base ≈ 125m per degree Celsius of spread), wind speed (cloud stretch), temperature (sun and cloud-tint warmth), cloud cover (count and opacity), visibility (mist at the horizon) and elapsed time since sunrise/sunset (phase: dawn / sunrise / morning / midday / dusk / sunset / night). See `context/meteorology.md`.
4. **Paint it.** A seeded, deterministic generative painting fills the whole browser window: wet-style loose gradient with criss-cross brush streaks, a sun or moon on its arc, dark shadow cloud silhouettes (broad, feathered brush strokes), thick bright highlight strokes along the ridge, a horizon-tinted blending pass that bleeds the cloud base into the sky, a light upward "fluff" pass, rolling hills with pines, an optional horizon mist, and procedural paper grain + vignette. Every mark is drawn as tapered, jittered brush strokes (a polyline with variable width, painted as 2–3 widths for a dry edge, medium stroke and wet core), scheduled on an ~13-second timeline so the sky appears as it is painted.
5. **Download.** "Save as PNG" renders the full painting onto an offscreen canvas and paints onto it in thin, red, brush-like script: the artist-signature-style line `happy-little.cloud`, your ZIP code and the timestamp in the bottom-right corner.

## Development

```sh
npm install       # install dependencies (vite + typescript)
npm run dev       # local dev server (hot reload)
npm run build     # typecheck + build into ./docs (for GitHub Pages)
npm run preview   # serve the built site locally
npm run typecheck # tsc --noEmit
```

Vite 8 + TypeScript, no framework, no runtime dependencies. Modern, minimal, easy to read.

## Deployment (GitHub Pages)

The site deploys from the `./docs` folder of this repository.

- Build with `npm run build`.
- Commit the built output together with the source. GitHub Pages (Settings → Pages → deploy from branch → `main` / `docs`) will serve it.
- `docs/CNAME` (`happy-little.cloud`) is committed and intentionally preserved by the build.

## File layout

```
index.html            Page skeleton — full-bleed canvas + overlay chrome
src/
  main.ts             App shell: state machine, controls, wiring
  weather.ts          Open-Meteo geocoding + current weather (zippopotam fallback)
  sky.ts              Physics-based sky model (phase, palettes, cloud base, wind, mist)
  zipcodes.ts         Curated ZIP list for the random default
  rng.ts              Seeded PRNG (mulberry32) and Rng helper
  style.css           Full-screen layout + glass overlay chrome
  painting/
    brush.ts          Tapered brush-stroke primitives (dry edge / medium / wet core)
    clouds.ts         Cloud schedule: kinds, stroke fields, timeline
    engine.ts         Full-frame renderer (clear + sky, sun/moon, stars, clouds, hills, grain, vignette)
    painter.ts        Canvas class wrapping engine + rAF loop (respects reduced-motion)
    signature.ts      PNG download + the stroke-drawn, thin red brush signature
context/              Research notes (gitignored) — not part of the site or its code
docs/                 Built site, served by GitHub Pages
```

## The painting — why it looks like it

The technique is a wet-on-wet oil-painting approach: a loose gradient, strokes laid down while the paint is wet, then a single, gentle pass along the bottom edge of each cloud, and a final lifting pass. Nothing is 3D; it is a staged, layered brush schedule on a 2D canvas. Every cloud is composed of tapered, feathered strokes (a ridge of tight upward strokes, broad base strokes, a horizon-bleed blending pass, and thin "fluff" strokes) — the same visual language you get from real brushwork, not composited shapes. The aesthetic goal is awe — the user watched the sky being painted before them.

The signature bakes a white glyph shape of the text and draws thousands of tiny feathered strokes along it — a hand-signed thin-red-brush effect, not a font.

The site never references or mentions the artist who inspired this technique. The style is reconstructed generically from the research. This site is a private, artistic homage; it does not reproduce anyone's copyrighted artwork.

## Design notes

- **Weather is the story.** Every painting encodes the real sky: phase (colors), temperature (sun warmth, cloud tint), dew-point spread (cloud base height and stratus vs. wispy vs. puffy kind), wind (stretch of the clouds), visibility (mist), and cover (count and gray-out).
- **Seeded determinism.** Each run gets a fresh seed; the same frame is re-rendered consistently, and redraws are new paintings.
- **No tracking.** Nothing is stored; the only state is in memory. Downloads run locally, in your browser.

## License

Unlicensed / private.
