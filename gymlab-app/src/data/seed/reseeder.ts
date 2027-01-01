// Vuelve a sembrar catálogo y datos base cuando cambia SEED_VERSION.
// Preserva las rutinas personalizadas del usuario y conserva metadatos.
import { db, SEED_VERSION } from '@/data/repositories/dexie/db'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { seedExercises } from '@/data/seed/exercises'
import { seedRoutines, seedRoutineDays, seedRoutineItems } from '@/data/seed/routines'
import { seedPapers } from '@/data/seed/papers'
import { seedGuides } from '@/data/seed/guides'
import { profileRepo } from '@/data/repositories/facades/meta'
import { CUSTOM_ID_BASE } from '@/data/repositories/dexie/routineRepo'
import { withCategory } from '@/domain/exerciseCategory'
import { META_KEYS } from '@/domain/metaKeys'
import type { RoutineDay, RoutineItem } from '@/domain/types'

// Guarda en memoria las rutinas personalizadas (y sus días/ítems) antes de vaciar tablas.
const preserveCustom = async () => {
  const routines = await db.routines.toArray()
  const custom = routines.filter((r) => r.id >= CUSTOM_ID_BASE || r.isCustom)
  const days: RoutineDay[] = []
  const items: RoutineItem[] = []
  for (const routine of custom) {
    const routineDays = await db.routineDays.where('routineId').equals(routine.id).toArray()
    days.push(...routineDays)
    for (const day of routineDays) {
      const dayItems = await db.routineItems.where('routineDayId').equals(day.id).toArray()
      items.push(...dayItems)
    }
  }
  // Ejercicios que el usuario añadió a un día del catálogo (F98.3): su rutina se vuelve a
  // sembrar, así que hay que devolverlos aparte. Si ese día ya no existe, no tienen dónde ir.
  const customDayIds = new Set(days.map((day) => day.id))
  const seedDayIds = new Set(seedRoutineDays.map((day) => day.id))
  const addedToCatalog = (
    await db.routineItems.where('id').aboveOrEqual(CUSTOM_ID_BASE).toArray()
  ).filter((item) => !customDayIds.has(item.routineDayId) && seedDayIds.has(item.routineDayId))
  return { custom, days, items, addedToCatalog }
}

// Si el seed ya está al día solo garantiza el perfil; si no, re-siembra todo.
export const ensureSeeded = async () => {
  const meta = await db.meta.get(META_KEYS.seedVersion)
  const current = meta?.value

  if (current === SEED_VERSION) {
    await profileRepo.ensure()
    return
  }

  // Antes de vaciar: guarda rutinas personalizadas, metadatos y el catálogo ampliado.
  const preserved = await preserveCustom()
  const metaRows = await db.meta.toArray()
  const { loadCatalog } = await import('@/data/catalogLoader')
  const catalog = await loadCatalog()
  const seededExerciseIds = new Set([...seedExercises, ...catalog].map(({ id }) => id))

  // Vacía tablas sembrables y reinserta seed + catálogo en una transacción atómica.
  await db.transaction(
    'rw',
    [
      db.exercises,
      db.routines,
      db.routineDays,
      db.routineItems,
      db.papers,
      db.guides,
      db.meta,
      db.profile,
    ],
    async (tx) => {
      // R1: el reseed reinserta las rutinas propias que preservó; no es una edición
      // del usuario. Se suprime la captura de sync y se conserva su updatedAt.
      markRestoreTransaction(tx)
      // Lee los ejercicios extra dentro de la transacción antes de limpiar la tabla.
      const customExercises = (await db.exercises.toArray()).filter(
        ({ id }) => !seededExerciseIds.has(id)
      )
      await db.exercises.clear()
      await db.routines.clear()
      await db.routineDays.clear()
      await db.routineItems.clear()
      await db.papers.clear()
      await db.guides.clear()

      await db.exercises.bulkAdd(seedExercises.map(withCategory))
      await db.exercises.bulkAdd(catalog)
      await db.exercises.bulkAdd(customExercises)
      await db.routines.bulkAdd(seedRoutines)
      await db.routineDays.bulkAdd(seedRoutineDays)
      await db.routineItems.bulkAdd(seedRoutineItems)
      await db.papers.bulkAdd(seedPapers)
      await db.guides.bulkAdd(seedGuides)

      // Restaura las rutinas del usuario que no vienen del seed.
      await db.routineItems.bulkAdd(preserved.addedToCatalog)
      if (preserved.custom.length > 0) {
        await db.routines.bulkAdd(preserved.custom)
        await db.routineDays.bulkAdd(preserved.days)
        await db.routineItems.bulkAdd(preserved.items)
      }

      // Metadatos previos se conservan (seedVersion se actualiza al final, cuando el
      // perfil por defecto ya existe: el motor de vínculo espera esa marca para no
      // pisar el perfil del teléfono con el por defecto a mitad de la unión).
      await db.meta.bulkPut(metaRows)
    }
  )

  await profileRepo.ensure()
  await db.meta.put({ key: META_KEYS.seedVersion, value: SEED_VERSION })
}
