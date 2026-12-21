// Hook genérico para leer un valor JSON de la tabla meta de forma reactiva.
import { useLiveQuery } from 'dexie-react-hooks'
import { metaRepo } from '@/data/repositories/facades/meta'
import type { MetaKey } from '@/domain/metaKeys'

/** Lee un valor JSON de la tabla meta de forma reactiva (los hooks envuelven useLiveQuery). */
export const useMetaValue = <T>(key: MetaKey, fallback: T): T =>
  useLiveQuery(() => metaRepo.getJson<T>(key, fallback), [key, fallback]) ?? fallback
