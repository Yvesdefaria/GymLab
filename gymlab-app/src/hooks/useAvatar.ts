// Hook del avatar de perfil: lee y guarda `meta.avatarUri` (URL HTTPS o dataURL).
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { metaRepo } from '@/data/repositories/facades/meta'
import { META_KEYS } from '@/domain/metaKeys'
import { guardUserDataWrite } from '@/data/readOnlyGuard'

export const AVATAR_META_KEY = META_KEYS.avatarUri

export const useAvatar = () => {
  const avatarUri = useLiveQuery(() => metaRepo.getJson<string>(AVATAR_META_KEY, ''), [])

  const setAvatar = useCallback(async (uri: string) => {
    if (!guardUserDataWrite()) return
    await metaRepo.setJson(AVATAR_META_KEY, uri)
  }, [])

  return { avatarUri: avatarUri ?? '', setAvatar }
}
