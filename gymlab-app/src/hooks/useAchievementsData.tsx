// Capa única de datos de logros (F103/T6): ejecuta UNA sola vez el fan-out de
// liveQueries —incluido el scan en streaming de series completadas (F91)— y
// deriva stats/progreso compartidos. La monta AppShell para que el host global
// y /logros (y perfil/pasos) lean la misma fuente sin repetir el scan.
// Fase 160 (07c H1): el fan-out se expone partido por familias (training/pasos/
// cuerpo/lectura) para que una escritura no re-renderice consumidores ajenos.
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { achievementClaimRepo } from '@/data/repositories/facades/achievements'
import { bodyWeightRepo, progressPhotoRepo } from '@/data/repositories/facades/body'
import { exerciseRepo, guideRepo } from '@/data/repositories/facades/catalog'
import { metaRepo } from '@/data/repositories/facades/meta'
import { mealRepo } from '@/data/repositories/facades/nutrition'
import { activeProgramRepo } from '@/data/repositories/facades/routines'
import { prRepo, workoutRepo, workoutSetRepo } from '@/data/repositories/facades/workouts'
import { isAchievementWritesHeld } from '@/data/achievements/hold'
import { isUserDataReadOnly } from '@/data/readOnlyGuard'
import { stepsService } from '@/data/steps/stepsService'
import {
  deriveAchievementStatsCore,
  deriveAchievementStatsSteps,
  progressForAll,
  type AchievementProgress,
  type AchievementStats,
} from '@/domain/achievementProgress'
import { type Collectible } from '@/domain/achievements'
import { readModelFromClaims } from '@/domain/achievementClaimReadModel'
import {
  cycleProgressForAll,
  withoutEventProgress,
  type CycleProgress,
} from '@/domain/achievementClaims'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_CUMULATIVE_BASE_KEY,
  ACHIEVEMENT_POLICY_ACTIVATION_KEY,
  COLLECTIBLES_KEY,
} from '@/domain/achievementKeys'
import type {
  AchievementClaimRow,
  BodyWeightEntry,
  DailyStepsEntry,
  ExerciseCategory,
  MealEntry,
  MuscleGroup,
  PRRecord,
  StreakResult,
  Workout,
  WorkoutSet,
} from '@/domain/types'
import { toLocalDateStr } from '@/domain/dates'
import { useLiveListState } from './useLiveList'
import { derivePrIndexes } from './usePRs'
import { streakFromWorkouts } from './useStreak'
import {
  AchievementsReadProvider,
  type AchievementProgressContextValue,
  type AchievementsReadContextValue,
} from './achievements/AchievementsReadProvider'
import { TrainingStatsContext, type TrainingStatsContextValue } from './achievements/TrainingStatsContext'
import { StepsContext, type StepsContextValue } from './achievements/StepsContext'
import { BodyContext, type BodyContextValue } from './achievements/BodyContext'

const EMPTY_CYCLE_PROGRESS: Record<string, CycleProgress> = {}

export interface AchievementsData {
  // true cuando todas las consultas base resolvieron; el host no evalúa antes.
  ready: boolean
  workouts: Workout[]
  prs: PRRecord[]
  bestPrs: PRRecord[]
  completedSets: WorkoutSet[]
  // F158/T5: los claims son la fuente de verdad (un claim = un logro ganado
  // una vez); ids, contadores y chapas se derivan de acá.
  claims: AchievementClaimRow[]
  savedIds: string[]
  counts: Record<string, number>
  collectibles: Collectible[]
  activationLocalDate: string | null
  cycleProgress: Record<string, CycleProgress>
  stepDays: DailyStepsEntry[]
  meals: MealEntry[]
  bodyWeights: BodyWeightEntry[]
  photoCount: number
  exerciseCategories: ReadonlyMap<number, ExerciseCategory>
  exerciseMuscles: ReadonlyMap<number, MuscleGroup>
  guideCount: number
  streak: StreakResult
  stats: AchievementStats
  progress: Record<string, AchievementProgress>
}

const AchievementsDataContext = createContext<AchievementsData | null>(null)

export const AchievementsDataProvider = ({ children }: { children: ReactNode }) => {
  const [workouts, workoutsReady] = useLiveListState(() => workoutRepo.getAll())
  const [prs, prsReady] = useLiveListState(() => prRepo.getAll())
  // Mejor récord por ejercicio (e1RM) e índices derivados, compartidos con los
  // consumidores que antes llamaban usePRs.
  const prIndexes = useMemo(() => derivePrIndexes(prs), [prs])
  const { bestPrs, prMap, prByKey, prMaxWeight } = prIndexes
  // Optimización F91: completed no está indexado en Dexie, pero toCollection()
  // .filter() streamea las filas sin materializar la tabla completa antes de filtrar.
  // El querier vive en data/workoutSetRepo (F144.5): el hook no importa `db`.
  const [completedSets, setsReady] = useLiveListState(() => workoutSetRepo.getCompleted())
  // F158/T5: claims durables; el meta legacy solo aporta la fecha de activación
  // (escrita por el bootstrap) y las variantes concedidas antes de los claims.
  const [claims, claimsReady] = useLiveListState(() => achievementClaimRepo.getAll())
  const activationRaw = useLiveQuery(
    () => metaRepo.getJson<string | null>(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, null),
    []
  )
  // La barra usa la misma base y activación propia que los claims (T9a).
  const cumulativeBaseRaw = useLiveQuery(
    () => metaRepo.getJson<Record<string, number> | null>(ACHIEVEMENT_CUMULATIVE_BASE_KEY, null),
    []
  )
  const policyActivationRaw = useLiveQuery(
    () => metaRepo.getJson<Record<string, string> | null>(ACHIEVEMENT_POLICY_ACTIVATION_KEY, null),
    []
  )
  const collectiblesRaw = useLiveQuery(
    () => metaRepo.getJson<Collectible[]>(COLLECTIBLES_KEY, []),
    []
  )
  const [stepDays, stepDaysReady] = useLiveListState(() => stepsService.getAll())
  const [meals, mealsReady] = useLiveListState(() => mealRepo.getAll())
  const [bodyWeights, weightsReady] = useLiveListState(() => bodyWeightRepo.getAll())
  const program = useLiveQuery(() => activeProgramRepo.get(), [])
  // F120/PH-1: para la medida progressPhotoCount alcanza un conteo indexado. Antes se
  // materializaba toda la tabla (hasta 3 data URLs de 800px por día) solo para `.length`;
  // la lista completa se lee únicamente en las rutas que renderizan fotos.
  const photoCountRaw = useLiveQuery(() => progressPhotoRepo.count(), [])

  // F150 U7 (S11): si la primera descarga está en curso, el bootstrap espera a que termine.
  const initialPullHold = useLiveQuery(() => isAchievementWritesHeld(), [], false) ?? false
  const readModel = useMemo(
    () => readModelFromClaims(claims, collectiblesRaw ?? []),
    [claims, collectiblesRaw]
  )
  const { savedIds, counts, collectibles } = readModel

  // Catálogo de los ejercicios usados en series completadas (categorías para
  // cardio) y guías disponibles (target dinámico de guias-completas).
  const uniqueExerciseIds = useMemo(
    () => [...new Set(completedSets.map((s) => s.exerciseId))],
    [completedSets]
  )
  const [exercises, exercisesReady] = useLiveListState(() => exerciseRepo.getByIds(uniqueExerciseIds), [
    uniqueExerciseIds,
  ])
  const [guides, guidesReady] = useLiveListState(() => guideRepo.getAll())

  const exerciseCategories = useMemo(() => {
    const map = new Map<number, ExerciseCategory>()
    for (const exercise of exercises) {
      if (exercise.category) map.set(exercise.id, exercise.category)
    }
    return map
  }, [exercises])
  const exerciseMuscles = useMemo(() => {
    const map = new Map<number, MuscleGroup>()
    for (const exercise of exercises) {
      map.set(exercise.id, exercise.muscleGroup)
    }
    return map
  }, [exercises])
  const guideCount = guides.length

  // Racha histórica más larga, necesaria para los logros de racha.
  const streak = useMemo(
    () => streakFromWorkouts(workouts, program?.weekdays?.length),
    [workouts, program]
  )

  // Mismo gate que el host original: sin workouts/PRs/series/meta cargados no se
  // considera listo (evita evaluar y reconciliar con datos a medias).
  // R3-ready-gate (F103/T6): también espera exercises/guides — reconciliar con
  // los mapas de categorías/músculos vacíos o guideCount=0 corrompería medidas.
  const ready =
    workoutsReady && prsReady && setsReady && claimsReady &&
    activationRaw !== undefined && collectiblesRaw !== undefined &&
    stepDaysReady && mealsReady && weightsReady && photoCountRaw !== undefined &&
    exercisesReady && guidesReady

  // F158/T5: adopción legacy una sola vez al quedar listos los datos. Es
  // idempotente (activación + claims), así que un remontaje no duplica.
  useEffect(() => {
    if (!ready || initialPullHold || isUserDataReadOnly()) return
    void import('@/data/achievements/claimsWriter')
      .then(({ bootstrapAchievementClaims }) => bootstrapAchievementClaims())
      .catch(() => {
        // Best-effort: el próximo arranque reintenta con la misma frontera.
      })
  }, [ready, initialPullHold])

  // Bag y progreso derivados una sola vez para todos los consumidores; el reloj
  // solo aporta «días desde la primera sesión» (primer-ano).
  // F120/P2: el bag se deriva en dos memos por familia. El core (entrenos,
  // comidas, cuerpo y fotos) NO depende del histórico de pasos: una escritura de
  // dailySteps (tick de salud en /pasos) solo re-deriva las medidas de pasos.
  const coreStats = useMemo(
    () =>
      deriveAchievementStatsCore({
        workouts,
        prs,
        completedSets,
        exerciseCategories,
        guideCount,
        streak,
        now: new Date(),
        meals,
        bodyWeights,
        photoCount: photoCountRaw ?? 0,
      }),
    [workouts, prs, completedSets, exerciseCategories, guideCount, streak, meals, bodyWeights, photoCountRaw]
  )
  const stepStats = useMemo(
    () =>
      deriveAchievementStatsSteps({
        workouts,
        prs,
        completedSets,
        stepDays,
        exerciseMuscles,
        exerciseCategories,
      }),
    [workouts, prs, completedSets, stepDays, exerciseMuscles, exerciseCategories]
  )
  // Mismo shape de siempre para los consumidores: la unión de ambos bags.
  const stats = useMemo<AchievementStats>(
    () => ({ ...coreStats, ...stepStats }),
    [coreStats, stepStats]
  )
  const progress = useMemo(() => withoutEventProgress(progressForAll(stats)), [stats])

  // Progreso del ciclo actual (F158/T5): la galería lo pinta en T6. Sin
  // activación todavía no hay ventana elegible.
  const cycleProgress = useMemo(() => {
    if (activationRaw == null) return EMPTY_CYCLE_PROGRESS
    return cycleProgressForAll({
      workouts,
      completedSets,
      stepDays,
      meals,
      stats,
      cumulativeBase: cumulativeBaseRaw ?? undefined,
      policyActivation: policyActivationRaw ?? undefined,
      activationLocalDate: activationRaw,
      todayLocalDate: toLocalDateStr(),
    })
  }, [activationRaw, cumulativeBaseRaw, policyActivationRaw, workouts, completedSets, stepDays, meals, stats])

  // Familias memoizadas por separado: una escritura ajena no cambia la
  // identidad del contexto que consumen los selectores estrechos.
  const trainingValue = useMemo<TrainingStatsContextValue>(
    () => ({ workouts, prs, bestPrs, prMap, prByKey, prMaxWeight, completedSets, streak }),
    [workouts, prs, bestPrs, prMap, prByKey, prMaxWeight, completedSets, streak]
  )
  const stepsValue = useMemo<StepsContextValue>(
    () => ({ stepDays }),
    [stepDays]
  )
  const bodyValue = useMemo<BodyContextValue>(
    () => ({
      bodyWeights,
      photoCount: photoCountRaw ?? 0,
      meals,
      exerciseCategories,
      exerciseMuscles,
      guideCount,
    }),
    [bodyWeights, photoCountRaw, meals, exerciseCategories, exerciseMuscles, guideCount]
  )
  const readValue = useMemo<AchievementsReadContextValue>(
    () => ({
      claims,
      savedIds,
      counts,
      collectibles,
      activationLocalDate: activationRaw ?? null,
    }),
    [claims, savedIds, counts, collectibles, activationRaw]
  )
  const progressValue = useMemo<AchievementProgressContextValue>(
    () => ({ progress, cycleProgress, stats }),
    [progress, cycleProgress, stats]
  )

  const value = useMemo<AchievementsData>(
    () => ({
      ready,
      ...trainingValue,
      ...readValue,
      ...stepsValue,
      ...bodyValue,
      ...progressValue,
    }),
    [ready, trainingValue, readValue, stepsValue, bodyValue, progressValue]
  )

  return (
    <AchievementsDataContext.Provider value={value}>
      <AchievementsReadProvider read={readValue} progress={progressValue}>
        <TrainingStatsContext.Provider value={trainingValue}>
          <StepsContext.Provider value={stepsValue}>
            <BodyContext.Provider value={bodyValue}>
              {children}
            </BodyContext.Provider>
          </StepsContext.Provider>
        </TrainingStatsContext.Provider>
      </AchievementsReadProvider>
    </AchievementsDataContext.Provider>
  )
}

export const useAchievementsData = (): AchievementsData => {
  const value = useContext(AchievementsDataContext)
  if (!value) throw new Error('useAchievementsData requiere <AchievementsDataProvider>')
  return value
}
