import { useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { periodizationRepo } from '@/data/repositories/facades/routines'

export const usePeriodization = () => {
  const plans = useLiveQuery(() => periodizationRepo.getAll(), []) ?? []
  const activePlan = plans.find((p) => p.isActive) ?? null
  // Acciones (F144.6): la UI no importa periodizationRepo.
  const createPlan = useCallback(
    (plan: Parameters<typeof periodizationRepo.create>[0]) => periodizationRepo.create(plan),
    [],
  )
  const updatePlan = useCallback(
    (id: number, changes: Parameters<typeof periodizationRepo.update>[1]) => periodizationRepo.update(id, changes),
    [],
  )
  const deletePlan = useCallback((id: number) => periodizationRepo.delete(id), [])
  const setActivePlan = useCallback((id: number) => periodizationRepo.setActive(id), [])
  return { plans, activePlan, createPlan, updatePlan, deletePlan, setActivePlan }
}
