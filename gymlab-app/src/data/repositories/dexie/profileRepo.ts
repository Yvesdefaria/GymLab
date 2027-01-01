// Perfil único del usuario en Dexie (fila fija id=1); se crea bajo demanda.
import { db } from './db'
import type { GymLabDB } from './schema'
import { newUid } from './uid'
import type { ProfileRepository } from '../types'
import type { Profile } from '@/domain/types'
import { DEFAULT_PROFILE_NAME, DEFAULT_WEEKLY_GOAL } from '@/domain/accountCohort'

// Perfil por defecto para usuarios nuevos.
const defaultProfile = (): Profile => ({
  id: 1,
  displayName: DEFAULT_PROFILE_NAME,
  weeklyGoal: DEFAULT_WEEKLY_GOAL,
  createdAt: new Date().toISOString(),
  userId: newUid(),
})

// F150 U7 T4b (L9): abrir la cuenta completa `userId` (campo de dispositivo) sin
// tocar `updatedAt` ni encolar; si no, un teléfono viejo subiría su perfil como el
// más reciente y pisaría la edición hecha en otro teléfono.
export const ensureProfileRow = async (database: GymLabDB): Promise<Profile> => {
  // Garantiza que exista el perfil; rellena userId si faltara de versiones antiguas.
  const existing = await database.profile.get(1)
  if (existing) {
    if (!existing.userId) {
      await database.profile.update(1, { userId: newUid() })
      return (await database.profile.get(1))!
    }
    return existing
  }
  const p = defaultProfile()
  await database.profile.put(p)
  return p
}

export const profileRepo: ProfileRepository = {
  get: () => db.profile.where('id').equals(1).first(),
  ensure: () => ensureProfileRow(db),
  update: (changes) => db.profile.where('id').equals(1).modify(changes),
}
