// F148.3: arma el snapshot de datos del usuario con conteos (nunca carga tablas enteras)
// y registra la cohorte de cuentas una sola vez en `meta` (clave del dispositivo).
import { META_KEYS } from '@/domain/metaKeys'
import { db } from './db'
import { CUSTOM_ID_BASE } from './routineRepo'
import {
  ACCOUNT_COHORT_META_KEY,
  classifyCohort,
  parseStoredCohort,
  USER_DATA_TABLES,
  USER_META_KEYS,
  type StoredCohort,
  type UserDataSnapshot,
  type UserDataTable,
} from '@/domain/accountCohort'

const snapshotTables = () => [
  ...USER_DATA_TABLES.map((t) => db.table(t)),
  db.routines,
  db.activeProgram,
  db.supplements,
  db.profile,
  db.meta,
]

const readSnapshot = async (): Promise<UserDataSnapshot> => {
  const counts = await Promise.all(USER_DATA_TABLES.map((t) => db.table(t).count()))
  const userRowCounts = Object.fromEntries(
    USER_DATA_TABLES.map((t, i) => [t, counts[i]]),
  ) as Record<UserDataTable, number>
  const [customRoutines, activePrograms, supplements, profile, metaRows] = await Promise.all([
    db.routines.where('id').aboveOrEqual(CUSTOM_ID_BASE).count(),
    db.activeProgram.count(),
    db.supplements.count(),
    db.profile.get(1),
    db.meta.bulkGet([...USER_META_KEYS]),
  ])
  const userMetaKeys = metaRows
    .filter((row) => row !== undefined)
    // onboardingDone solo cuenta cuando el wizard terminó (se guarda como JSON `true`).
    .filter((row) => row.key !== META_KEYS.onboardingDone || row.value === 'true')
    .map((row) => row.key)
  return {
    userRowCounts,
    customRoutines,
    activeProgram: activePrograms > 0,
    supplements,
    profile: profile ? { displayName: profile.displayName, weeklyGoal: profile.weeklyGoal } : null,
    userMetaKeys,
  }
}

export const accountCohortRepo = {
  snapshot: (): Promise<UserDataSnapshot> => db.transaction('r', snapshotTables(), readSnapshot),

  getStored: async (): Promise<StoredCohort | null> =>
    parseStoredCohort((await db.meta.get(ACCOUNT_COHORT_META_KEY))?.value),

  // Decide la cohorte solo si no hay una guardada válida; la transacción rw evita que
  // dos arranques concurrentes guarden cohortes distintas.
  decideOnce: (now: Date, appVersion: string): Promise<StoredCohort> =>
    db.transaction('rw', snapshotTables(), async () => {
      const existing = parseStoredCohort((await db.meta.get(ACCOUNT_COHORT_META_KEY))?.value)
      if (existing) return existing
      const stored: StoredCohort = {
        cohort: classifyCohort(await readSnapshot()),
        decidedAt: now.toISOString(),
        appVersion,
      }
      await db.meta.put({ key: ACCOUNT_COHORT_META_KEY, value: JSON.stringify(stored) })
      return stored
    }),
}
