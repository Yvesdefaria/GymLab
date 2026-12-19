#!/usr/bin/env node
// Genera la semilla muscular del mapa de 18 músculos a partir de Free Exercise DB.
//
// Fuente: free-exercise-db (The Unlicense / dominio público), recorte versionado en
// scripts/data/free-exercise-db.trim.json. El catálogo de GymLab usa los mismos ids en
// `externalId`, así que el join es una igualdad de strings: no hay fuzzy matching.
//
// Salida: src/data/seed/muscles/muscles-batch-0.json (id de ejercicio -> primarios/secundarios)
// Uso: node scripts/build-muscle-seed.mjs [--out <ruta>] [--quiet]

import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SEED_DIR = join(ROOT, 'src', 'data', 'seed')
const DATASET = join(ROOT, 'scripts', 'data', 'free-exercise-db.trim.json')
const DEFAULT_OUT = join(ROOT, 'src', 'data', 'seed', 'muscles', 'muscleSeed.ts')

// Carpetas del seed que no contienen ejercicios.
const NOT_EXERCISES = /(guides|routines|papers|translations|reseeder)/i

// Vocabulario del dataset -> slug del dummy. `null` = no dibujable, se descarta.
const MAP = {
  quadriceps: 'quadriceps',
  shoulders: 'deltoids',
  abdominals: 'abs',
  chest: 'chest',
  hamstrings: 'hamstring',
  triceps: 'triceps',
  biceps: 'biceps',
  lats: 'upper-back',
  'middle back': 'upper-back',
  calves: 'calves',
  'lower back': 'lower-back',
  forearms: 'forearm',
  glutes: 'gluteal',
  traps: 'trapezius',
  adductors: 'adductors',
  abductors: 'gluteal',
  neck: null,
}

const args = process.argv.slice(2)
const outPath = args.includes('--out') ? args[args.indexOf('--out') + 1] : DEFAULT_OUT
const quiet = args.includes('--quiet')

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })

const pickString = (body, key) => {
  const double = new RegExp(`${key}:\\s*"((?:\\\\.|[^"\\\\])*)"`).exec(body)
  if (double) return double[1]
  const single = new RegExp(`${key}:\\s*'((?:\\\\.|[^'\\\\])*)'`).exec(body)
  return single ? single[1] : null
}

// Cada ejercicio empieza con `{ id: N` y termina donde empieza el siguiente.
const parseExercises = () => {
  const files = walk(SEED_DIR).filter((f) => f.endsWith('.ts') && !NOT_EXERCISES.test(f))
  const found = []
  for (const file of files) {
    const raw = readFileSync(file, 'utf8')
    const chunkRe = /\{\s*id:\s*(\d+)([\s\S]*?)(?=\{\s*id:\s*\d+|$)/g
    let match
    while ((match = chunkRe.exec(raw))) {
      const body = match[2]
      const name = pickString(body, 'name')
      if (!name) continue
      found.push({
        id: Number(match[1]),
        name,
        externalId: pickString(body, 'externalId'),
        muscleGroup: pickString(body, 'muscleGroup'),
        file: relative(SEED_DIR, file).replace(/\\/g, '/'),
      })
    }
  }
  return found
}

const dataset = JSON.parse(readFileSync(DATASET, 'utf8').replace(/^\uFEFF/, ''))
// El recorte versionado usa claves cortas para no pesar en el repo.
const byExternalId = new Map(
  dataset.exercises.map((e) => [
    e.id,
    {
      primaryMuscles: e.p ?? [],
      secondaryMuscles: e.s ?? [],
      mechanic: e.m ?? null,
      force: e.f ?? null,
      category: e.c ?? null,
    },
  ]),
)

const own = parseExercises()
const slugOf = (vocabulary) => (vocabulary in MAP ? MAP[vocabulary] : undefined)

const exercises = {}
const stats = {
  parsed: own.length,
  withExternalId: 0,
  matched: 0,
  unmatched: [],
  mappedWithoutPrimary: [],
  compoundNeedingReview: [],
  droppedVocabulary: {},
  byFile: {},
  slugPrimaries: {},
  slugSecondaries: {},
}

for (const ex of own) {
  const bucket = (stats.byFile[ex.file] ??= { total: 0, seeded: 0 })
  bucket.total += 1

  if (!ex.externalId) continue
  stats.withExternalId += 1
  const source = byExternalId.get(ex.externalId)
  if (!source) {
    stats.unmatched.push({ id: ex.id, name: ex.name, externalId: ex.externalId })
    continue
  }
  stats.matched += 1
  bucket.seeded += 1

  const primaries = []
  for (const muscle of source.primaryMuscles ?? []) {
    const slug = slugOf(muscle)
    if (slug === undefined) {
      stats.droppedVocabulary[muscle] = (stats.droppedVocabulary[muscle] ?? 0) + 1
      continue
    }
    if (slug && !primaries.includes(slug)) primaries.push(slug)
  }
  const secondaries = []
  for (const muscle of source.secondaryMuscles ?? []) {
    const slug = slugOf(muscle)
    if (slug === undefined) {
      stats.droppedVocabulary[muscle] = (stats.droppedVocabulary[muscle] ?? 0) + 1
      continue
    }
    if (slug && !primaries.includes(slug) && !secondaries.includes(slug)) secondaries.push(slug)
  }

  if (!primaries.length) stats.mappedWithoutPrimary.push({ id: ex.id, name: ex.name, raw: source.primaryMuscles })
  // El dataset nunca trae más de un primario: los compuestos son la cola de revisión manual.
  if (source.mechanic === 'compound' && primaries.length === 1) {
    stats.compoundNeedingReview.push({ id: ex.id, name: ex.name, primary: primaries[0] })
  }

  for (const slug of primaries) stats.slugPrimaries[slug] = (stats.slugPrimaries[slug] ?? 0) + 1
  for (const slug of secondaries) stats.slugSecondaries[slug] = (stats.slugSecondaries[slug] ?? 0) + 1

  exercises[ex.id] = {
    primaries,
    secondaries,
    mechanic: source.mechanic ?? null,
    force: source.force ?? null,
    category: source.category ?? null,
    seed: 'free-exercise-db',
  }
}

const payload = {
  meta: {
    source: 'free-exercise-db',
    license: 'The Unlicense (public domain)',
    generatedAt: new Date().toISOString().slice(0, 10),
    datasetEntries: dataset.exercises.length,
    join: 'externalId === dataset.id',
    note: 'Semilla automática. Compuestos y los 4 músculos ausentes del dataset se auditan a mano (Fase 153).',
  },
  exercises,
}

// Se emite un módulo TS, no JSON: el repo no tiene `resolveJsonModule` y así el dato
// viaja en el chunk de la ficha de ejercicio en vez de sumar otro archivo.
const quote = (list) => `[${list.map((slug) => `'${slug}'`).join(', ')}]`
const rows = Object.entries(payload.exercises)
  .sort((a, b) => Number(a[0]) - Number(b[0]))
  .map(([id, e]) => `  ${id}: { p: ${quote(e.primaries)}, s: ${quote(e.secondaries)} },`)
  .join('\n')

const module = `// GENERADO por scripts/build-muscle-seed.mjs — no editar a mano.
//
// Semilla muscular por ejercicio, derivada de free-exercise-db (The Unlicense, dominio
// público) y unida por \`externalId\`. p = primarios, s = secundarios; los pesos (1.0 y 0.4)
// los aplica domain/muscleMap.ts.
//
// Límites conocidos: el dataset nunca trae más de un primario, no tiene ceros explícitos y
// no conoce serrato, oblicuos, flexores de cadera ni tibial. Ver
// docs/archivo/auditorias/muscle-seed-report-2026-11-16.md y la Fase 157 del PLAN.md.
import type { MuscleSlug } from '@/domain/muscleMap'

export interface MuscleSeedEntry {
  readonly p: readonly MuscleSlug[]
  readonly s: readonly MuscleSlug[]
}

export const MUSCLE_SEED: Readonly<Record<number, MuscleSeedEntry>> = {
${rows}
}
`

mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, module, 'utf8')

if (!quiet) {
  const pct = (a, b) => `${((a / b) * 100).toFixed(1)}%`
  console.log(`\nSemilla muscular — ${new Date().toISOString().slice(0, 10)}`)
  console.log(`  dataset      ${dataset.exercises.length} ejercicios (free-exercise-db, Unlicense)`)
  console.log(`  parseados    ${stats.parsed}`)
  console.log(`  externalId   ${stats.withExternalId}`)
  console.log(`  matcheados   ${stats.matched} (${pct(stats.matched, stats.withExternalId)})`)
  console.log(`  sin match    ${stats.unmatched.length}`)
  console.log(`  sin primario ${stats.mappedWithoutPrimary.length}`)
  console.log(`  compuestos a revisar ${stats.compoundNeedingReview.length}`)
  console.log(`  salida       ${relative(ROOT, outPath)}`)
  console.log('\n  por archivo:')
  for (const [file, b] of Object.entries(stats.byFile)) {
    console.log(`    ${file.padEnd(34)} ${String(b.seeded).padStart(3)}/${String(b.total).padEnd(3)}`)
  }
  console.log('\n  primarios por slug:')
  for (const [slug, n] of Object.entries(stats.slugPrimaries).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${slug.padEnd(12)} ${n}`)
  }
  const SIN = ['quadriceps', 'deltoids', 'chest', 'upper-back', 'biceps', 'triceps', 'forearm', 'abs', 'obliques', 'lower-back', 'gluteal', 'hamstring', 'adductors', 'hip-flexors', 'calves', 'tibialis', 'trapezius']
  const missing = ['obliques', 'serratus', 'hip-flexors', 'tibialis'].filter((s) => !SIN.includes(s) || !stats.slugPrimaries[s])
  console.log(`\n  slots sin primario tras la semilla: ${missing.join(', ') || 'ninguno'}`)
  if (Object.keys(stats.droppedVocabulary).length) {
    console.log(`  vocabulario descartado: ${JSON.stringify(stats.droppedVocabulary)}`)
  }
  console.log('')
}
