// Botón "Repetir última sesión" del detalle de rutina: carga el último workout del día, reconstruye
// la sesión con los mismos pesos/reps (domain `buildRepeatItems`) y lanza la sesión activa.
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Repeat } from 'lucide-react'
import { useMemo } from 'react'
import { useExercisesByIds } from '@/hooks/useExerciseCatalog'
import { useLastWorkout } from '@/hooks/useLastWorkout'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { buildRepeatItems } from '@/domain/workoutRepeat'
import { guardUserDataWrite } from '@/hooks/readOnlyGuard'
import { localizeExercise } from '@/i18n/catalog/exercises'
import type { AppLanguage } from '@/contracts/language'

interface RepeatLastButtonProps {
  routineId: number
  dayId: number | null
  disabled?: boolean
}

export const RepeatLastButton = ({ routineId, dayId, disabled }: RepeatLastButtonProps) => {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as AppLanguage
  const navigate = useNavigate()
  const loadRoutineDay = useActiveWorkoutStore((s) => s.loadRoutineDay)
  const { lastWorkout, lastSets } = useLastWorkout(dayId)
  const exerciseIds = useMemo(
    () => [...new Set(lastSets.map((s) => s.exerciseId))],
    [lastSets],
  )
  const { exercises } = useExercisesByIds(exerciseIds)

  if (!lastWorkout || lastSets.length === 0 || dayId === null) return null

  // Repite la última sesión exacta (mismos pesos/reps) para el día seleccionado.
  const handleRepeat = async () => {
    if (!guardUserDataWrite()) return
    const nameMap = new Map(exercises.map((e) => [e.id, localizeExercise(e, lang).name]))
    const items = buildRepeatItems(lastSets, (id) => nameMap.get(id))
    loadRoutineDay(items, routineId, dayId)
    navigate('/entrenamiento/active')
  }

  return (
    <button
      type="button"
      onClick={() => void handleRepeat()}
      disabled={disabled}
      className="flex min-h-[44px] w-full items-center justify-center gap-2 text-[11px] text-muted transition-colors hover:text-fg disabled:opacity-50"
    >
      <Repeat className="size-4" />
      {t('rutinas.detalle.repetirUltima')}
    </button>
  )
}