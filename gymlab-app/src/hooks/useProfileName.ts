// Hook del nombre/alias del perfil: lee y guarda `meta.profileName` (texto plano).
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { metaRepo } from '@/data/repositories/facades/meta'
import { PROFILE_NAME_KEY } from '@/domain/profileMeta'
import { guardUserDataWrite } from '@/data/readOnlyGuard'

export const useProfileName = () => {
  const name = useLiveQuery(() => metaRepo.getJson<string>(PROFILE_NAME_KEY, ''), [])

  const setName = useCallback(async (value: string) => {
    if (!guardUserDataWrite()) return
    await metaRepo.setJson(PROFILE_NAME_KEY, value)
  }, [])

  return { name: name ?? '', setName }
}
