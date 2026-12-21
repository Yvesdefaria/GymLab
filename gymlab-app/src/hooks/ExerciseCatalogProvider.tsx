// Provider único del catálogo de ejercicios (Fase 160 T2, 07c H4): una sola
// live query de exerciseRepo.getAll() compartida por todas las pantallas.
import { useMemo, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { exerciseRepo } from '@/data/repositories/facades/catalog'
import type { Exercise } from '@/domain/types'
import {
  ExerciseCatalogContext,
  type ExerciseCatalogValue,
} from './exerciseCatalogContext'

const EMPTY_EXERCISES: Exercise[] = []

export const ExerciseCatalogProvider = ({ children }: { children: ReactNode }) => {
  const result = useLiveQuery(() => exerciseRepo.getAll(), [])
  const value = useMemo<ExerciseCatalogValue>(
    () => ({ exercises: result ?? EMPTY_EXERCISES, loading: result === undefined }),
    [result],
  )
  return (
    <ExerciseCatalogContext.Provider value={value}>{children}</ExerciseCatalogContext.Provider>
  )
}
