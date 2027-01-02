// Perfil único del usuario en Dexie (fila fija id=1); se crea bajo demanda.
import { db } from './db'
import type { GymLabDB } from './schema'
import { newUid } from './uid'
import { markRestoreTransaction } from './syncMarks'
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
const ensureProfileUserId = async (database: GymLabDB, existing: Profile): Promise<Profile> => {
  if (existing.userId) return existing
  await database.profile.update(1, { userId: newUid() })
  return (await database.profile.get(1)) ?? existing
}

export const ensureProfileRow = async (database: GymLabDB): Promise<Profile> => {
  // Garantiza que exista el perfil; rellena userId si faltara de versiones antiguas.
  const existing = await database.profile.get(1)
  if (existing) return ensureProfileUserId(database, existing)
  const p = defaultProfile()
  try {
    // `add` y no `put`: si otro arranque o una escritura externa crea el perfil
    // entre la lectura y esta escritura, se conserva el que ya existe (nunca se
    // pisa el perfil de la persona con el de por defecto). La fila por defecto es
    // andamiaje de la cuenta: se crea sin captura en la outbox ni re-estampado.
    await database.transaction('rw', database.profile, async (tx) => {
      markRestoreTransaction(tx)
      await database.profile.add(p)
    })
    return p
  } catch (error) {
    const raced = await database.profile.get(1)
    if (raced) return ensureProfileUserId(database, raced)
    throw error
  }
}

export const profileRepo: ProfileRepository = {
  get: () => db.profile.where('id').equals(1).first(),
  ensure: () => ensureProfileRow(db),
  update: (changes) => db.profile.where('id').equals(1).modify(changes),
}
