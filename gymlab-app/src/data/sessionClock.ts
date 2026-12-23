// F149.2: reloj monotónico del dispositivo para que atrasar la hora del teléfono no
// revalide una sesión vencida. La marca vive solo en localStorage del dispositivo:
// nunca se sincroniza, nunca va a Dexie y nunca guarda tokens.
import { monotonicNow } from '@/domain/sessionValidity'
import { STORAGE_KEYS } from '@/contracts/storage'

export const SESSION_CLOCK_HIGHEST_KEY = STORAGE_KEYS.sessionClockHighest

type ClockStorage = Pick<Storage, 'getItem' | 'setItem'>

// Leer la propiedad global puede lanzar SecurityError: cuenta como «sin storage».
const defaultStorage = (): ClockStorage | undefined => {
  try {
    return typeof globalThis.localStorage === 'undefined' ? undefined : globalThis.localStorage
  } catch {
    return undefined
  }
}

// Storage ausente, bloqueado o con un valor corrupto cuenta como «sin hora guardada».
const readHighest = (storage: ClockStorage | undefined): Date | null => {
  try {
    const raw = storage?.getItem(SESSION_CLOCK_HIGHEST_KEY) ?? null
    const parsed = raw === null ? Number.NaN : Date.parse(raw)
    return Number.isNaN(parsed) ? null : new Date(parsed)
  } catch {
    return null
  }
}

const writeHighest = (storage: ClockStorage | undefined, value: Date): void => {
  if (!storage || Number.isNaN(value.getTime())) return
  try {
    storage.setItem(SESSION_CLOCK_HIGHEST_KEY, value.toISOString())
  } catch {
    // Storage bloqueado: el reloj sigue avanzando en memoria aunque no se pueda persistir.
  }
}

// Observa la hora actual, la contrasta con la más alta guardada y persiste la mayor.
export const observeNow = (
  now: Date = new Date(),
  storage: ClockStorage | undefined = defaultStorage(),
): Date => {
  const highest = monotonicNow(now, readHighest(storage))
  writeHighest(storage, highest)
  return highest
}
