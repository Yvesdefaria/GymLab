// F148.7 (Q2/Q7): guardia única de solo lectura para escrituras de datos del usuario.
// La UI y los hooks que mutan datos la consultan antes de escribir; si está bloqueada
// no se escribe nada y se emite el aviso para que el host navegue al login con motivo.
// Las escrituras de dispositivo (ajustes, tema, tour), exportar y reset no pasan por acá.
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'

let readOnly = false

export const setUserDataReadOnly = (value: boolean): void => {
  readOnly = value
}

export const isUserDataReadOnly = (): boolean => readOnly

export const guardUserDataWrite = (): boolean => {
  if (!readOnly) return true
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new Event(READ_ONLY_BLOCKED_EVENT))
    } catch {
      // Sin entorno DOM el bloqueo sigue vigente: solo no hay navegación que avisar.
    }
  }
  return false
}

export const runUserDataWrite = <T>(fallback: T, write: () => Promise<T>): Promise<T> =>
  guardUserDataWrite() ? write() : Promise.resolve(fallback)

export const runUserDataWriteSync = <T>(fallback: T, write: () => T): T =>
  guardUserDataWrite() ? write() : fallback
