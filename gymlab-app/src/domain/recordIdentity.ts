// F150 U2: identidad estable de cada registro que viaja (C3/C4/C8).
// Fuente única de la clave natural por tabla; la usan el motor de identidad (148.6)
// y el motor de sync (push/pull). Los datos de identidad no se guardan aparte: se
// derivan de la fila con esta regla.
import type { TableName } from './tableRegistry'
import { SUPPLEMENT_SEED } from './supplements'

export type IdentityKind =
  | 'uid'
  | 'local_date'
  | 'claim_key'
  | 'singleton'
  | 'exercise_note'
  | 'meta_key'
  | 'supplement'

export interface SyncTableIdentity {
  readonly table: TableName
  readonly kind: IdentityKind
}

// Orden y contenido equivalentes a public.sync_tables en el servidor (guard de paridad).
export const SYNC_TABLE_IDENTITIES: readonly SyncTableIdentity[] = [
  { table: 'workouts', kind: 'uid' },
  { table: 'workoutSets', kind: 'uid' },
  { table: 'routines', kind: 'uid' },
  { table: 'routineDays', kind: 'uid' },
  { table: 'routineItems', kind: 'uid' },
  { table: 'bodyWeight', kind: 'local_date' },
  { table: 'profile', kind: 'singleton' },
  { table: 'bodyMeasurements', kind: 'local_date' },
  { table: 'skinfolds', kind: 'local_date' },
  { table: 'dailySteps', kind: 'local_date' },
  { table: 'mealEntries', kind: 'uid' },
  { table: 'foods', kind: 'uid' },
  { table: 'sessionJournals', kind: 'uid' },
  { table: 'benchmarkResults', kind: 'uid' },
  { table: 'periodizationPlans', kind: 'uid' },
  { table: 'workoutTemplates', kind: 'uid' },
  { table: 'supplements', kind: 'supplement' },
  { table: 'achievementClaims', kind: 'claim_key' },
  { table: 'activeProgram', kind: 'singleton' },
  { table: 'exerciseNotes', kind: 'exercise_note' },
  { table: 'meta', kind: 'meta_key' },
]

const KIND_BY_TABLE = new Map<string, IdentityKind>(
  SYNC_TABLE_IDENTITIES.map(({ table, kind }) => [table, kind]),
)

export const identityKindOf = (table: string): IdentityKind | undefined => KIND_BY_TABLE.get(table)

type RowLike = Record<string, unknown>

const nonEmpty = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

// Seed de suplementos: el slug se deriva del nombre (sin acentos, minúsculas y guiones)
// para que todos los dispositivos coincidan sin guardar un campo extra en la fila.
const slugify = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')

const SEED_SUPPLEMENTS_BY_NAME = new Map(
  SUPPLEMENT_SEED.map((seed) => [
    seed.name,
    { dose: seed.dose, frequency: seed.frequency, key: `seed:${slugify(seed.name)}` },
  ]),
)

// Los 8 suplementos de la siembra se identifican por nombre + dosis + frecuencia; un
// suplemento propio homónimo (otra dosis/frecuencia) no es seed y usa su uid.
export const supplementSeedKey = (row: RowLike): string | undefined => {
  const name = nonEmpty(row.name)
  const seed = name === undefined ? undefined : SEED_SUPPLEMENTS_BY_NAME.get(name)
  if (!seed) return undefined
  return row.dose === seed.dose && row.frequency === seed.frequency ? seed.key : undefined
}

const exerciseNoteKey = (value: unknown): string | undefined => {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999_999_999) {
    return `ex:${value}`
  }
  if (typeof value === 'string' && /^\d{1,9}$/.test(value)) return `ex:${value}`
  return undefined
}

// Clave natural de la fila, igual que record_key en el servidor:
// uid / localDate / claimKey / 1 (singleton) / ex:<exerciseId> / key / seed:<slug> o uid.
export const recordIdentity = (table: string, row: RowLike): string | undefined => {
  switch (identityKindOf(table)) {
    case 'uid':
      return nonEmpty(row.uid)
    case 'local_date':
      return nonEmpty(row.localDate)
    case 'claim_key':
      return nonEmpty(row.claimKey)
    case 'singleton':
      return '1'
    case 'exercise_note':
      return exerciseNoteKey(row.exerciseId)
    case 'meta_key':
      return nonEmpty(row.key)
    case 'supplement':
      return supplementSeedKey(row) ?? nonEmpty(row.uid)
    default:
      return undefined
  }
}

export const recordKeyOf = recordIdentity
export const recordKey = recordIdentity
