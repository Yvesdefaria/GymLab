// Veredicto de progresión por ejercicio (F155.3). Fuente única de las reglas: doble
// progresión con deload a las 3 sesiones (OpenGym como especificación + ACSM).
// Puro: no toca React, Dexie, i18n ni la UI. Los umbrales viven solo acá.
export const VERDICT_RANGE_SPAN = 3
export const DELOAD_AFTER = 3
export const DELOAD_FACTOR = 0.9
export const BACK_OFF_FACTOR = 0.95

export type ProgressionVerdict = 'up' | 'hold' | 'down' | 'deload' | 'no-plan'
export type ProgressionReason =
  | 'allTop'
  | 'stalled'
  | 'clearMiss'
  | 'hold'
  | 'bodyweightUp'
  | 'noPlan'

export interface ProgressionPlan {
  sets: number
  reps: number
}

export interface ProgressionSet {
  reps: number
  weightKg: number
  completed: boolean
  isWarmup?: boolean
}

// Una sesión anterior del mismo ejercicio, con el plan que tenía congelado.
export interface ProgressionAttempt {
  plan: ProgressionPlan
  sets: readonly ProgressionSet[]
}

export interface ProgressionInput {
  plan: ProgressionPlan | null
  sets: readonly ProgressionSet[]
  // Historial del ejercicio, del más viejo al más nuevo. Solo sesiones con plan.
  history?: readonly ProgressionAttempt[]
  // Escalón sugerido: +2,5 kg superior / +5 kg inferior (lo decide el adaptador de datos).
  increment: number
}

export interface ProgressionResult {
  verdict: ProgressionVerdict
  reason: ProgressionReason
  // Peso sugerido; null en cuerpo a cuerpo o sin plan.
  weightKg: number | null
  // Rango "5-8" al subir/bajar/deload, o el número a buscar al mantener.
  reps: string | null
  // Peso con el que se hizo la sesión, para mostrar el punto de partida.
  workingWeightKg: number | null
}

interface ReadAttempt {
  reps: number[]
  weight: number
  low: number
  top: number
  base: number
  hit: boolean
  clearMiss: boolean
}

const round1 = (value: number) => Math.round(value * 10) / 10

// Lee la sesión como la lee OpenGym: solo las series planificadas (las extra no mueven
// el plan), sin warmups; una serie que falta vale 0 y cuenta como fallo.
const readAttempt = (plan: ProgressionPlan, sets: readonly ProgressionSet[]): ReadAttempt => {
  const plannedCount = Math.max(1, plan.sets)
  const working = sets.filter((set) => set.completed && !set.isWarmup)
  const planned = working.slice(0, plannedCount)
  const reps = Array.from({ length: plannedCount }, (_, index) => planned[index]?.reps ?? 0)
  const weights = planned.map((set) => set.weightKg).filter((weight) => weight > 0)
  const weight = weights.length ? Math.max(...weights) : 0
  const top = Math.max(1, plan.reps)
  const base = Math.max(1, top - VERDICT_RANGE_SPAN)
  const hit = reps.every((value) => value >= top)
  // «Bajar» es una serie realizada muy corta, no una serie omitida.
  const clearMiss = planned.some((set) => set.reps > 0 && set.reps <= base - 2)
  return { reps, weight, low: Math.min(...reps), top, base, hit, clearMiss }
}

const stallCount = (
  current: ReadAttempt,
  plan: ProgressionPlan,
  history: readonly ProgressionAttempt[],
): number => {
  if (current.hit) return 0
  const prior: ReadAttempt[] = []
  const lowsAtWeight: number[] = []
  for (const entry of [...history].reverse()) {
    const read = readAttempt(entry.plan, entry.sets)
    if (read.weight !== current.weight) break
    if (entry.plan.sets !== plan.sets || entry.plan.reps !== plan.reps) break
    if (read.hit) break
    prior.push(read)
    lowsAtWeight.push(read.low)
  }
  // Mejorar la serie más baja al mismo peso es progreso, no un fallo más.
  if (lowsAtWeight.length > 0 && current.low > Math.max(...lowsAtWeight)) return 0
  return 1 + prior.length
}

const range = (base: number, top: number) => `${base}-${top}`
const holdAim = (base: number, top: number, low: number) =>
  String(Math.min(top, Math.max(base, low + 1)))

export const judgeProgression = (input: ProgressionInput): ProgressionResult => {
  if (!input.plan) {
    return { verdict: 'no-plan', reason: 'noPlan', weightKg: null, reps: null, workingWeightKg: null }
  }

  const current = readAttempt(input.plan, input.sets)
  const bodyweight = current.weight <= 0
  const stalls = stallCount(current, input.plan, input.history ?? [])

  if (stalls >= DELOAD_AFTER) {
    return {
      verdict: 'deload',
      reason: 'stalled',
      weightKg: bodyweight ? null : round1(current.weight * DELOAD_FACTOR),
      reps: bodyweight ? String(Math.max(1, current.top - 1)) : range(current.base, current.top),
      workingWeightKg: bodyweight ? null : current.weight,
    }
  }

  if (current.hit) {
    return {
      verdict: 'up',
      reason: bodyweight ? 'bodyweightUp' : 'allTop',
      weightKg: bodyweight ? null : round1(current.weight + input.increment),
      reps: bodyweight ? String(current.top + 1) : range(current.base, current.top),
      workingWeightKg: bodyweight ? null : current.weight,
    }
  }

  if (current.clearMiss) {
    return {
      verdict: 'down',
      reason: 'clearMiss',
      weightKg: bodyweight ? null : round1(current.weight * BACK_OFF_FACTOR),
      reps: bodyweight ? String(current.base) : range(current.base, current.top),
      workingWeightKg: bodyweight ? null : current.weight,
    }
  }

  return {
    verdict: 'hold',
    reason: 'hold',
    weightKg: bodyweight ? null : current.weight,
    reps: holdAim(current.base, current.top, current.low),
    workingWeightKg: bodyweight ? null : current.weight,
  }
}
