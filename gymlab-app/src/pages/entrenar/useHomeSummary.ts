// Resumen del home: datos del proveedor, selector de día, semana y progreso
// (Fase 160 T3, 07c H8). Sin JSX: solo derivaciones memoizadas.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { useCompletedSets, useTrainingStats } from '@/hooks/achievements/TrainingStatsContext'
import { useExerciseCatalog } from '@/hooks/useExerciseCatalog'
import { useBodyWeight } from '@/hooks/useBodyWeight'
import { useActiveProgram } from '@/hooks/useActiveProgram'
import { useRoutineDaysWithItems } from '@/hooks/useRoutines'
import { useSettings } from '@/hooks/useSettings'
import { localizeExercise } from '@/i18n/catalog/exercises'
import { programProgressPct, trainedLocalDates, scheduledDayIndex } from '@/domain/calendar'
import { localDateOf, toLocalDateStr } from '@/domain/dates'
import { calcStreak } from '@/domain/streak'
import { buildVolumeByWorkout } from '@/domain/volume'
import { buildWeeklySummary } from '@/domain/weeklySummary'
import { sessionProgressPct } from '@/domain/sessionProgress'
import { isSafeRoutineCover } from '@/domain/safeAssetUrl'
import { formatDate } from '@/lib/intl'
import type { AppLanguage } from '@/contracts/language'

// Fallback estable para los grupos del día: evita que el memo se invalide por un
// array nuevo en cada render cuando no hay rutina o el día no está en el selector.
const EMPTY_GROUPS: string[] = []

export const useHomeSummary = () => {
  const { i18n } = useTranslation()
  const lang = i18n.language as AppLanguage

  const startedAt = useActiveWorkoutStore((s) => s.startedAt)
  // Solo derivar contadores en vez de suscribir al array completo de exercises.
  const sessionCompleted = useActiveWorkoutStore((s) =>
    s.exercises.reduce(
      (a, e) => a + e.sets.filter((st) => st.completed).length,
      0,
    ),
  )
  const sessionTotal = useActiveWorkoutStore((s) =>
    s.exercises.reduce((a, e) => a + e.sets.length, 0),
  )
  const { workouts, prs } = useTrainingStats()
  const sets = useCompletedSets()
  const { exercises: catalogExercises } = useExerciseCatalog()
  // Overlay EN del catálogo para los widgets que muestran nombres de ejercicio.
  const localizedCatalogExercises = useMemo(
    () => catalogExercises.map((e) => localizeExercise(e, lang)),
    [catalogExercises, lang],
  )
  const { entries: bodyWeightEntries } = useBodyWeight()
  const { program, routine } = useActiveProgram()
  // Fuente única de días + items del selector (F103/T8): devuelve también los días
  // crudos para el calendario y los grupos por día, sin getDays/getItems duplicados.
  const { days: routineDays, selectableDays: daysWithItems, groupsByDay } =
    useRoutineDaysWithItems(routine?.id ?? null)

  const { settings } = useSettings()

  const trainedDates = useMemo(() => trainedLocalDates(workouts), [workouts])

  // Día programado de hoy (rotatorio según el programa) y si ya se ha entrenado hoy.
  const todayIndex = program
    ? scheduledDayIndex(program, toLocalDateStr())
    : null
  const todayDay =
    todayIndex !== null && routineDays.length > 0
      ? routineDays[todayIndex % routineDays.length]
      : null
  const todayDone = todayDay ? trainedDates.has(toLocalDateStr()) : false

  // Chips del hero: grupos del día de hoy tomados del selector ya cargado (F103/T8).
  // Un día sin items no está en el mapa y devuelve [] (mismo resultado que el
  // getItems propio que había antes); el arranque sigue pasando por el selector.
  const todayGroups = useMemo(
    () =>
      todayDay ? groupsByDay.get(todayDay.id) ?? EMPTY_GROUPS : EMPTY_GROUPS,
    [todayDay, groupsByDay],
  )

  // Items del día para la lista corta de «Rutina de hoy» (máximo 3 en el componente).
  const todayItems = useMemo(() => {
    if (!todayDay) return []
    const entry = daysWithItems.find(({ day }) => day.id === todayDay.id)
    return entry?.items ?? []
  }, [todayDay, daysWithItems])

  // Racha derivada de los workouts ya cargados (una consulta menos en la home).
  const streak = useMemo(
    () => calcStreak(workouts.map(localDateOf), program?.weekdays?.length),
    [workouts, program],
  )

  const volumes = useMemo(() => buildVolumeByWorkout(sets), [sets])
  // La racha ya calculada se reutiliza acá y en recovery (una sola vez por visita).
  const weeklySummary = useMemo(
    () => buildWeeklySummary(workouts, prs, streak, volumes),
    [workouts, prs, streak, volumes],
  )
  // Volumen de la semana actual para la fila de 3 métricas: ya lo calcula weeklySummary
  // (misma semana calendario), así que no se reconstruye la serie (F139.8).
  const weeklyVolume = weeklySummary?.volume ?? 0

  const hasActiveWorkout = startedAt !== null
  const hasWorkouts = workouts.length > 0
  const showWeek = hasWorkouts || Boolean(program)

  // Atmósfera del hero: foto de la rutina activa; custom sin foto usa la predeterminada;
  // sin rutina activa se conserva la imagen genérica de gimnasio.
  const heroImage = isSafeRoutineCover(routine?.imageUrl)
    ? routine.imageUrl
    : routine
      ? "/images/routines/default.jpg"
      : "/images/home-hero.jpg"

  const programPct = useMemo(
    () =>
      programProgressPct(
        [...trainedDates],
        program ?? null,
        routine?.daysCount ?? 0,
      ),
    [trainedDates, program, routine],
  )

  // Progreso de la sesión en curso (series hechas sobre total) para el anillo de progreso.
  const sessionPct = sessionProgressPct(sessionCompleted, sessionTotal)

  // Fecha larga del header, capitalizada («Sábado 24 de octubre»).
  const dateLabel = useMemo(() => {
    const raw = formatDate(new Date(), lang, {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).replace(",", "");
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [lang])

  return {
    workouts,
    prs,
    sets,
    catalogExercises,
    localizedCatalogExercises,
    bodyWeightEntries,
    program,
    routine,
    daysWithItems,
    settings,
    trainedDates,
    todayDay,
    todayDone,
    todayGroups,
    todayItems,
    streak,
    volumes,
    weeklySummary,
    weeklyVolume,
    hasActiveWorkout,
    hasWorkouts,
    showWeek,
    heroImage,
    programPct,
    sessionPct,
    dateLabel,
  }
}

export type HomeSummary = ReturnType<typeof useHomeSummary>
