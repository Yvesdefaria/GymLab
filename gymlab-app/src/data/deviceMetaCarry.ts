// Plan del motor de identidad, Task 1: la primera vez que se abre la base de una cuenta
// (vacía), las preferencias del dispositivo (idioma, consentimiento, tema…) pasan desde la
// base anónima. Si no, la app arrancaría con los valores por defecto al iniciar sesión.
// Nunca pisa una clave que la cuenta ya tiene y nunca crea la base anónima.
//
// Una sola vez por cuenta: la marca vive en localStorage (fuera de la base), así que ni una
// preferencia borrada ni el reset de fábrica de la cuenta reinyectan las preferencias
// anónimas en arranques siguientes. Si el traslado falla, no hay marca y se reintenta.
import Dexie from 'dexie'
import { ANON_DB_NAME } from '@/domain/accountDb'
import { CARRIED_DEVICE_META_KEYS } from '@/domain/metaKeys'
import { STORAGE_KEYS } from '@/contracts/storage'
import { accountsUiEnabled } from '@/contracts/featureFlags'
import type { SafeStorage } from './browserStorage'

type MetaRow = { key: string; value: string }
type MarkerStorage = Pick<Storage, 'getItem' | 'setItem'>

export const CARRIED_MARKER_PREFIX = STORAGE_KEYS.deviceMetaCarriedPrefix

const defaultMarker = (): MarkerStorage | undefined =>
  typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage

const copyMissing = async (target: Dexie): Promise<number> => {
  if (!(await Dexie.exists(ANON_DB_NAME))) return 0
  const source = new Dexie(ANON_DB_NAME)
  try {
    await source.open()
    if (!source.tables.some(({ name }) => name === 'meta')) return 0
    const found = (await source.table('meta').bulkGet([...CARRIED_DEVICE_META_KEYS])) as (MetaRow | undefined)[]
    const candidates = found.filter((row): row is MetaRow => row !== undefined)
    if (candidates.length === 0) return 0
    const meta = target.table('meta')
    const existing = (await meta.bulkGet(candidates.map(({ key }) => key))) as (MetaRow | undefined)[]
    const toCopy = candidates.filter((_, i) => existing[i] === undefined)
    if (toCopy.length > 0) await meta.bulkPut(toCopy)
    return toCopy.length
  } finally {
    source.close()
  }
}

// Devuelve cuántas claves copió.
export const carryDeviceMeta = async (
  accountId: string | null,
  target: Dexie,
  marker: MarkerStorage | undefined = defaultMarker(),
): Promise<number> => {
  if (accountId === null) return 0
  if (accountsUiEnabled()) {
    try {
      const { prepareAccountBoot } = await import('./legacyLink/accountBoot')
      await prepareAccountBoot(target, marker as unknown as SafeStorage)
    } catch {
      // Sin claves archivadas o base aún sin abrir: se reintenta en el próximo arranque.
    }
  }
  const markerKey = `${CARRIED_MARKER_PREFIX}${accountId}`
  try {
    if (marker?.getItem(markerKey)) return 0
  } catch {
    // storage bloqueado: sin marca legible no se arriesga una reinyección.
    return 0
  }
  const copied = await copyMissing(target)
  try {
    marker?.setItem(markerKey, '1')
  } catch {
    // best-effort: sin marca, el próximo arranque solo copia claves ausentes.
  }
  return copied
}
