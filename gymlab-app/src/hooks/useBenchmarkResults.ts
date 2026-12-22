// Hook que consulta los resultados de benchmark tests de fuerza.
import { useCallback, useMemo } from 'react'
import { useLiveList } from './useLiveList'
import { benchmarkRepo } from '@/data/repositories/facades/catalog'
import { runUserDataWrite } from '@/data/readOnlyGuard'
import type { BenchmarkResult } from '@/domain/types'

export const useBenchmarkResults = () => {
  const results = useLiveList(() => benchmarkRepo.getAll())
  const byExercise = useMemo(
    () => {
      const map = new Map<string, BenchmarkResult[]>()
      for (const r of results) {
        const arr = map.get(r.exercise) ?? []
        arr.push(r)
        map.set(r.exercise, arr)
      }
      return map
    },
    [results],
  )
  const addResult = useCallback(
    (result: Parameters<typeof benchmarkRepo.add>[0]) =>
      runUserDataWrite(0, () => benchmarkRepo.add(result)),
    [],
  )
  return { results, byExercise, addResult }
}
