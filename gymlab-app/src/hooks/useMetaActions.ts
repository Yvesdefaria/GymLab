// Acciones de la tabla meta para la UI (F144.6): la lectura reactiva sigue en
// useMetaValue; las escrituras entran por este hook para no importar el repo.
import { useCallback } from 'react'
import { metaRepo } from '@/data/repositories'

export const useMetaActions = () => {
  const getJson = useCallback(<T,>(key: string, fallback: T) => metaRepo.getJson<T>(key, fallback), [])
  const setJson = useCallback(<T,>(key: string, value: T) => metaRepo.setJson(key, value), [])
  return { getJson, setJson }
}
