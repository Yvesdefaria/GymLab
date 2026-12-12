// Repositorio Dexie de rutinas: catálogo seed (ids < 10000) y rutinas
// personalizadas (ids >= CUSTOM_ID_BASE) con sus días y ejercicios.
import type { EntityTable } from 'dexie'
import { db } from './db'
import { getBySlug, nextId } from './base'
import type { RoutineRepository, RoutineDraft } from '../types'
import { countItemsByRoutine } from '@/domain/routines'

// Los ids de rutinas/días personalizadas empiezan en 10000 para no chocar con el seed.
// F148.5 (d): la constante vive en el dominio (la migración v23 la usa sin ciclo de imports).
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
export { CUSTOM_ID_BASE }

// Siguiente id personalizado, sin bajar de CUSTOM_ID_BASE (los seeds usan ids bajos).
const nextCustomId = async <T extends { id: number }>(table: EntityTable<T, 'id'>) =>
  Math.max(CUSTOM_ID_BASE, await nextId(table))

// Inserta los días y sus ítems de una rutina con ids personalizados correlativos.
const addDaysAndItems = async (
  routineId: number,
  days: RoutineDraft['days']
) => {
  let dayId = await nextCustomId(db.routineDays)
  let itemId = await nextCustomId(db.routineItems)
  for (let di = 0; di < days.length; di++) {
    const day = days[di]
    await db.routineDays.add({
      id: dayId,
      routineId,
      dayIndex: di,
      name: day.name,
      basedOnDayId: day.basedOnDayId,
      ...(day.nameAuto ? { nameAuto: day.nameAuto } : {}),
    })
    // Los ítems del día en un solo bulkAdd (misma transacción y mismos ids secuenciales).
    const items = day.items.map((item, index) => ({
      id: itemId + index,
      routineDayId: dayId,
      exerciseId: item.exerciseId,
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      restSec: item.restSec,
      order: item.order,
      supersetGroup: item.supersetGroup,
      notes: item.notes,
    }))
    itemId += items.length
    if (items.length > 0) await db.routineItems.bulkAdd(items)
    dayId++
  }
}

// Borra los días e ítems de una rutina (cascada manual).
const removeDaysAndItems = async (routineId: number) => {
  const days = await db.routineDays.where('routineId').equals(routineId).toArray()
  if (days.length === 0) return
  const dayIds = days.map((d) => d.id)
  await db.routineItems.where('routineDayId').anyOf(dayIds).delete()
  await db.routineDays.where('routineId').equals(routineId).delete()
}

export const routineRepo: RoutineRepository = {
  getAll: () => db.routines.toArray(),
  getBySlug: (slug) => getBySlug(db.routines, slug),
  // Lectura por id (el programa activo solo necesita su rutina, no todo el catálogo).
  getById: (id) => db.routines.get(id),
  getDays: (routineId) =>
    db.routineDays.where('routineId').equals(routineId).toArray(),
  getItems: (routineDayId) =>
    db.routineItems.where('routineDayId').equals(routineDayId).sortBy('order'),
  // Tablas completas en una sola query cada una (F120/PLAN-1). El orden no importa:
  // `planRoutine` ordena por dayIndex/order y el equipamiento se acumula por id.
  getAllDays: () => db.routineDays.toArray(),
  getAllItems: () => db.routineItems.toArray(),
  // Conteo del catálogo: una lectura por tabla y la suma por rutina en dominio.
  async getExerciseCounts() {
    const [days, items] = await Promise.all([db.routineDays.toArray(), db.routineItems.toArray()])
    return countItemsByRoutine(days, items)
  },

  // Crea rutina + días + ítems en una transacción para que sea atómica.
  async createRoutine(draft) {
    const routineId = await nextCustomId(db.routines)
    await db.transaction('rw', [db.routines, db.routineDays, db.routineItems], async () => {
      await db.routines.add({
        id: routineId,
        slug: draft.slug,
        title: draft.title,
        objective: draft.objective,
        level: draft.level,
        description: draft.description,
        daysCount: draft.days.length,
        isCustom: true,
        basedOnId: draft.basedOnId,
        titleAuto: draft.titleAuto,
      })
      await addDaysAndItems(routineId, draft.days)
    })
    return routineId
  },

  // Actualiza cabecera y reconstruye días/ítems (borra y reinserta).
  async updateRoutine(id, draft) {
    await db.transaction('rw', [db.routines, db.routineDays, db.routineItems], async () => {
      await db.routines.update(id, {
        slug: draft.slug,
        title: draft.title,
        objective: draft.objective,
        level: draft.level,
        description: draft.description,
        daysCount: draft.days.length,
        // El clon conserva su origen al editar (si no venía, no se toca).
        ...(draft.basedOnId != null ? { basedOnId: draft.basedOnId } : {}),
        // Un título editado pierde el flag automático (se guarda explícitamente ausente).
        titleAuto: draft.titleAuto,
      })
      await removeDaysAndItems(id)
      await addDaysAndItems(id, draft.days)
    })
  },

  // Elimina rutina con sus días e ítems de forma atómica.
  async deleteRoutine(id) {
    await db.transaction('rw', [db.routines, db.routineDays, db.routineItems], async () => {
      await removeDaysAndItems(id)
      await db.routines.delete(id)
    })
  },

  // Reordena los ítems de un día: actualiza el campo `order` según el orden dado.
  async reorderItems(_routineDayId, itemIds) {
    await db.transaction('rw', [db.routineItems], async () => {
      for (let i = 0; i < itemIds.length; i++) {
        await db.routineItems.update(itemIds[i], { order: i + 1 })
      }
    })
  },

  // Añade un ejercicio al final de un día (F98.3): order = último+1, id personalizado.
  async addItem(dayId, item) {
    const id = await nextCustomId(db.routineItems)
    const items = await db.routineItems.where('routineDayId').equals(dayId).toArray()
    const order = items.reduce((max, it) => Math.max(max, it.order), 0) + 1
    await db.routineItems.add({
      id,
      routineDayId: dayId,
      exerciseId: item.exerciseId,
      targetSets: item.targetSets,
      targetReps: item.targetReps,
      restSec: item.restSec,
      order,
      supersetGroup: item.supersetGroup,
      notes: item.notes,
    })
    return id
  },

  // Quita un ítem de rutina por id (undo del alta desde catálogo).
  removeItem: (itemId) => db.routineItems.delete(itemId),
}
