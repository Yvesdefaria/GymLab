// Hook reactivo de logros (F158/T5): consume la capa única de datos y, cuando
// hay datos nuevos, delega la evaluación/escritura de claims al servicio data.
// El modal anuncia los claims insertados (incluidas repeticiones de un logro ya
// ganado); los contadores y chapas salen de los claims, no de meta.
// Fase 160 (07c H1): el pipeline de escritura vive en data/achievements/claimsWriter.
import { useEffect, useMemo, useState } from 'react'
import { type Achievement } from '@/domain/achievements'
import { type Collectible } from '@/domain/achievementCollectibles'
import {
  EVALUATION_DEBOUNCE_MS,
  evaluateAchievementClaims,
  mealProteinByDayDigest,
  stepDaysDigest,
  workoutTimesDigest,
} from '@/data/achievements/claimsWriter'
import { useAchievementsData } from './useAchievementsData'
import { takeWorkoutDerivedWriteAllowance } from '@/data/readOnlyGuard'

export {
  mealProteinByDayDigest,
  stepDaysDigest,
  workoutTimesDigest,
} from '@/data/achievements/claimsWriter'

export const useClaimsWriter = () => {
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

    const timer = window.setTimeout(() => {
      // S5: en solo lectura solo corre la evaluación derivada del entreno que se
      // guardó empezando antes del solo lectura, y solo ese pase.
      if (!takeWorkoutDerivedWriteAllowance()) return
      void evaluateAchievementClaims({
        activationLocalDate,
        workouts,
        completedSets,
        stepDays,
        meals,
        stats,
        collectibles,
        bodyWeights,
        exerciseCategories,
        exerciseMuscles,
      })
        .then((outcome) => {
          if (cancelled) return
          if (outcome.newGranted.length > 0) setNewGranted(outcome.newGranted)
          if (outcome.achievements.length === 0) return
          const fresh = outcome.achievements
          setUnlocked((prev) => [
            ...prev,
            ...fresh.filter((a) => !prev.some((p) => p.id === a.id)),
          ])
        })
        // Un fallo de persistencia se reintenta en la próxima evaluación.
        .catch(() => {})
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

export const useAchievements = useClaimsWriter
