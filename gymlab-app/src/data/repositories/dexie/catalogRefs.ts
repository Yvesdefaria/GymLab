// F148.5 (d): resuelve `routineSlug`/`dayIndex` de una rutina del catálogo al escribir
// entrenos y el programa activo (C2). Las rutinas propias y los entrenos libres no
// llevan slug: viajan por su `uid`.
import Dexie from 'dexie'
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
  // Dentro de una transacción que no incluye `routines`/`routineDays` (p. ej. la importación
  // de entrenos) no se puede leer el catálogo: leer fuera la dejaría inactiva y Dexie la
  // confirmaría antes de tiempo. Se guarda sin slug (lo completa un backfill posterior) en
  // vez de abortar la escritura del llamador. `routineDays` solo hace falta si hay un día.
  const tx = Dexie.currentTransaction
  const needsDays = typeof routineDayId === 'number'
  if (tx && !(tx.storeNames.includes('routines') && (!needsDays || tx.storeNames.includes('routineDays')))) return {}
  const routine = await db.routines.get(routineId)
  if (!routine?.slug) return {}
  const ref: CatalogRef = { routineSlug: routine.slug }
  if (needsDays) {
    const day = await db.routineDays.get(routineDayId)
    if (day && day.routineId === routineId) ref.dayIndex = day.dayIndex
  }
  return ref
}
