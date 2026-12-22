// Hook que gestiona los registros de pliegues cutáneos para el cálculo de grasa corporal.
import { useCallback, useMemo } from 'react'
import { useLiveList } from './useLiveList'
import { skinfoldRepo } from '@/data/repositories/facades/body'
import { runUserDataWrite } from '@/data/readOnlyGuard'
import { track } from '@/lib/telemetry'
import { toLocalDateStr } from '@/domain/dates'
import type { Sex, SkinfoldSite } from '@/domain/types'

// Datos del formulario de pliegues: sexo, edad, peso y medidas por sitio.
export interface SkinfoldFormData {
  sex: Sex
  age: number
  weightKg: number | null
  sites: Partial<Record<SkinfoldSite, number>>
}

// Consulta todos los registros, expone la entrada de hoy y operaciones de guardar/eliminar.
export const useSkinfolds = () => {
  const entries = useLiveList(() => skinfoldRepo.getAll())

  // Entrada de pliegues del día actual, buscada por fecha local.
  const today = useMemo(() => {
    const t = toLocalDateStr()
    return entries.find((e) => e.localDate === t)
  }, [entries])

  const saveToday = useCallback(async (data: SkinfoldFormData) => {
    await runUserDataWrite(undefined, async () => {
      await skinfoldRepo.upsert({ localDate: toLocalDateStr(), ...data })
      track('measurement_logged', { type: 'skinfold' })
    })
  }, [])

  const saveEntry = useCallback(async (localDate: string, data: SkinfoldFormData) => {
    await runUserDataWrite(undefined, async () => {
      await skinfoldRepo.upsert({ localDate, ...data })
      track('measurement_logged', { type: 'skinfold' })
    })
  }, [])

  const remove = useCallback((id: number) =>
    runUserDataWrite(undefined, () => skinfoldRepo.delete(id)), [])

  return { entries, today, saveToday, saveEntry, remove }
}
