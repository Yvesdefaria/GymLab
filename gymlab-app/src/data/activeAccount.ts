// F148.4: cuenta activa del dispositivo. Decide qué base local abre la app al arrancar.
// Solo guarda el id de usuario (nunca tokens ni credenciales). Cambiar de cuenta escribe
// el nuevo id y recarga la app: la base nunca se cambia en caliente.
import { isValidAccountId } from '@/domain/accountDb'
import { RESET_FULL_MARKER, RESET_IN_PROGRESS_STORAGE_KEY, STORAGE_KEYS } from '@/contracts/storage'

export const ACTIVE_ACCOUNT_STORAGE_KEY = STORAGE_KEYS.activeAccountId

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem' | 'removeItem'>

// Leer la propiedad global puede lanzar SecurityError (WebView u origen con el
// almacenamiento deshabilitado): eso cuenta como «sin storage», nunca rompe el arranque.
const defaultStorage = (): (ReadableStorage & WritableStorage) | undefined => {
  try {
    return typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage
  } catch {
    return undefined
  }
}

// Cualquier fallo (storage ausente, bloqueado o valor inválido) cuenta como «sin cuenta».
export const readActiveAccountId = (storage: ReadableStorage | undefined = defaultStorage()): string | null => {
  try {
    const value = storage?.getItem(ACTIVE_ACCOUNT_STORAGE_KEY) ?? null
    return isValidAccountId(value) ? value.toLowerCase() : null
  } catch {
    return null
  }
}

export const writeActiveAccountId = (
  accountId: string | null,
  storage: WritableStorage | undefined = defaultStorage(),
): void => {
  if (accountId !== null && !isValidAccountId(accountId)) {
    throw new Error('Id de cuenta inválido: no se cambia la base activa')
  }
  if (!storage) return
  if (accountId === null) storage.removeItem(ACTIVE_ACCOUNT_STORAGE_KEY)
  else storage.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, accountId.toLowerCase())
}

// F148.8: con un reset interrumpido pendiente la app debe arrancar en la base anónima
// (la recuperación borra todas las cuentas antes de abrir nada, aunque el id viejo
// todavía esté en localStorage).
const hasPendingReset = (): boolean => {
  try {
    return defaultStorage()?.getItem(RESET_IN_PROGRESS_STORAGE_KEY) === RESET_FULL_MARKER
  } catch {
    return false
  }
}

// Cuenta del arranque actual, resuelta una sola vez: la base que abre db.ts y la que copia
// la copia previa son siempre la misma. Cambiar de cuenta exige recargar la app.
let bootAccount: { id: string | null } | null = null
export const bootAccountId = (): string | null => {
  bootAccount ??= { id: hasPendingReset() ? null : readActiveAccountId() }
  return bootAccount.id
}
