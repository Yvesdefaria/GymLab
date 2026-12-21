// Volumen de entrenamiento por workout, derivado de las series (sin columna cacheada).
import { useMemo } from 'react'
import { buildVolumeByWorkout } from '@/domain/volume'
import { useCompletedSets } from '@/hooks/achievements/TrainingStatsContext'

export const useWorkoutVolumes = () => {
  const sets = useCompletedSets()
  return useMemo(() => buildVolumeByWorkout(sets), [sets])
}
