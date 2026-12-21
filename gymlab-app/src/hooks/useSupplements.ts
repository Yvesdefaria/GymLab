import { useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { supplementRepo } from '@/data/repositories/facades/nutrition'
import type { SupplementEntry } from '@/domain/types'

export const useSupplements = () => {
  // El seed ESCRIBE y vive en el repo (F144.5), así que corre FUERA del querier de
  // useLiveQuery: Dexie 4 prohíbe escrituras dentro del querier. El liveQuery observa
  // la tabla y re-emite solo en cuanto el seed inserta las filas.
  useEffect(() => {
    void supplementRepo.ensureSeeded()
  }, [])

  const supplements = useLiveQuery(() => supplementRepo.getAll(), []) ?? []
  return {
    supplements,
    addSupplement: (s: Omit<SupplementEntry, 'id' | 'createdAt'>) => supplementRepo.add(s),
    updateSupplement: (id: number, changes: Partial<SupplementEntry>) =>
      supplementRepo.update(id, changes),
    deleteSupplement: (id: number) => supplementRepo.delete(id),
  }
}
