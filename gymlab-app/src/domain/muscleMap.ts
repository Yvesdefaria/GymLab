// Vocabulario de los 18 músculos que dibuja el mapa anatómico (body map).
//
// Es una dimensión distinta de `MuscleGroup` (10) y de `VolumeGroup` (12): esos siguen
// mandando en catálogo, filtros, rutinas y bandas de volumen. Este módulo solo traduce
// entre el dibujo y el grupo que hoy tiene el dato, para que ningún músculo quede muerto
// mientras la auditoría del catálogo avanza (docs/archivo/auditorias/muscle-seed-report-2026-11-16.md).
import type { MuscleGroup, MuscleZone } from './types'

// Orden cabeza→pies: también ordena listas y rankings construidos sobre estos slugs.
export const MUSCLE_SLUGS = [
  'trapezius',
  'deltoids',
  'chest',
  'upper-back',
  'serratus',
  'biceps',
  'triceps',
  'forearm',
  'abs',
  'obliques',
  'lower-back',
  'gluteal',
  'quadriceps',
  'hamstring',
  'adductors',
  'hip-flexors',
  'calves',
  'tibialis',
] as const

export type MuscleSlug = (typeof MUSCLE_SLUGS)[number]

// Partes que se dibujan siempre como silueta y nunca llevan carga de entrenamiento.
export const INERT_PARTS = ['head', 'hair', 'neck', 'hands', 'feet', 'knees', 'ankles'] as const

export type InertPart = (typeof INERT_PARTS)[number]

// Grupo que hoy puede alimentar cada músculo. `pierna` se reparte en cuatro y `espalda`
// y `abdomen` en dos: el dato es de grupo, así que sus regiones se pintan juntas.
// Los tres huérfanos no tienen grupo propio y caen al más cercano para que la selección
// abra siempre un detalle válido.
export const MUSCLE_GROUP_SLUGS: Record<MuscleGroup, readonly MuscleSlug[]> = {
  pecho: ['chest'],
  espalda: ['upper-back', 'lower-back'],
  biceps: ['biceps'],
  triceps: ['triceps'],
  hombro: ['deltoids'],
  pierna: ['quadriceps', 'hamstring', 'calves', 'adductors'],
  gluteo: ['gluteal'],
  abdomen: ['abs', 'obliques'],
  trapecios: ['trapezius'],
  antebrazo: ['forearm'],
}

export const SLUG_GROUP: Record<MuscleSlug, MuscleGroup> = {
  trapezius: 'trapecios',
  deltoids: 'hombro',
  chest: 'pecho',
  'upper-back': 'espalda',
  serratus: 'pecho',
  biceps: 'biceps',
  triceps: 'triceps',
  forearm: 'antebrazo',
  abs: 'abdomen',
  obliques: 'abdomen',
  'lower-back': 'espalda',
  gluteal: 'gluteo',
  quadriceps: 'pierna',
  hamstring: 'pierna',
  adductors: 'pierna',
  'hip-flexors': 'pierna',
  calves: 'pierna',
  tibialis: 'pierna',
}

export const muscleSlugsOfGroup = (group: MuscleGroup): readonly MuscleSlug[] =>
  MUSCLE_GROUP_SLUGS[group]

// Grupo que alimenta un slug, para leer el nivel de fatiga del día.
export const groupOfSlug = (slug: MuscleSlug): MuscleGroup => SLUG_GROUP[slug]

// Pesos del contrato muscular: 1 = motor principal (puede haber varios en un compuesto),
// 0.4 = asistencia real, 0 = el catálogo lo sugiere pero el ejercicio no lo trabaja.
export const PRIMARY_WEIGHT = 1
export const SECONDARY_WEIGHT = 0.4

// Zona del catálogo -> músculo del dibujo. Varias zonas pueden caer en el mismo músculo
// (pecho superior/medio/inferior): el mapa anatómico no tiene esa granularidad.
const ZONE_SLUG: Record<MuscleZone, MuscleSlug> = {
  'pecho:superior': 'chest',
  'pecho:medio': 'chest',
  'pecho:inferior': 'chest',
  'espalda:dorsal': 'upper-back',
  'espalda:lumbar': 'lower-back',
  'espalda:romboides': 'upper-back',
  'biceps:larga': 'biceps',
  'biceps:corta': 'biceps',
  'biceps:braquial': 'biceps',
  'triceps:larga': 'triceps',
  'triceps:lateral': 'triceps',
  'triceps:medial': 'triceps',
  'hombro:anterior': 'deltoids',
  'hombro:lateral': 'deltoids',
  'hombro:posterior': 'deltoids',
  'pierna:cuadriceps': 'quadriceps',
  'pierna:femoral': 'hamstring',
  'pierna:gemelo': 'calves',
  'pierna:abductor': 'gluteal',
  'pierna:aductor': 'adductors',
  'gluteo:mayor': 'gluteal',
  'gluteo:medio': 'gluteal',
  'abdomen:superior': 'abs',
  'abdomen:inferior': 'abs',
  'abdomen:oblicuos': 'obliques',
  'trapecios:superior': 'trapezius',
  'trapecios:medio': 'trapezius',
  'trapecios:inferior': 'trapezius',
  'antebrazo:flexor': 'forearm',
  'antebrazo:extensor': 'forearm',
}

// De dónde salió el reparto. La confianza baja con cada nivel: la semilla es un dataset
// auditado por otro, las zonas son nuestras, y el grupo es el último recurso.
export type MuscleSource = 'manual' | 'seed' | 'zones' | 'group' | 'none'

export interface ExerciseMuscles {
  weights: Partial<Record<MuscleSlug, number>>
  source: MuscleSource
}

// Cobertura de la auditoría: cuántos ejercicios tienen músculos de precisión (semilla o
// manual) y cuántos solo pueden pintarse por grupo. Es el medidor que dice cuánto falta.
export interface MuscleCoverage {
  total: number
  precise: number
  manual: number
  seed: number
  zones: number
  group: number
  pct: number
}

export const muscleCoverage = (sources: readonly MuscleSource[]): MuscleCoverage => {
  const coverage: MuscleCoverage = {
    total: sources.length,
    precise: 0,
    manual: 0,
    seed: 0,
    zones: 0,
    group: 0,
    pct: 0,
  }
  for (const source of sources) {
    // 'none' (estiramientos/SMR, F157.6) no suma a ningún contador.
    if (source !== 'none') coverage[source] += 1
  }
  coverage.precise = coverage.manual + coverage.seed
  coverage.pct = sources.length === 0 ? 0 : Math.round((coverage.precise / sources.length) * 100)
  return coverage
}

export interface MuscleBearingExercise {
  muscles?: Partial<Record<MuscleSlug, number>>
  muscleZones?: readonly MuscleZone[]
  muscleGroup: MuscleGroup
}

// Reparte 1.0 entre los slugs: una serie vale una serie, se reparta entre los músculos
// que pueda resolver el dato. Evita que el fallback multiplique el volumen por 4.
const evenWeights = (slugs: readonly MuscleSlug[]): Partial<Record<MuscleSlug, number>> => {
  const unique = [...new Set(slugs)]
  if (unique.length === 0) return {}
  const share = PRIMARY_WEIGHT / unique.length
  return Object.fromEntries(unique.map((slug) => [slug, share]))
}

// Estiramientos y SMR (F157.6): estiran el músculo pero no son trabajo de hipertrofia.
// El predicado es deliberadamente angosto: «rodillo abdominal» es un rollout, no SMR.
// Estos IDs son `stretching` en la fuente canónica aunque sus nombres no lo indiquen.
const STRETCH_PATTERN = /\b(estiramiento|stretch|smr|myofascial|foam[- ]?roll(?:er)?)\b/i
const STRETCH_IDS = new Set([1371, 1587, 1720])

export const isStretchExercise = (exercise: { name?: string; id?: number }): boolean =>
  (exercise.id !== undefined && STRETCH_IDS.has(exercise.id)) ||
  Boolean(exercise.name && STRETCH_PATTERN.test(exercise.name))

// Cascada de resolución, de más a menos confianza:
//   1. `muscles` explícito (auditoría manual y ceros explícitos)
//   2. semilla por externalId (free-exercise-db: primarios 1.0, secundarios 0.4)
//   3. zonas del catálogo (reparto plano)
//   4. grupo muscular expandido (reparto plano)
export const resolveMuscles = (
  exercise: MuscleBearingExercise,
  seed?: { readonly p: readonly MuscleSlug[]; readonly s: readonly MuscleSlug[] } | null,
): ExerciseMuscles => {
  const manual = exercise.muscles
  if (manual) {
    const weights: Partial<Record<MuscleSlug, number>> = {}
    for (const [slug, value] of Object.entries(manual)) {
      if (typeof value === 'number' && value >= 0 && value <= 1) weights[slug as MuscleSlug] = value
    }
    if (Object.keys(weights).length > 0) return { weights, source: 'manual' }
  }

  if (seed && (seed.p.length > 0 || seed.s.length > 0)) {
    const weights: Partial<Record<MuscleSlug, number>> = {}
    for (const slug of seed.p) weights[slug] = PRIMARY_WEIGHT
    for (const slug of seed.s) {
      if (weights[slug] === undefined) weights[slug] = SECONDARY_WEIGHT
    }
    return { weights, source: 'seed' }
  }

  if (exercise.muscleZones && exercise.muscleZones.length > 0) {
    return { weights: evenWeights(exercise.muscleZones.map((zone) => ZONE_SLUG[zone])), source: 'zones' }
  }

  return { weights: evenWeights(MUSCLE_GROUP_SLUGS[exercise.muscleGroup]), source: 'group' }
}
