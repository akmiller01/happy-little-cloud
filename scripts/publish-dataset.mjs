#!/usr/bin/env node
// Stages the desktop + mobile rendition sets and uploads them to a public
// Hugging Face dataset. Run this once the mobile painter has finished.
//
// Usage:
//   node scripts/publish-dataset.mjs   # prints the plan, uploads nothing
//   node scripts/publish-dataset.mjs --yes    # actually create + upload
//   node scripts/publish-dataset.mjs --name <repo-name> [--namespace <ns>] --yes
//   node scripts/publish-dataset.mjs --allow-partial --yes   # tolerate partial mobile set
//
// Exits non-zero if the sets are incomplete (override with --allow-partial).

import { execFileSync } from 'node:child_process'
import {
  existsSync, readdirSync, readFileSync, mkdirSync, linkSync, cpSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { join, resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const argv = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`)
  if (i === -1) return fallback
  const next = argv[i + 1]
  return next && !next.startsWith('--') ? next : true
}
const hasFlag = (name) => argv.includes(`--${name}`)

const NAMESPACE = flag('namespace', 'alex-miller')
const NAME = flag('name', 'painted-landscape-renditions-v2')
const REPO_ID = `${NAMESPACE}/${NAME}`
const ALLOW_PARTIAL = hasFlag('allow-partial')
const CONFIRM = hasFlag('yes')
const STAGING = join(REPO, '.hf-staging')

function fail(msg) {
  console.error(`\nERROR: ${msg}\n`)
  process.exit(1)
}

function countPngs(dir) {
  if (!existsSync(dir)) return 0
  let n = 0
  for (const region of readdirSync(dir)) {
    const regionDir = join(dir, region)
    if (!statSync(regionDir).isDirectory()) continue
    for (const file of readdirSync(regionDir)) if (file.endsWith('.png')) n++
  }
  return n
}

function readManifest(rel) {
  const path = join(REPO, rel)
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, 'utf8'))
}

// --- checks ------------------------------------------------------------------
console.log('Checking local sets…')
const desktopManifest = readManifest('renditions/manifest.json')
const mobileManifest = readManifest('renditions-mobile/manifest.json')
console.log(`  desktop: ${desktopManifest?.images?.length ?? 'missing'} records`)
console.log(`  mobile:  ${mobileManifest?.images?.length ?? 'missing'} records`)

const desktopRenditions = countPngs(join(REPO, 'renditions'))
const desktopPainted = countPngs(join(REPO, 'painted'))
const mobileRenditions = countPngs(join(REPO, 'renditions-mobile'))
const mobilePainted = countPngs(join(REPO, 'painted-mobile'))
console.log(`  desktop pngs: renditions=${desktopRenditions} painted=${desktopPainted}`)
console.log(`  mobile pngs:  renditions=${mobileRenditions} painted=${mobilePainted}`)

const mismatch = []
if (desktopRenditions !== 864) mismatch.push(`desktop renditions: expected 864, found ${desktopRenditions}`)
if (desktopPainted !== 864) mismatch.push(`desktop painted: expected 864, found ${desktopPainted}`)
if (mobileRenditions !== 432) mismatch.push(`mobile renditions: expected 432, found ${mobileRenditions}`)
if (mobilePainted !== 432) mismatch.push(`mobile painted: expected 432, found ${mobilePainted} — the painter may still be running`)
if (mismatch.length && !ALLOW_PARTIAL) {
  fail(mismatch.join('; ') + '. Re-run once all sets are complete, or pass --allow-partial if intentional.')
}
if (mismatch.length) {
  console.log('\nWARNING: uploading incomplete set(s) — pass --allow-partial to enforce this:')
  mismatch.forEach((m) => console.log(`  - ${m}`))
}

// --- staging -------------------------------------------------------------------
console.log('\nStaging…')
rmSync(STAGING, { recursive: true, force: true })
mkdirSync(STAGING, { recursive: true })

let staged = 0
for (const prefix of ['renditions', 'painted', 'renditions-mobile', 'painted-mobile']) {
  const srcDir = join(REPO, prefix)
  if (!existsSync(srcDir)) continue
  for (const region of readdirSync(srcDir)) {
    const regionDir = join(srcDir, region)
    if (!statSync(regionDir).isDirectory()) continue
    for (const file of readdirSync(regionDir)) {
      const srcPath = join(regionDir, file)
      const destPath = join(STAGING, prefix, region, file)
      mkdirSync(dirname(destPath), { recursive: true })
      if (!existsSync(destPath)) linkSync(srcPath, destPath)
      staged++
    }
  }
}
console.log(`  staged ${staged} image files`)

for (const rel of ['renditions/manifest.json', 'renditions-mobile/manifest.json']) {
  const src = join(REPO, rel)
  if (!existsSync(src)) continue
  const dest = join(STAGING, rel)
  mkdirSync(dirname(dest), { recursive: true })
  cpSync(src, dest)
}

const README = `---
license: cc-by-4.0
tags:
  - happy-little-cloud
  - landscape
  - painted
  - diffusion
---

# Painted Landscape Renditions

A dataset of procedurally-generated landscape paintings, paired with image-to-image painted variants, assembled from a seeded sky-painting engine.

## Contents

- \`renditions/\` — 864 1280×800 procedurally-rendered skyscapes (desktop).
- \`painted/\` — the same scenes re-rendered with image-to-image diffusion for a hand-painted aesthetic (desktop).
- \`renditions-mobile/\` — 432 390×844 procedurally-rendered skyscapes (mobile).
- \`painted-mobile/\` — the same scenes re-rendered with image-to-image diffusion for a hand-painted aesthetic (mobile).
- \`renditions/manifest.json\` and \`renditions-mobile/manifest.json\` — one record per image with seed, bins, and synthetic weather.
- \`data/\` — a two-feature image dataset (\`input_image\` = rendition, \`output_image\` = painted variant), one row per seed across both desktop and mobile, with a \`variant\` column distinguishing them.

## Manifest records

Each record pairs \`image\` (rendition) with \`paintedImage\` (the painted variant):

| field | meaning |
|---|---|
| \`image\` | path of the procedural rendition |
| \`paintedImage\` | path of the painted variant (same seed and layout) |
| \`seed\` | unique seed (1_000_000 + permutationIndex × 2 + seedIndex) |
| \`cabin\` | whether the painting includes a cabin |
| \`region\` | \`coastal\` · \`desert\` · \`mountains\` · \`plains\` · \`forest\` · \`highlands\` |
| \`timeBin\` | \`night\` · \`golden\` · \`day\` |
| \`weather\` | \`clear\` · \`fog\` · \`rain\` · \`snow\` |
| \`tempBin\` | \`cold\` · \`warm\` |
| \`coverBin\` | \`light\` · \`mid\` · \`heavy\` |

## Provenance

- Renditions are produced by a fully deterministic, seeded procedural sky-painting engine (no model).
- Painted variants are produced by image-to-image diffusion over the same seed.
- Weather is fully synthetic and has zero physical data behind it — this is an art/practice dataset, not a weather archive.
- The generation pipeline itself is private and not included here.

## License

CC-BY-4.0 — see \`LICENSE\`.
`

const LICENSE = `Painted Landscape Renditions

This dataset is licensed under the Creative Commons Attribution 4.0 International License (CC-BY-4.0).

Attribution: the happy-little-cloud project (see GitHub repository happy-little-cloud)
License: https://creativecommons.org/licenses/by/4.0/
`

writeFileSync(join(STAGING, 'README.md'), README)
writeFileSync(join(STAGING, 'LICENSE'), LICENSE)

console.log('\nTarget: ' + REPO_ID + '  (public)')

if (!CONFIRM) {
  console.log('\nDry run — no upload performed. Re-run with --yes to create and upload.')
  rmSync(STAGING, { recursive: true, force: true })
  process.exit(0)
}

execFileSync('hf', ['repos', 'create', REPO_ID, '--type', 'dataset', '--public', '--exist-ok'], { stdio: 'inherit' })
execFileSync('hf', ['upload', REPO_ID, STAGING, '.', '--type', 'dataset',
  '--commit-message', 'Add desktop + mobile rendition sets (clean history)', '--format', 'agent'],
  { stdio: 'inherit' })

// Build and push the two-feature parquet (same two halves, variant column).
console.log('\nBuilding the input_image/output_image parquet…')
const VENV = join(REPO, '.venv-publish')
const VENV_PYTHON = join(VENV, 'bin', 'python')
if (!existsSync(VENV_PYTHON)) {
  execFileSync('uv', ['venv', VENV, '--quiet'], { stdio: 'inherit' })
}
execFileSync('uv', ['pip', 'install', '--python', VENV_PYTHON, 'datasets', 'pillow', '--quiet'], { stdio: 'inherit' })
execFileSync(VENV_PYTHON, ['scripts/publish-parquet.py', REPO_ID, REPO], { stdio: 'inherit' })

console.log('\ndone')
rmSync(STAGING, { recursive: true, force: true })
