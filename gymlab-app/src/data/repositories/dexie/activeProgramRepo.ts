// Implementación Dexie del programa activo: siempre una única fila (id fijo).
// La UI no accede a db directamente, solo a este repositorio.
import { db } from './db'
import { resolveCatalogRef } from './catalogRefs'
import type { ActiveProgramRepository } from '../types'

export const activeProgramRepo: ActiveProgramRepository = {
  get: async () => {
    // El programa activo vive en una sola fila de la tabla.
    const rows = await db.activeProgram.toArray()
    return rows[0]
  },
  set: async (program) => {
    // Se reemplaza el programa anterior; id fijo para que solo exista uno.
    // F148.5 (d): rutina del catálogo → también por slug (C2).
    // R3-003: al cambiar a una rutina propia no debe sobrevivir el slug entrante.
    const draft = { ...program }
    delete draft.routineSlug
    const { routineSlug } = await resolveCatalogRef(program.routineId)
    await db.activeProgram.clear()
    return db.activeProgram.add({ ...draft, ...(routineSlug ? { routineSlug } : {}), id: 1 } as any)
  },
  setDeload: async (deloadActive, deloadUntil = null) => {
    // Solo aplica sobre la fila actual; si no hay programa, no hace nada.
    const current = await db.activeProgram.toArray().then((rows) => rows[0])
    if (!current) return
    await db.activeProgram.update(current.id, { deloadActive, deloadUntil })
  },
  clear: () => db.activeProgram.clear(),
}
