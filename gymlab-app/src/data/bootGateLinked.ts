// F149.1: marca del dispositivo que indica que una cuenta legacy ya vinculó los datos
// de la app (la escribirá 148.6 al adoptar). Hoy solo se lee; la puerta la usa para
// mandar al muro de login a la legacy vinculada (L9b).
import { STORAGE_KEYS } from '@/contracts/storage'

export const LEGACY_LINKED_STORAGE_KEY = STORAGE_KEYS.legacyLinked

type ReadableStorage = Pick<Storage, 'getItem'>

const defaultStorage = (): ReadableStorage | undefined => {
  try {
    return typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage
  } catch {
    return undefined
  }
}

// Cualquier fallo o valor ausente cuenta como «no vinculada».
export const readLegacyLinked = (storage: ReadableStorage | undefined = defaultStorage()): boolean => {
  try {
    return storage?.getItem(LEGACY_LINKED_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}
