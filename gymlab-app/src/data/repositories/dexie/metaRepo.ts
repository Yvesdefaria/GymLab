// Pares clave/valor para metadatos internos (p.ej. versión de seed y flags).
// El contrato vive en ./types (T3.f1); se re-exporta por compatibilidad.
import type { MetaRepository } from '../types'
import type { MetaKey } from '@/domain/metaKeys'
import { db } from './db'
import { logger } from '@/lib/logger'

export type { MetaRepository }

// F150 T4i (S13): escribir dos veces el mismo valor no es un cambio. Sin esta
// guarda, reevaluar logros al abrir/reiniciar la app re-estampa `updatedAt` y la
// captura encola 4 subidas (bases y activación) que nadie pidió.
const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

const sameJsonText = (stored: string, next: string): boolean => {
  if (stored === next) return true
  try {
    return stableJson(JSON.parse(stored)) === stableJson(JSON.parse(next))
  } catch {
    return false
  }
}

// F150 U7 T4b (A1, L9): leer y escribir en la MISMA transacción rw para que dos
// escrituras solapadas del mismo ajuste se serialicen y gane la última llamada
// (sin cuentas también: la guarda no depende del interruptor de cuentas).
export const metaRepo: MetaRepository = {
  get: (key) => db.meta.get(key),
  set: async (key, value) => {
    await db.transaction('rw', db.meta, async () => {
      const existing = await db.meta.get(key)
      if (existing && Object.is(existing.value, value)) return
      await db.meta.put({ key, value })
    })
    return
  },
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
  setJson: async <T>(key: MetaKey, value: T) => {
    const next = JSON.stringify(value)
    await db.transaction('rw', db.meta, async () => {
      const existing = await db.meta.get(key)
      if (existing && typeof existing.value === 'string' && sameJsonText(existing.value, next)) {
        return
      }
      await db.meta.put({ key, value: next })
    })
    return
  },
}
