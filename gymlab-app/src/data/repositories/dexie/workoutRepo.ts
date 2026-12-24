// Repositorio Dexie de entrenamientos: cabeceras de sesión ordenadas por inicio.
import { db } from './db'
import { nextId } from './base'
import { resolveCatalogRef } from './catalogRefs'
import type { WorkoutRepository } from '../types'

export const workoutRepo: WorkoutRepository = {
  getAll: () => db.workouts.orderBy('startedAt').reverse().toArray(),
  // Sin materializar filas: el host de salud solo necesita saber si hay workouts.
  count: () => db.workouts.count(),
  getById: (id) => db.workouts.where('id').equals(id).first(),
  getMany: (ids) => db.workouts.where('id').anyOf(ids).toArray(),
  // Todos los workouts de un día (índice localDate) para la deduplicación del import.
  getByDate: (localDate) => db.workouts.where('localDate').equals(localDate).toArray(),
  // Consulta acotada por el índice localDate: evita clonar la tabla completa.
  getSinceDate: (cutoff) => db.workouts.where('localDate').above(cutoff).toArray(),
  async create(workout) {
    // Id incremental manual (el seed usa ids bajos, los workouts van después).
    const id = await nextId(db.workouts)
    // F148.5 (d): rutina del catálogo → también por slug + dayIndex (C2).
    const ref = await resolveCatalogRef(workout.routineId, workout.routineDayId)
    // R3-002: los campos derivados nunca sobreviven al borrador (p. ej. copiar un
    // entreno del catálogo y pasarlo a libre o a una rutina propia).
    const draft = { ...workout }
    delete draft.routineSlug
    delete draft.dayIndex
    await db.workouts.add({ ...draft, ...ref, id })
    return id
  },
  update: (id, changes) => db.workouts.where('id').equals(id).modify(changes),
  // Fase 161: borrar un workout borra también su fila de pulso (por uid estable).
  delete: async (id) => {
    const workout = await db.workouts.get(id)
    return db.transaction('rw', [db.workouts, db.workoutHeartRates], async () => {
      await db.workouts.where('id').equals(id).delete()
      if (workout?.uid) {
        await db.workoutHeartRates.where('workoutUid').equals(workout.uid).delete()
      }
    })
  },
}
