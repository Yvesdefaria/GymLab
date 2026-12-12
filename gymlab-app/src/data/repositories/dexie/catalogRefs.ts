// F148.5 (d): resuelve `routineSlug`/`dayIndex` de una rutina del catálogo al escribir
// entrenos y el programa activo (C2). Las rutinas propias y los entrenos libres no
// llevan slug: viajan por su `uid`.
import { db } from './db'
import { isSeededRoutineId } from '@/domain/catalogRefs'

export interface CatalogRef {
  routineSlug?: string
  dayIndex?: number
}

export const resolveCatalogRef = async (
  routineId: number | null | undefined,
  routineDayId?: number | null,
): Promise<CatalogRef> => {
  if (!isSeededRoutineId(routineId)) return {}
  const routine = await db.routines.get(routineId)
  if (!routine?.slug) return {}
  const ref: CatalogRef = { routineSlug: routine.slug }
  if (typeof routineDayId === 'number') {
    const day = await db.routineDays.get(routineDayId)
    if (day && day.routineId === routineId) ref.dayIndex = day.dayIndex
  }
  return ref
}
