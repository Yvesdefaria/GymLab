#!/usr/bin/env node
/**
 * Read-only bundle budget for GymLab (Fase 160 Ola 3 · 07c H11).
 *
 * Lee `dist/` después de `npm run build` y reporta:
 *  1. JS precargado por `dist/index.html` (entry + <link rel="modulepreload">).
 *  2. Tamaño del chunk del locale EN.
 *  3. Tamaño del chunk que contiene Recharts.
 *
 * Compara contra `scripts/bundle-budget.json` y sale con código 1 si algún
 * valor supera su techo. No escribe archivos ni modifica el build.
 *
 * Uso:
 *   npm run bundle:budget
 *   node scripts/bundle-budget.mjs --json
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(APP_ROOT, 'dist')
const ASSETS = path.join(DIST, 'assets')
const BUDGET_FILE = path.join(APP_ROOT, 'scripts', 'bundle-budget.json')

// Marcadores estables dentro del contenido minificado (no dependen del hash):
// - locale EN: frase única de `comun.localFirst` en `src/i18n/locales/en`.
// - Recharts: nombre de clase que genera la librería (no lo usan los charts propios).
const EN_LOCALE_MARKER = 'All your data is stored on this device'
const RECHARTS_MARKER = 'recharts-surface'

const kb = (bytes) => Math.round((bytes / 1000) * 10) / 10
const sizeOf = (file) => fs.statSync(file).size
const assetsFromHtml = (html, re, group = 1) => [...html.matchAll(re)].map((m) => m[group])

const fail = (message) => {
  console.error(`bundle-budget: ${message}`)
  process.exit(1)
}

const readBudget = () => {
  if (!fs.existsSync(BUDGET_FILE)) fail(`falta ${path.relative(APP_ROOT, BUDGET_FILE)}`)
  const parsed = JSON.parse(fs.readFileSync(BUDGET_FILE, 'utf8'))
  for (const key of ['maxEntryPreloadKb', 'maxEnLocaleKb', 'maxRechartsChunkKb']) {
    if (typeof parsed[key] !== 'number' || !Number.isFinite(parsed[key])) {
      fail(`presupuesto inválido: falta ${key} numérico en scripts/bundle-budget.json`)
    }
  }
  return parsed
}

if (!fs.existsSync(DIST) || !fs.existsSync(path.join(DIST, 'index.html'))) {
  fail('no hay dist/index.html; corre `npm run build` antes de medir')
}
if (!fs.existsSync(ASSETS)) fail('no hay dist/assets; corre `npm run build` antes de medir')

const budget = readBudget()
const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')

// 1) Entry + modulepreload declarados en el HTML (sin duplicar URLs).
const entryPaths = assetsFromHtml(html, /<script[^>]+type="module"[^>]+src="([^"]+)"/g)
const preloadPaths = assetsFromHtml(
  html,
  /<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g,
)
if (entryPaths.length === 0) fail('index.html no declara entry module')

const preloadFiles = [...new Set([...entryPaths, ...preloadPaths])]
  .filter((asset) => asset.endsWith('.js'))
  .map((asset) => path.join(DIST, asset.replace(/^\/+/, '')))
for (const file of preloadFiles) if (!fs.existsSync(file)) fail(`chunk referenciado no existe: ${file}`)

const entryBytes = preloadFiles.reduce((sum, file) => sum + sizeOf(file), 0)

// 2) y 3) Buscar por contenido en todos los chunks JS de dist/assets.
const jsFiles = fs
  .readdirSync(ASSETS)
  .filter((name) => name.endsWith('.js'))
  .map((name) => path.join(ASSETS, name))

const read = (file) => fs.readFileSync(file, 'utf8')
const enLocaleChunks = jsFiles.filter((file) => read(file).includes(EN_LOCALE_MARKER))
if (enLocaleChunks.length === 0) fail('no se encontró el chunk del locale EN en dist/assets')
const enLocaleBytes = enLocaleChunks.reduce((sum, file) => sum + sizeOf(file), 0)

const rechartsChunks = jsFiles.filter((file) => read(file).includes(RECHARTS_MARKER))
if (rechartsChunks.length === 0) fail('no se encontró ningún chunk con Recharts en dist/assets')
const rechartsBytes = rechartsChunks.reduce((sum, file) => sum + sizeOf(file), 0)

const measured = {
  entryPreloadKb: kb(entryBytes),
  enLocaleKb: kb(enLocaleBytes),
  rechartsChunkKb: kb(rechartsBytes),
}
const names = {
  entryPreload: preloadFiles.map((f) => path.basename(f)),
  enLocale: enLocaleChunks.map((f) => path.basename(f)),
  recharts: rechartsChunks.map((f) => path.basename(f)),
}

const checks = [
  ['entryPreloadKb', 'maxEntryPreloadKb', measured.entryPreloadKb, budget.maxEntryPreloadKb],
  ['enLocaleKb', 'maxEnLocaleKb', measured.enLocaleKb, budget.maxEnLocaleKb],
  ['rechartsChunkKb', 'maxRechartsChunkKb', measured.rechartsChunkKb, budget.maxRechartsChunkKb],
]
const over = checks.filter(([, , value, max]) => value > max)

if (process.argv.includes('--json')) {
  console.log(
    JSON.stringify(
      {
        measured,
        budget: {
          maxEntryPreloadKb: budget.maxEntryPreloadKb,
          maxEnLocaleKb: budget.maxEnLocaleKb,
          maxRechartsChunkKb: budget.maxRechartsChunkKb,
        },
        chunks: names,
        ok: over.length === 0,
      },
      null,
      2,
    ),
  )
} else {
  console.log('Bundle budget (dist/):')
  console.log(
    `  entry preload (index.html entry + modulepreload, ${preloadFiles.length} JS): ${measured.entryPreloadKb.toFixed(1)} kB / ${budget.maxEntryPreloadKb.toFixed(1)} kB`,
  )
  console.log(
    `  EN locale chunk (${names.enLocale.join(', ')}): ${measured.enLocaleKb.toFixed(1)} kB / ${budget.maxEnLocaleKb.toFixed(1)} kB`,
  )
  console.log(
    `  recharts chunk (${names.recharts.join(', ')}): ${measured.rechartsChunkKb.toFixed(1)} kB / ${budget.maxRechartsChunkKb.toFixed(1)} kB`,
  )
}

if (over.length > 0) {
  for (const [label, , value, max] of over) {
    console.error(`bundle-budget: ${label} ${value.toFixed(1)} kB supera el presupuesto ${max.toFixed(1)} kB`)
  }
  process.exit(1)
}
if (!process.argv.includes('--json')) console.log('OK: dentro del presupuesto')
