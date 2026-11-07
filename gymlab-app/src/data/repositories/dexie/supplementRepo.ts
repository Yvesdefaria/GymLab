import { db } from './db'
import { nextId } from './base'
import { SUPPLEMENT_SEED } from '@/domain/supplements'
import type { SupplementRepository } from '../types'

// Seeds supplements into Dexie if the table is empty (F144.5, movido desde el hook).
const seedIfNeeded = async () => {
  const count = await db.supplements.count()
  if (count === 0) {
    for (const s of SUPPLEMENT_SEED) {
      const id = await nextId(db.supplements)
      await db.supplements.add({ ...s, id, createdAt: new Date().toISOString() })
    }
  }
}

// Deduplica la siembra entre montajes concurrentes (StrictMode ejecuta el efecto dos
// veces): se cachea la PROMESA, no un booleano, para que dos llamadas simultáneas
// compartan la misma siembra en vez de insertar filas duplicadas.
let seedPromise: Promise<void> | null = null

export const supplementRepo: SupplementRepository = {
  getAll: () => db.supplements.toArray(),
  ensureSeeded() {
    seedPromise ??= seedIfNeeded().catch(() => {
      // Un fallo al sembrar no debe salir como rechazo sin manejar: se limpia la promesa
      // para reintentar en el próximo montaje y la lista queda vacía mientras tanto.
      seedPromise = null
    })
    return seedPromise
  },
  async add(s) {
    const id = await nextId(db.supplements)
    await db.supplements.add({ ...s, id, createdAt: new Date().toISOString() })
    return id
  },
  update: (id, changes) => db.supplements.where('id').equals(id).modify(changes),
  delete: (id) => db.supplements.where('id').equals(id).delete(),
}
