// Pares clave/valor para metadatos internos (p.ej. versión de seed y flags).
// El contrato vive en ./types (T3.f1); se re-exporta por compatibilidad.
import type { MetaRepository } from '../types'
import type { MetaKey } from '@/domain/metaKeys'
import { db } from './db'
import { logger } from '@/lib/logger'

export type { MetaRepository }

export const metaRepo: MetaRepository = {
  get: (key) => db.meta.get(key),
  set: (key, value) => db.meta.put({ key, value }),
  getJson: async <T>(key: MetaKey, fallback: T): Promise<T> => {
    const row = await db.meta.get(key)
    if (!row) return fallback
    try {
      return JSON.parse(row.value) as T
    } catch (error) {
      logger.warn('meta', 'JSON corrupto en meta: uso el fallback', { key, error })
      return fallback
    }
  },
  setJson: <T>(key: MetaKey, value: T) => db.meta.put({ key, value: JSON.stringify(value) }),
}
