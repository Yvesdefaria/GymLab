// Pipeline de evaluación y escritura de claims de logros (Fase 160 · 07c H1):
// saca la escritura de la UI para que el servicio pueda evaluar y persistir sin
// montar AchievementsHost. Mantiene el debounce (600 ms) en el hook mínimo y
// preserva el orden: bases -> candidatos -> claimIfAbsent -> anuncios.
import { achievementClaimRepo } from '@/data/repositories/facades/achievements'
import { metaRepo } from '@/data/repositories/facades/meta'
import { db } from '@/data/repositories/dexie/db'
import {
  ensureAchievementClaimsBootstrapped,
  type BootstrapResult,
} from '../achievementClaimsBootstrap'
import { getAchievement, type Achievement } from '@/domain/achievements'
import {
  cumulativeBaseFromStats,
  evaluateClaimCandidates,
  policyActivationDates,
  prBaseFrom,
} from '@/domain/achievementClaims'
import {
  grantedCollectibles,
  mergeCollectibles,
  newCollectibleDelta,
  type Collectible,
} from '@/domain/achievementCollectibles'
import { countsFromClaims } from '@/domain/achievementClaimReadModel'
import {
  daysSinceFirstWorkout,
  daysSinceFirstWorkoutTotal,
  type AchievementStats,
} from '@/domain/achievementProgress'
import {
  ACHIEVEMENT_CUMULATIVE_BASE_KEY,
  ACHIEVEMENT_POLICY_ACTIVATION_KEY,
  ACHIEVEMENT_PR_BASE_KEY,
} from '@/domain/achievementKeys'
import { toLocalDateStr } from '@/domain/dates'
import { isAchievementWritesHeld } from './hold'

import type {
  AchievementClaimRow,
  BodyWeightEntry,
  DailyStepsEntry,
  ExerciseCategory,
  MealEntry,
  MuscleGroup,
  Workout,
  WorkoutSet,
} from '@/domain/types'

// Guardar una sesión escribe workouts, series y PRs en una ráfaga de
// mutaciones Dexie; evaluamos tras un debounce para no escribir claims con una
// lista parcial de candidatos.
export const EVALUATION_DEBOUNCE_MS = 600

// Digests del key de cambio: capturan ediciones que conservan longitudes y
// totales pero cambian la DISTRIBUCIÓN que miden las medidas de ciclo.

// Pasos por día (fecha:pasos:distancia): 4 de las 5 medidas de pasos y
// pasos-50km dependen de cómo se reparte el total entre días.
export const stepDaysDigest = (stepDays: DailyStepsEntry[]): string =>
  stepDays.map((d) => `${d.localDate}:${d.steps}:${d.distanceKm ?? 0}`).join('|')

// Inicio/fin por sesión: longestSessionMin depende de los instantes reales.
export const workoutTimesDigest = (workouts: Workout[]): string =>
  workouts.map((w) => `${w.startedAt}:${w.finishedAt ?? ''}`).join('|')

// Proteína total por día (fecha:gramos): maxDailyProteinG mira el pico diario,
// no el total global.
export const mealProteinByDayDigest = (meals: MealEntry[]): string => {
  const byDay = new Map<string, number>()
  for (const meal of meals) {
    const protein = meal.items.reduce((sum, item) => sum + item.proteinG, 0)
    byDay.set(meal.localDate, (byDay.get(meal.localDate) ?? 0) + protein)
  }
  return [...byDay.entries()].map(([date, protein]) => `${date}:${protein}`).join('|')
}

export interface ClaimEvaluationSnapshot {
  activationLocalDate: string
  workouts: Workout[]
  completedSets: WorkoutSet[]
  stepDays: DailyStepsEntry[]
  meals: MealEntry[]
  stats: AchievementStats
  collectibles: Collectible[]
  // F150 T4b (D3, L9): datos completos para recalcular stats solo con las filas
  // remotas cuando hay marcas de origen.
  bodyWeights?: BodyWeightEntry[]
  exerciseCategories?: ReadonlyMap<number, ExerciseCategory>
  exerciseMuscles?: ReadonlyMap<number, MuscleGroup>
}

export interface ClaimEvaluationOutcome {
  inserted: AchievementClaimRow[]
  achievements: Achievement[]
  newGranted: Collectible[]
}

const EMPTY_OUTCOME: ClaimEvaluationOutcome = {
  inserted: [],
  achievements: [],
  newGranted: [],
}

const readAchievementSilenceBefore = async (): Promise<number | null> => {
  try {
    const row = (await db.table('syncState').get('achievementSilence')) as
      | { achievementSilentBefore?: unknown }
      | undefined
    if (typeof row?.achievementSilentBefore !== 'string') return null
    const ms = Date.parse(row.achievementSilentBefore)
    return Number.isFinite(ms) ? ms : null
  } catch {
    return null
  }
}

const parseActivityTime = (value: unknown): number | null => {
  if (typeof value !== 'string' || value === '') return null
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? Date.parse(`${value}T00:00:00.000Z`)
    : Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

// Hora de la actividad contribuyente más reciente (misma fuente que el filtro de
// origen): si es anterior al cierre de la primera descarga/vínculo, el pasado se
// guarda sin celebrar.
const latestContributingActivityMs = (snapshot: ClaimEvaluationSnapshot): number | null => {
  let latest: number | null = null
  const consider = (...values: unknown[]): void => {
    for (const value of values) {
      const ms = parseActivityTime(value)
      if (ms !== null && (latest === null || ms > latest)) latest = ms
    }
  }
  for (const workout of snapshot.workouts) {
    consider(workout.startedAt, workout.finishedAt, workout.localDate)
  }
  for (const set of snapshot.completedSets) {
    consider(set.createdAt, set.updatedAt)
  }
  for (const day of snapshot.stepDays) {
    consider(day.localDate, day.syncedAt, day.updatedAt)
  }
  for (const meal of snapshot.meals) {
    consider(meal.localDate, meal.createdAt, meal.updatedAt)
  }
  for (const weight of snapshot.bodyWeights ?? []) {
    consider(weight.localDate, weight.createdAt, weight.updatedAt)
  }
  return latest
}

// F150 T4i (S13): solo se escribe una base cuando su contenido cambia de verdad.
// Compara valores normalizados (orden de claves indiferente), no solo el número
// de claves: reevaluar al abrir la app no puede encolar cambios.
const normalizeValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalizeValue)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = normalizeValue((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

const sameValue = (a: unknown, b: unknown): boolean =>
  JSON.stringify(normalizeValue(a)) === JSON.stringify(normalizeValue(b))

export const evaluateAchievementClaims = async (
  snapshot: ClaimEvaluationSnapshot,
): Promise<ClaimEvaluationOutcome> => {
  // F150 U7 (S11): no crear bases ni reclamar nada antes de la primera descarga.
  if (await isAchievementWritesHeld()) return EMPTY_OUTCOME
  // R3-stale-now: `stats` congela `now`; la evaluación del logro primer-ano
  // necesita el reloj fresco, igual que antes.
  const now = new Date()
  const { activationLocalDate, workouts, completedSets, stepDays, meals, stats, collectibles } =
    snapshot
  const freshStats = {
    ...stats,
    daysSinceFirstWorkout: daysSinceFirstWorkout(workouts, now),
    daysSinceFirstWorkoutTotal: daysSinceFirstWorkoutTotal(workouts, now),
  }
  // Base acumulativa: se captura una vez al activar para no premiar el
  // historial previo. Si aparece una política nueva, su medida arranca acá.
  const currentBase = cumulativeBaseFromStats(freshStats)
  const storedBase = await metaRepo.getJson<Record<string, number> | null>(
    ACHIEVEMENT_CUMULATIVE_BASE_KEY,
    null,
  )
  const cumulativeBase = { ...currentBase, ...(storedBase ?? {}) }
  if (!storedBase || !sameValue(cumulativeBase, storedBase)) {
    await metaRepo.setJson(ACHIEVEMENT_CUMULATIVE_BASE_KEY, cumulativeBase)
  }

  // Activación propia de las políticas nuevas (T9a): arrancan hoy para no
  // re-pagar días que ya se ganaron como `:once` antes de ser repetibles.
  const todayLocalDate = toLocalDateStr()
  const storedActivation = await metaRepo.getJson<Record<string, string> | null>(
    ACHIEVEMENT_POLICY_ACTIVATION_KEY,
    null,
  )
  const policyActivation = policyActivationDates(storedActivation, todayLocalDate)
  if (!storedActivation || !sameValue(policyActivation, storedActivation)) {
    await metaRepo.setJson(ACHIEVEMENT_POLICY_ACTIVATION_KEY, policyActivation)
  }

  // Base de pr-10kg (T10): récord por ejercicio al activar; un ejercicio
  // nuevo arranca en su primer peso cargado.
  const storedPrBase = await metaRepo.getJson<Record<string, number> | null>(
    ACHIEVEMENT_PR_BASE_KEY,
    null,
  )
  const prBase = prBaseFrom(storedPrBase, completedSets)
  if (!storedPrBase || !sameValue(prBase, storedPrBase)) {
    await metaRepo.setJson(ACHIEVEMENT_PR_BASE_KEY, prBase)
  }

  const candidates = evaluateClaimCandidates({
    workouts,
    completedSets,
    stepDays,
    meals,
    stats: freshStats,
    cumulativeBase,
    policyActivation,
    prBase,
    activationLocalDate,
    todayLocalDate,
  })
  if (candidates.length === 0) return EMPTY_OUTCOME

  // D3/L9: si hay marcas de origen remoto, se evalúa además con SOLO esas
  // filas (mismos bases y activación) y se descarta lo que el remoto ya cumple
  // solo. Lo demás se reclama; se celebra solo si la última actividad es local.
  // El filtro vive en un módulo cargado de forma diferida.
  let claimCandidates = candidates
  let celebrate = true
  try {
    if ((await db.syncState.where('key').startsWith('origin:').count()) > 0) {
      const filter = await import('./originFilter')
      const result = await filter.excludeRemoteSatisfied({
        snapshot,
        now,
        cumulativeBase,
        policyActivation,
        prBase,
        activationLocalDate,
        todayLocalDate,
        candidates,
      })
      claimCandidates = result.candidates
      celebrate = result.celebrate
    }
  } catch {
    claimCandidates = candidates
    celebrate = true
  }
  if (celebrate) {
    const silentBefore = await readAchievementSilenceBefore()
    if (silentBefore !== null) {
      const latest = latestContributingActivityMs(snapshot)
      if (latest !== null && latest <= silentBefore) celebrate = false
    }
  }
  if (claimCandidates.length === 0) return EMPTY_OUTCOME

  // Idempotente: un segundo pase no inserta nada ni anuncia nada.
  const { inserted } = await achievementClaimRepo.claimIfAbsent(claimCandidates)
  if (inserted.length === 0) return EMPTY_OUTCOME
  if (!celebrate) return { inserted, achievements: [], newGranted: [] }

  // Chapas nuevas: contadores frescos de la tabla completa (el `counts` del
  // render puede ser previo a la adopción legacy) menos lo recién insertado.
  const allClaims = await achievementClaimRepo.getAll()
  const nextCounts = countsFromClaims(allClaims)
  const prevCounts = { ...nextCounts }
  for (const claim of inserted) {
    prevCounts[claim.achievementId] = (prevCounts[claim.achievementId] ?? 1) - 1
  }
  const variantDelta = newCollectibleDelta(
    mergeCollectibles([...collectibles], grantedCollectibles(prevCounts)),
    grantedCollectibles(nextCounts),
  )

  // Un claim insertado se anuncia aunque el logro ya estuviera desbloqueado
  // (las repeticiones se celebran); solo se deduplica dentro de la cola.
  const ids = [...new Set(inserted.map((claim) => claim.achievementId))]
  const achievements = ids
    .map((id) => getAchievement(id))
    .filter((achievement): achievement is Achievement => Boolean(achievement))

  return { inserted, achievements, newGranted: variantDelta }
}

// Adopción legacy una sola vez al quedar listos los datos. Es idempotente
// (activación + claims), así que un remontaje no duplica.
export const bootstrapAchievementClaims = async (
  todayLocalDate: string = toLocalDateStr(),
): Promise<BootstrapResult> => {
  if (await isAchievementWritesHeld()) {
    return { activationLocalDate: '', inserted: 0, reusedActivation: false }
  }
  return ensureAchievementClaimsBootstrapped({
    claimRepo: achievementClaimRepo,
    meta: metaRepo,
    todayLocalDate,
  })
}
