// F148.5 (c): tablas con una fila por día (C4: gana la última escritura del día).
// `mealEntries` queda fuera: varias comidas el mismo día son hechos distintos.
// Fase 160 T5: las listas se derivan del registro único en domain/tableRegistry.
import { PER_DAY_TABLES } from './tableRegistry'
import { compareOptionalSyncTimestamps } from './syncTimestamps'

export { PER_DAY_DEDUPE_ON_MIGRATION, PER_DAY_TABLES } from './tableRegistry'

export const isPerDayTable = (name: string): boolean =>
  (PER_DAY_TABLES as readonly string[]).includes(name)

export type PerDayRow = { id?: number; localDate?: string; updatedAt?: string; createdAt?: string }

// Más reciente: `updatedAt`, después `createdAt`, después el id más alto.
export const isNewerPerDayRow = (a: PerDayRow, b: PerDayRow): boolean => {
  // F150 U7 T4b (L9): por instante, no por texto (el servidor puede devolver
  // `+00:00` con microsegundos y el teléfono `Z` con milisegundos).
  const byUpdated = compareOptionalSyncTimestamps(a.updatedAt, b.updatedAt)
  if (byUpdated !== 0) return byUpdated > 0
  const byCreated = compareOptionalSyncTimestamps(a.createdAt, b.createdAt)
  if (byCreated !== 0) return byCreated > 0
  return (a.id ?? 0) > (b.id ?? 0)
}

// Deja una fila por `localDate` (la más reciente) y devuelve las descartadas.
// Conserva el orden original de las que quedan. Una fila sin `localDate` (solo posible
// en un archivo editado a mano) no tiene día: se conserva siempre, nunca se agrupa.
export const dedupeByLocalDate = <T extends PerDayRow>(rows: readonly T[]): { kept: T[]; dropped: T[] } => {
  const winner = new Map<string, T>()
  for (const row of rows) {
    if (typeof row.localDate !== 'string') continue
    const key = row.localDate
    const current = winner.get(key)
    if (!current || isNewerPerDayRow(row, current)) winner.set(key, row)
  }
  const winners = new Set(winner.values())
  return {
    kept: rows.filter((r) => typeof r.localDate !== 'string' || winners.has(r)),
    dropped: rows.filter((r) => typeof r.localDate === 'string' && !winners.has(r)),
  }
}
