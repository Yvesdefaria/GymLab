// F148.5 (d): completa `routineSlug`/`dayIndex` en entrenos y programa activo que apuntan a
// una rutina del catálogo (C2). La usan la migración v23 y la restauración de copias
// anteriores a v23. Nunca pisa un valor existente; un id que no está en el catálogo se
// deja sin slug y se cuenta.
import { isSeededRoutineId } from '@/domain/catalogRefs'

export interface CatalogRefTable {
  toArray(): Promise<unknown[]>
  update(key: unknown, changes: Record<string, unknown>): Promise<unknown>
}

export interface CatalogRefTables {
  routines: CatalogRefTable
  routineDays: CatalogRefTable
  workouts: CatalogRefTable
  activeProgram: CatalogRefTable
}

export const backfillCatalogRefs = async (t: CatalogRefTables): Promise<Record<string, number>> => {
  const slugById = new Map<number, string>()
  for (const r of (await t.routines.toArray()) as { id: number; slug?: string }[]) {
    if (isSeededRoutineId(r.id) && r.slug) slugById.set(r.id, r.slug)
  }
  const dayById = new Map<number, { routineId: number; dayIndex: number }>()
  for (const d of (await t.routineDays.toArray()) as { id: number; routineId: number; dayIndex: number }[]) {
    if (isSeededRoutineId(d.routineId)) dayById.set(d.id, d)
  }
  const unresolved: Record<string, number> = {}
  for (const [name, table] of [
    ['workouts', t.workouts],
    ['activeProgram', t.activeProgram],
  ] as const) {
    // Solo `toArray` + `update` de las filas que cambian (sin escrituras de más).
    for (const row of (await table.toArray()) as Record<string, unknown>[]) {
      const routineId = row.routineId as number | null | undefined
      if (!isSeededRoutineId(routineId)) continue
      // Cada campo se completa por separado: una fila con slug pero sin `dayIndex` también
      // recibe su `dayIndex`.
      const changes: Record<string, unknown> = {}
      if (!row.routineSlug) {
        const slug = slugById.get(routineId)
        if (!slug) {
          unresolved[name] = (unresolved[name] ?? 0) + 1
          continue
        }
        changes.routineSlug = slug
      }
      const day = typeof row.routineDayId === 'number' ? dayById.get(row.routineDayId) : undefined
      if (day && day.routineId === routineId && row.dayIndex === undefined) changes.dayIndex = day.dayIndex
      if (Object.keys(changes).length > 0) await table.update(row.id as number, changes)
    }
  }
  return unresolved
}
