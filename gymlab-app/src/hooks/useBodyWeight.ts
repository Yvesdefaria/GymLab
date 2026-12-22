// Hook que gestiona el registro de peso corporal por día.
import { useCallback, useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useLiveList } from './useLiveList'
import { bodyWeightRepo } from '@/data/repositories/facades/body'
import { runUserDataWrite } from '@/data/readOnlyGuard'
import { track } from '@/lib/telemetry'
import { toLocalDateStr } from '@/domain/dates'

// Mutaciones de peso corporal (sin liveQuery propia): para pantallas que ya leen las
// entradas de la capa única (F120/PC-2, p. ej. PesoCorporalPage).
export const useBodyWeightMutations = () => {
  const addToday = useCallback(async (weightKg: number) => {
    await runUserDataWrite(undefined, async () => {
      await bodyWeightRepo.upsert({ localDate: toLocalDateStr(), weightKg })
      track('weight_logged', {})
    })
  }, [])

  const addEntry = useCallback(async (localDate: string, weightKg: number) => {
    await runUserDataWrite(undefined, async () => {
      await bodyWeightRepo.upsert({ localDate, weightKg })
      track('weight_logged', {})
    })
  }, [])

  const remove = useCallback((id: number) =>
    runUserDataWrite(undefined, () => bodyWeightRepo.delete(id)), [])

  // Upsert sin telemetría (F144.6): lo usa el cierre del onboarding, que ya emite
  // su propio evento y antes llamaba bodyWeightRepo.upsert directo.
  const upsert = useCallback((localDate: string, weightKg: number) =>
    runUserDataWrite(undefined, () => bodyWeightRepo.upsert({ localDate, weightKg })), [])

  return { addToday, addEntry, remove, upsert }
}

// Consulta todos los pesos registrados, expone el peso de hoy y operaciones de guardar/eliminar.
// Sigue siendo la vía para las pantallas que sí necesitan la lectura completa.
export const useBodyWeight = () => {
  const entries = useLiveList(() => bodyWeightRepo.getAll())

  // Entrada de peso del día actual, localizada por fecha local.
  const today = useMemo(() => {
    const t = toLocalDateStr()
    return entries.find((e) => e.localDate === t)
  }, [entries])
  const mutations = useBodyWeightMutations()

  return { entries, today, ...mutations }
}

// Peso de una fecha concreta (F144.6): consulta indexada por localDate, sin que la
// página importe bodyWeightRepo.
export const useBodyWeightForDate = (localDate: string) =>
  useLiveQuery(() => bodyWeightRepo.getByDate(localDate), [localDate])
