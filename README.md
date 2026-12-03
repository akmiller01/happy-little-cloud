# happy-little-cloud

A website for painting artistic and meteorologically-accurate happy little clouds.

Land on the page and a fresh, unique skyscape is painted in your browser — built stroke by stroke from real weather data at a small US ZIP code. Repaint it to watch it draw again, choose another ZIP code, or download the finished painting as a PNG signed like an artist's work.

## How it works

1. **Pick a ZIP.** On load, the site chooses a random US ZIP code (from a curated list of cities and mountains across the country). A few options: New York, Chicago, Miami, San Francisco, Seattle, Phoenix, Denver, Las Vegas, Houston, Dallas, Minneapolis, Nashville, Portland, Philadelphia, Austin, Fargo, Grand Junction, Tucson.
2. **Look it up.** Open-Meteo resolves the ZIP code to coordinates and timezone, then fetches current weather (temperature, dew point, humidity, total/low/mid/high cloud cover, wind speed/direction, weather code, visibility, daylight/sunrise/sunset).
3. **Model the sky.** The physics-based model reads the temperature–dew-point spread (cloud base ≈ 125m per degree Celsius of spread), wind speed (cloud stretch and the slant of falling precipitation), temperature (sun and cloud-tint warmth), cloud cover (count and opacity), visibility (mist at the horizon), weather code + rain/snowfall (rain vs. snow falling, light vs. heavy) and elapsed time since sunrise/sunset (phase: dawn / sunrise / morning / midday / dusk / sunset / night). See `context/meteorology.md`.
4. **Paint it.** A seeded, deterministic generative painting fills the whole browser window, staged wave by wave so the sky is watched being painted: the sky blooms in, then stars and moon (or sun and warm ambient light), clouds (soft washes with cream-lit crests), the three-layer hillscape (distant peaks/rolling ridge → mid ridge → near ridge, region-specific silhouette, with snowcaps for mountains and pine silhouettes for forests), mist, a saturated meadow band at the base, paper grain + vignette, and — if it's raining or snowing — a short fade-in of animated streaks or drifting flakes under the signature. Every stroke is a seeded, deterministic wash; a little cabin with a lit window replaces one tree on the near ridge (45% chance). The share button copies a `?z=<ZIP>` link to the clipboard — reopening it repaints the same location — and the download bakes the full painting in the same dimensions as the screen.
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

## Renditions (painted images)

When the live painting finishes, the site crossfades to a pre-generated, hand-painted-style image of the exact same scene — downloaded from the public Hugging Face dataset [`alex-miller/painted-landscape-renditions`](https://huggingface.co/datasets/alex-miller/painted-landscape-renditions) (CC-BY-4.0). The dataset contains all 864 seeded variants, each as a two-image example (`input_image` = rendition, `output_image` = painted variant), plus a manifest for direct browsing — the site fetches individual painted images from there at paint time.

```python
from datasets import load_dataset

ds = load_dataset("alex-miller/painted-landscape-renditions", split="train")
# ds["input_image"]  — the procedural rendition
# ds["output_image"] — the painted variant, same seed and layout
```

The images themselves are **not committed to this repo** — `renditions/`, `painted/` and `backups/` are all gitignored. The site always degrades gracefully: if a rendition cannot be loaded, the live canvas painting with its signature takes over.

The local pipeline behind the dataset is:

```sh
node scripts/generate-renditions.mjs   # captures all 864 renditions + manifest
bash scripts/paint-renditions.sh        # paints each rendition (resume-safe)
```

One seed per permutation (432 total) at a default iPhone portrait viewport (390×844, override with `MOBILE_W`/`MOBILE_H`) — the site serves the mobile twins from the same dataset under `painted-mobile/` when the viewport is narrower than 600px:

```sh
MOBILE=1 node scripts/generate-renditions.mjs   # 432 mobile renditions
MOBILE=1 bash scripts/paint-renditions.sh        # 432 mobile painted variants
```

## File layout

```
index.html            Page skeleton — full-bleed canvas + overlay chrome
src/
  main.ts             App shell: state machine, controls, wiring
  weather.ts          Open-Meteo geocoding + current weather (zippopotam fallback)
  sky.ts              Physics-based sky model (phase, palettes, cloud base, wind, mist, precipitation)
  regions.ts          Region system: coastal/desert/mountains/plains/forest/highlands
  zipcodes.ts         Curated ZIP list for the random default
  rng.ts              Seeded PRNG (mulberry32) and Rng helper
  style.css           Full-screen layout + glass overlay chrome
  painting/
    brush.ts          Tapered brush-stroke primitives (dry edge / medium / wet core)
    clouds.ts         Cloud schedule: kinds, stroke fields, timeline
    engine.ts        Full-frame renderer (sky, sun/moon + bloom, stars, clouds, three-layer hills, trees/cabin, mist, meadow, grain + vignette, precipitation)
    painter.ts        Canvas class wrapping engine + rAF loop (respects reduced-motion)
    signature.ts      PNG download + the stroke-drawn, thin red brush signature
context/              Research notes (gitignored) — not part of the site or its code
docs/                 Built site, served by GitHub Pages
```

## The painting — why it looks like it

The technique is a wet-on-wet oil-painting approach: a loose, layered gradient, strokes laid down while the paint is wet, and a single gentle pass along the bottom edge of each cloud. Nothing is 3D; it is a staged, layered brush schedule on a 2D canvas. Clouds are broad, feathered washes with a cream-lit crest and cooler belly, three hill layers (distant peaks → mid ridge → near ridge) sit behind a mist band and a saturated foreground meadow with region-specific silhouettes (snow-capped peaks for mountains, conifer crests for forests, gentle dunes for desert), and a warm bloom radiates from the sun. The aesthetic goal is awe — the user watches the sky being painted before them.

The signature bakes the Caveat glyphs onto an offscreen canvas and draws them three times — a soft blurred wet-ink underlay, a crisp main pass, and a slightly offset re-draw at low alpha to give the ink a painted-out texture — rendered in a warm red.

The site never references or mentions the artist who inspired this technique. The style is reconstructed generically from the research. This site is a private, artistic homage; it does not reproduce anyone's copyrighted artwork.

## Design notes

- **Weather is the story.** Every painting encodes the real sky: phase (colors), temperature (sun warmth, cloud tint), dew-point spread (cloud base height and stratus vs. wispy vs. puffy kind), wind (stretch of the clouds and the slant of falling precipitation), visibility (mist), and cover (count and gray-out).
- **Region is the scenery.** Each state is mapped to one of six regions — coastal, desert, mountains, plains, forest, highlands — which sets the ridge shapes, tree style, the distant-layer silhouette, and how densely the scene is lit. Mountains get snow-capped peaks; forests get conifer crests; deserts stay low and dry.
- **A little life.** A cabin with a lit window sometimes replaces the tallest tree on the near ridge (45% chance), and if it's raining or snowing at the ZIP, animated streaks or drifting flakes appear once the painting is complete.
- **Seeded determinism.** Each run gets a fresh seed; the same frame is re-rendered consistently, and redraws are new paintings.
- **Shareable URLs.** The share button copies a `?z=<ZIP>` link; reopening it repaints the same location. The ZIP is never written into the URL by the site itself — refreshing just loads a new random ZIP, so the share button is the one way to pin a location.
- **No tracking.** Nothing is stored; the only state is in memory. Downloads run locally, in your browser.

## License

Unlicensed / private.
