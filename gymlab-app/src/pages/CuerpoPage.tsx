// Página /cuerpo (F132.5): mapa muscular como héroe, selector frente/espalda,
// detalle del músculo en hairline y filas hacia peso y fotos. El mapa conserva
// la fatiga (no volumen) para no duplicar la tab Cuerpo de Estadísticas.
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { AppHeader } from '@/components/layout/AppHeader'
import { BackLink } from '@/components/ui/BackLink'
import { InfoTip } from '@/components/ui/InfoTip'
import { MuscleDummy } from '@/components/body/MuscleDummy'
import { CuerpoLinks } from '@/components/body/CuerpoLinks'
import { CuerpoSelected } from '@/components/body/CuerpoSelected'
import { useExerciseCatalog } from '@/hooks/useExerciseCatalog'
import { useTrainingStats } from '@/hooks/achievements/TrainingStatsContext'
import { useBodyData } from '@/hooks/achievements/BodyContext'
import { useMetaValue } from '@/hooks/useMetaValue'
import { useExerciseMuscles } from '@/hooks/useExerciseMuscles'
import { BODY_SEX_KEY } from '@/domain/profileMeta'
import { fatigueByMuscle, groupLevelsFromMuscles, lastTrainedByMuscle, muscleFatigueLevelOf } from '@/domain/muscleFatigue'
import { fatigueCounts } from '@/domain/bodyProgress'
import { MUSCLE_GROUPS } from '@/domain/catalog'
import { MUSCLE_SLUGS, type MuscleSlug } from '@/domain/muscleMap'
import { urlEnum, useUrlState } from '@/hooks/useUrlState'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import type { FatigueLevel, MuscleGroup, Sex } from '@/domain/types'
import { diffLocalDays, toLocalDateStr } from '@/domain/dates'

// Vista y músculo en la URL (F134/T3): sobreviven a abrir un detalle y volver.
const CUERPO_URL = {
  view: urlEnum('vista', ['front', 'back'] as const, 'front'),
  muscle: urlEnum('musculo', MUSCLE_GROUPS, null),
}

export const CuerpoPage = () => {
  const { t } = useTranslation()
  const [url, setUrl] = useUrlState(CUERPO_URL)
  const view = url.view ?? 'front'
  const setView = (value: 'front' | 'back') => setUrl({ view: value })
  const selected = url.muscle
  const setSelected = (value: MuscleGroup | null) => setUrl({ muscle: value })
  // Restaura el scroll al volver de un detalle (F134/T4).
  useScrollRestoration()

  const { musclesForWorkoutExercise } = useExerciseMuscles()
  const { exercises } = useExerciseCatalog()
  // Silueta acorde al sexo del perfil; sin dato, la masculina (igual que el default del producto).
  const bodySex = useMetaValue<Sex | null>(BODY_SEX_KEY, null)
  // Workouts y series completadas vienen de la capa única; el mapa muscular ya está
  // resuelto ahí (exerciseMuscles), así que no se reconstruye desde el catálogo.
  const { workouts, completedSets } = useTrainingStats()
  const { exerciseMuscles } = useBodyData()

  // Fatiga por músculo: dosis acumulada con decaimiento, no horas desde el último entreno.
  // El reparto sale del snapshot congelado del entreno y, si no hay, del catálogo actual.
  const exercisesById = useMemo(() => new Map(exercises.map((e) => [e.id, e] as const)), [exercises])
  const workoutsById = useMemo(() => new Map(workouts.map((w) => [w.id, w] as const)), [workouts])
  const musclesFatigue = useMemo(
    () =>
      fatigueByMuscle(completedSets, workoutsById, (exerciseId, workout) => {
        const exercise = exercisesById.get(exerciseId)
        return exercise ? musclesForWorkoutExercise(workout.muscleSnapshot, exercise) : {}
      }),
    [completedSets, workoutsById, exercisesById, musclesForWorkoutExercise],
  )
  const slugLevels = useMemo(() => {
    const levels: Partial<Record<MuscleSlug, FatigueLevel>> = {}
    for (const slug of MUSCLE_SLUGS) {
      const level = muscleFatigueLevelOf(musclesFatigue[slug])
      if (level) levels[slug] = level
    }
    return levels
  }, [musclesFatigue])
  // El grupo vale lo que su músculo más fatigado: el detalle no inventa un dato de grupo.
  const fatigue = useMemo(() => groupLevelsFromMuscles(slugLevels), [slugLevels])
  const counts = useMemo(() => fatigueCounts(slugLevels, MUSCLE_SLUGS), [slugLevels])
  // Último día por grupo, para el «hace X días» del detalle.
  const lastBy = useMemo(
    () => lastTrainedByMuscle(workouts, completedSets, exerciseMuscles),
    [workouts, completedSets, exerciseMuscles],
  )

  // Detalle del músculo seleccionado: ejercicios del grupo y días desde el último entreno.
  const groupExercises = selected
    ? exercises.filter((e) => e.muscleGroup === selected)
    : []

  const lastDate = selected ? lastBy[selected] ?? null : null
  const lastDateStr = lastDate ? toLocalDateStr(lastDate) : null
  const daysAgo = lastDateStr ? diffLocalDays(lastDateStr, toLocalDateStr()) : null

  // Resumen honesto: los grupos sin datos no cuentan como recuperados.
  const summary = useMemo(() => {
    if (counts.noData === MUSCLE_SLUGS.length) return t('cuerpo.sinDatosFatiga')
    const parts: string[] = []
    if (counts.fresh) parts.push(t('cuerpo.recuperados', { count: counts.fresh }))
    if (counts.warm) parts.push(t('cuerpo.activos', { count: counts.warm }))
    if (counts.fatigued) parts.push(t('cuerpo.fatigados', { count: counts.fatigued }))
    if (counts.sore) parts.push(t('cuerpo.muyRecientes', { count: counts.sore }))
    if (counts.noData) parts.push(t('cuerpo.sinDatosCount', { count: counts.noData }))
    return parts.join(' · ')
  }, [counts, t])

  return (
    <div>
      <AppHeader
        kicker={t('cuerpo.kicker')}
        title={t('cuerpo.titulo')}
        actions={<InfoTip id="cuerpoFatiga" />}
      />
      <div className="px-4 pb-24">
        <BackLink to="/mas" />

        <div
          role="group"
          aria-label={t('cuerpo.vistaAria')}
          className="mb-2 mt-1 grid grid-cols-2 gap-1 rounded-xl border border-border/40 p-1"
        >
          {(['front', 'back'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
                view === v ? 'bg-gold/12 text-gold-bright' : 'text-muted'
              }`}
            >
              {v === 'front' ? t('cuerpo.frente') : t('cuerpo.espalda')}
            </button>
          ))}
        </div>

        <MuscleDummy
          fatigue={fatigue}
          slugLevels={slugLevels}
          view={view}
          body={bodySex ?? 'male'}
          selected={selected}
          onSelect={(mg) => setSelected(selected === mg ? null : mg)}
        />
        <p className="mt-1 text-center text-[10px] text-muted">{summary}</p>

        <CuerpoSelected
          selected={selected}
          fatigue={fatigue}
          lastDate={lastDateStr}
          daysAgo={daysAgo}
          exercises={groupExercises}
        />

        <CuerpoLinks />
      </div>
    </div>
  )
}
