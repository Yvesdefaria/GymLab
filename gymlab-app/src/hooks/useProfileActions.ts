// Acciones de perfil para la UI (F144.6): el perfil se lee con useProfile;
// las escrituras entran por este hook para no importar el repositorio.
import { useCallback } from 'react'
import { profileRepo } from '@/data/repositories/facades/meta'
import { guardUserDataWrite, runUserDataWrite } from '@/data/readOnlyGuard'

export const useProfileActions = () => {
  const ensure = useCallback(() => {
    if (!guardUserDataWrite()) return Promise.resolve(undefined as never)
    return profileRepo.ensure()
  }, [])
  const update = useCallback((changes: Parameters<typeof profileRepo.update>[0]) =>
    runUserDataWrite(undefined, () => profileRepo.update(changes)), [])
  return { ensure, update }
}
