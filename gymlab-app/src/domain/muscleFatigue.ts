// Cálculo del nivel de fatiga por grupo muscular según cuándo se entrenó por última vez.
import type { FatigueLevel, MuscleGroup, Workout, WorkoutSet } from './types'
import type { MuscleSlug } from './muscleMap'
import { MUSCLE_SLUGS, SLUG_GROUP } from './muscleMap'
import { localDateOf } from './dates'

// Traduce horas desde el último entreno a un nivel de fatiga (umbrales empíricos en horas).
export const fatigueFromHours = (hoursSince: number | null): FatigueLevel => {
  if (hoursSince === null) return 'fresh'
  if (hoursSince < 18) return 'sore'
  if (hoursSince < 48) return 'fatigued'
  if (hoursSince < 72) return 'warm'
  return 'fresh'
}

// Horas reales transcurridas entre dos instantes (nunca negativas).
export const hoursSince = (at: Date, now = new Date()): number =>
  Math.max(0, (now.getTime() - at.getTime()) / 3_600_000)

// Instante de fin de una sesión. Si el registro viejo no trae una hora válida,
// cae al mediodía local de su fecha (nunca inventa una hora del día).
const workoutInstant = (workout: Workout): Date => {
  const raw = workout.finishedAt ?? workout.startedAt
  const parsed = raw ? new Date(raw) : new Date(Number.NaN)
  if (!Number.isNaN(parsed.getTime())) return parsed
  return new Date(`${localDateOf(workout)}T12:00:00`)
}

export { workoutInstant }

// Último instante de entreno por grupo muscular, a partir de las series completadas.
// `musclesByExercise` es el mapa id→grupo que ya expone la capa única de datos.
export const lastTrainedByMuscle = (
  workouts: Workout[],
  sets: WorkoutSet[],
  musclesByExercise: ReadonlyMap<number, MuscleGroup>
): Partial<Record<MuscleGroup, Date>> => {
  const workoutAt = new Map(workouts.map((w) => [w.id, workoutInstant(w)]))
  const last: Partial<Record<MuscleGroup, Date>> = {}

  for (const s of sets) {
    if (!s.completed) continue
    const mg = musclesByExercise.get(s.exerciseId)
    if (!mg) continue
    const at = workoutAt.get(s.workoutId)
    if (!at) continue
    const prev = last[mg]
    if (!prev || at > prev) last[mg] = at
  }
  return last
}

// Mapa grupo muscular → nivel de fatiga a día de hoy, con las horas reales desde el entreno.
export const fatigueMap = (
  lastByMuscle: Partial<Record<MuscleGroup, Date>>,
  now = new Date()
): Partial<Record<MuscleGroup, FatigueLevel>> => {
  const result: Partial<Record<MuscleGroup, FatigueLevel>> = {}
  for (const [mg, at] of Object.entries(lastByMuscle) as [MuscleGroup, Date][]) {
    result[mg] = fatigueFromHours(hoursSince(at, now))
  }
  return result
}

// Clases de color por nivel de fatiga, para pintar el mapa muscular.
// Escala semántica: neutro (recuperado) → dorado (activo/fatigado) → rojo (muy reciente).
// El verde queda reservado a meta/PR/cumplido y no se usa para fatiga.
// El alfa sube con la severidad a propósito: en la paleta crimson `gold` y `danger` son el
// mismo rojo, y sin este orden el estado más grave se vería más leve que el anterior.
// Solo relleno: el contorno lo pone el mapa (hairline del color del fondo para separar
// músculos vecinos), para no pisar la selección.
export const fatigueColorClass: Record<FatigueLevel, string> = {
  fresh: 'fill-muted/25',
  warm: 'fill-gold/25',
  fatigued: 'fill-gold/40',
  sore: 'fill-danger/55',
}

// --- Fatiga por músculo (F154) ---------------------------------------------------------
//
// Dosis con decaimiento en vez de un reloj. Antes el nivel salía solo de las horas desde
// el último entreno: 20 series de sentadilla y 2 daban el mismo color. Acá el estímulo se
// acumula por músculo (peso del ejercicio × serie), se topa por sesión y decae con la vida
// media de cada músculo, así el mapa distingue cuádriceps de isquios.

export const FATIGUE_SCAN_DAYS = 30
// 8 series efectivas en un músculo = 1.0 de estímulo (una sesión plena).
export const FATIGUE_SETS_PER_UNIT = 8
// Tope por sesión: más allá de ~12 series la respuesta de hipertrofia se meseta y no debe
// estirar la fatiga de forma lineal.
export const FATIGUE_MAX_SETS_PER_SESSION = 12

// Vida media en horas. Brazos y core recuperan rápido; el torso a 30; piernas y lumbar a
// 48 por más carga absoluta y más daño estructural.
const HALF_LIFE_HOURS: Record<MuscleSlug, number> = {
  trapezius: 30,
  deltoids: 24,
  chest: 30,
  'upper-back': 30,
  serratus: 24,
  biceps: 24,
  triceps: 24,
  forearm: 24,
  abs: 24,
  obliques: 24,
  'lower-back': 48,
  gluteal: 48,
  quadriceps: 48,
  hamstring: 48,
  adductors: 48,
  'hip-flexors': 24,
  calves: 48,
  tibialis: 24,
}

export const fatigueHalfLifeHours = (slug: MuscleSlug): number => HALF_LIFE_HOURS[slug]

// Cortes de la leyenda de cuatro estados. `null` = nunca entrenado, que no es lo mismo
// que «recuperado»: el mapa no debe afirmar algo sin evidencia.
export const muscleFatigueLevelOf = (value: number | null): FatigueLevel | null => {
  if (value === null) return null
  if (value >= 0.55) return 'sore'
  if (value >= 0.4) return 'fatigued'
  if (value >= 0.15) return 'warm'
  return 'fresh'
}

const SEVERITY: Record<FatigueLevel, number> = { fresh: 0, warm: 1, fatigued: 2, sore: 3 }

// Nivel del grupo = el de su músculo más fatigado. Sirve para el detalle del grupo y para
// el resumen, sin volver a inventar un dato de grupo que ya no existe.
export const groupLevelsFromMuscles = (
  levels: Partial<Record<MuscleSlug, FatigueLevel>>,
): Partial<Record<MuscleGroup, FatigueLevel>> => {
  const out: Partial<Record<MuscleGroup, FatigueLevel>> = {}
  for (const slug of MUSCLE_SLUGS) {
    const level = levels[slug]
    if (!level) continue
    const group = SLUG_GROUP[slug]
    const current = out[group]
    if (!current || SEVERITY[level] > SEVERITY[current]) out[group] = level
  }
  return out
}

export interface FatigueSetSample {
  exerciseId: number
  workoutId: number
  completed: boolean
  isWarmup?: boolean
}

// Fatiga 0..1 por músculo (o `null` si ese músculo no se entrenó en la ventana).
// `weightsFor` inyecta el reparto del ejercicio para que el dominio siga puro: el
// llamador decide si lee el snapshot del entreno o el catálogo actual.
export const fatigueByMuscle = (
  sets: readonly FatigueSetSample[],
  workoutsById: ReadonlyMap<number, Workout>,
  weightsFor: (exerciseId: number, workout: Workout) => Partial<Record<MuscleSlug, number>>,
  now = new Date(),
): Record<MuscleSlug, number | null> => {
  const cutoff = now.getTime() - FATIGUE_SCAN_DAYS * 86_400_000
  const sessions = new Map<number, { at: number; stimulus: Partial<Record<MuscleSlug, number>> }>()

  for (const set of sets) {
    if (!set.completed || set.isWarmup) continue
    const workout = workoutsById.get(set.workoutId)
    if (!workout) continue
    const at = workoutInstant(workout).getTime()
    if (!Number.isFinite(at) || at < cutoff) continue

    let session = sessions.get(set.workoutId)
    if (!session) {
      session = { at, stimulus: {} }
      sessions.set(set.workoutId, session)
    }
    const weights = weightsFor(set.exerciseId, workout)
    for (const [slug, weight] of Object.entries(weights) as [MuscleSlug, number][]) {
      if (!(weight > 0)) continue
      session.stimulus[slug] = (session.stimulus[slug] ?? 0) + weight
    }
  }

  const events = new Map<MuscleSlug, { at: number; stimulus: number }[]>()
  for (const session of sessions.values()) {
    for (const [slug, total] of Object.entries(session.stimulus) as [MuscleSlug, number][]) {
      const stimulus = Math.min(total, FATIGUE_MAX_SETS_PER_SESSION) / FATIGUE_SETS_PER_UNIT
      if (!(stimulus > 0)) continue
      const list = events.get(slug) ?? []
      list.push({ at: session.at, stimulus })
      events.set(slug, list)
    }
  }

  const result = {} as Record<MuscleSlug, number | null>
  for (const slug of MUSCLE_SLUGS) {
    const list = events.get(slug)
    if (!list || list.length === 0) {
      result[slug] = null
      continue
    }
    list.sort((a, b) => a.at - b.at)
    const halfLife = HALF_LIFE_HOURS[slug] * 3_600_000
    let value = 0
    let last = list[0].at
    for (const event of list) {
      value *= 0.5 ** ((event.at - last) / halfLife)
      value += event.stimulus
      last = event.at
    }
    value *= 0.5 ** (Math.max(0, now.getTime() - last) / halfLife)
    // Saturación: más series arrancan más alto pero nunca se clavan, y el valor se apaga
    // sin escalón en el borde de la ventana.
    result[slug] = 1 - Math.exp(-value)
  }
  return result
}
