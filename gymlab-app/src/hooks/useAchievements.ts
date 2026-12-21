// Hook reactivo de logros (F158/T5): consume la capa única de datos y, cuando
// hay datos nuevos, evalúa candidatos de claim y persiste SOLO los que faltan.
// El modal anuncia los claims insertados (incluidas repeticiones de un logro ya
// ganado); los contadores y chapas salen de los claims, no de meta.
import { useEffect, useMemo, useState } from 'react'
import { achievementClaimRepo } from '@/data/repositories/facades/achievements'
import { metaRepo } from '@/data/repositories/facades/meta'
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
import { daysSinceFirstWorkout, daysSinceFirstWorkoutTotal } from '@/domain/achievementProgress'
import {
  ACHIEVEMENT_CUMULATIVE_BASE_KEY,
  ACHIEVEMENT_POLICY_ACTIVATION_KEY,
  ACHIEVEMENT_PR_BASE_KEY,
} from '@/domain/achievementKeys'
import { toLocalDateStr } from '@/domain/dates'
import type { DailyStepsEntry, MealEntry, Workout } from '@/domain/types'
import { useAchievementsData } from './useAchievementsData'

// Guardar una sesión escribe workouts, series y PRs en una ráfaga de
// mutaciones Dexie; evaluamos tras un debounce para no escribir claims con una
// lista parcial de candidatos.
const EVALUATION_DEBOUNCE_MS = 600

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

export const useAchievements = () => {
  const [unlocked, setUnlocked] = useState<Achievement[]>([])
  const [newGranted, setNewGranted] = useState<Collectible[]>([])

  const {
    ready,
    workouts,
    prs,
    completedSets,
    counts,
    collectibles,
    activationLocalDate,
    stepDays,
    meals,
    bodyWeights,
    photoCount,
    exerciseCategories,
    exerciseMuscles,
    guideCount,
    streak,
    stats,
  } = useAchievementsData()

  // Firma con primitivas (no objetos): el efecto solo corre cuando cambia de
  // verdad algún dato que afecta a los candidatos, evitando loops de re-render.
  // F120/A4: memoizada sobre los arrays fuente; sin esto cada render del host
  // (navegación, contexto) reconstruía digests O(steps + meals + workouts).
  const signature = useMemo(
    () =>
      [
        ready,
        workouts.length,
        prs.length,
        completedSets.length,
        streak.longestStreak,
        exerciseCategories.size,
        guideCount,
        // Pasos: digest por día — count + total no ven una edición compensatoria
        // (9.999+1 → 10.000+0) que sí cambia las medidas de distribución.
        stepDaysDigest(stepDays),
        // Sesiones: los instantes alimentan longestSessionMin (la longitud no los ve).
        workoutTimesDigest(workouts),
        // Comidas/peso/fotos (F109.2): además de la longitud, las fechas y la
        // proteína total detectan ediciones de una comida sin alta nueva.
        meals.length,
        meals.reduce((sum, m) => sum + m.items.reduce((s, i) => s + i.proteinG, 0), 0),
        meals.map((m) => m.localDate).join(','),
        // Proteína por día: el pico diario depende de la distribución, no del total.
        mealProteinByDayDigest(meals),
        bodyWeights.length,
        // F120/PH-1: conteo liviano; la firma no necesita materializar las fotos.
        photoCount,
      ].join('|'),
    [ready, workouts, prs, completedSets, streak, exerciseCategories, guideCount, stepDays, meals, bodyWeights, photoCount]
  )

  useEffect(() => {
    if (!ready || activationLocalDate === null) return
    let cancelled = false

    const evaluate = async () => {
      // R3-stale-now: `stats` congela `now`; la evaluación del logro primer-ano
      // necesita el reloj fresco, igual que antes.
      const now = new Date()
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
      if (!storedBase || Object.keys(cumulativeBase).length !== Object.keys(storedBase).length) {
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
      if (
        !storedActivation ||
        Object.keys(policyActivation).length !== Object.keys(storedActivation).length
      ) {
        await metaRepo.setJson(ACHIEVEMENT_POLICY_ACTIVATION_KEY, policyActivation)
      }

      // Base de pr-10kg (T10): récord por ejercicio al activar; un ejercicio
      // nuevo arranca en su primer peso cargado.
      const storedPrBase = await metaRepo.getJson<Record<string, number> | null>(
        ACHIEVEMENT_PR_BASE_KEY,
        null,
      )
      const prBase = prBaseFrom(storedPrBase, completedSets)
      if (!storedPrBase || Object.keys(prBase).length !== Object.keys(storedPrBase).length) {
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
      if (candidates.length === 0) return

      // Idempotente: un segundo pase no inserta nada ni anuncia nada.
      const { inserted } = await achievementClaimRepo.claimIfAbsent(candidates)
      if (cancelled || inserted.length === 0) return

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
      if (variantDelta.length > 0) setNewGranted(variantDelta)

      // Un claim insertado se anuncia aunque el logro ya estuviera desbloqueado
      // (las repeticiones se celebran); solo se deduplica dentro de la cola.
      const ids = [...new Set(inserted.map((claim) => claim.achievementId))]
      const fresh = ids
        .map((id) => getAchievement(id))
        .filter((achievement): achievement is Achievement => Boolean(achievement))
      setUnlocked((prev) => [
        ...prev,
        ...fresh.filter((a) => !prev.some((p) => p.id === a.id)),
      ])
    }

    const timer = window.setTimeout(() => {
      // Un fallo de persistencia se reintenta en la próxima evaluación.
      void evaluate().catch(() => {})
    }, EVALUATION_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // stats y exerciseMuscles viven en la capa única: cambian cuando cambia la
    // firma o el mapa muscular, igual que antes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, exerciseMuscles, activationLocalDate])

  // Cerrar el modal también descarta el anuncio de variantes pendientes para
  // que un re-logro posterior no re-anuncie una variante ya consumida.
  const dismiss = () => {
    setUnlocked([])
    setNewGranted([])
  }

  return { achievements: unlocked, dismiss, counts, newGranted }
}
