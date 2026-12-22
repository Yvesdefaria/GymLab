// Acciones de la tabla meta para la UI (F144.6): la lectura reactiva sigue en
// useMetaValue; las escrituras entran por este hook para no importar el repo.
import { useCallback } from 'react'
import { metaRepo } from '@/data/repositories/facades/meta'
import { isUserDataMetaKey, type MetaKey } from '@/domain/metaKeys'
import { runUserDataWrite } from '@/data/readOnlyGuard'

export const useMetaActions = () => {
  const getJson = useCallback(<T,>(key: MetaKey, fallback: T) => metaRepo.getJson<T>(key, fallback), [])
  const setJson = useCallback(<T,>(key: MetaKey, value: T) =>
    isUserDataMetaKey(key)
      ? runUserDataWrite(undefined, () => metaRepo.setJson(key, value))
      : metaRepo.setJson(key, value), [])
  return { getJson, setJson }
}
