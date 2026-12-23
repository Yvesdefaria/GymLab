// F148.7 (Q2/Q7/S5) + F149.2 (S6): guardia única de solo lectura para escrituras de
// datos del usuario. La UI y los hooks que mutan datos la consultan antes de escribir;
// si está bloqueada no se escribe nada y se emite el aviso para que el host navegue.
// Dos motivos comparten la misma guardia (nunca mecanismos en paralelo):
// - 'legacy-window': la ventana de gracia de 90 días de una cuenta legacy sin vincular.
// - 'session-expired': la sesión de cuenta venció sin revalidarse online en 30 días.
// S5 (L4): un entreno activo empezado antes del solo lectura (su fecha local de inicio
// es anterior a `readOnlyFrom`, día ≤ 90) se puede seguir editando y guardar. El permiso
// es por alcance: solo pasan las escrituras de ESE entreno (`'workout'`), su guardado
// (`'finishWorkout'`) y la nota de ese workout ya guardado (`'workoutNote'`). El resto
// (peso, comidas, rutinas, ajustes de datos, entrenos nuevos) sigue bloqueado.
// S7 (F149.2): con la sesión vencida, un entreno en curso empezado antes del vencimiento
// se puede terminar y guardar con la misma exención; nunca se interrumpe un entreno.
// Las escrituras de dispositivo (ajustes, tema, tour), exportar y reset no pasan por acá.
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { toLocalDateStr } from '@/domain/dates'

export type ReadOnlyReason = 'legacy-window' | 'session-expired'

// Contexto que aporta cada dueño del motivo: desde qué día local rige el solo lectura
// (legacy), el instante de vencimiento de la sesión, y cuándo arrancó el entreno activo.
export interface ReadOnlyContext {
  readOnlyFrom?: string | null
  activeWorkoutStartedAt?: string | null
  expiresAt?: string | null
}

interface ReasonState {
  readOnlyFrom: string | null
  activeWorkoutStartedAt: string | null
  expiresAt: string | null
}

const reasonStates = new Map<ReadOnlyReason, ReasonState>()
// Un entreno empezado antes del solo lectura ya se guardó: habilita exactamente la
// evaluación de logros que dispara ese guardado (se consume en el primer pase).
let finishedPreReadOnlyWorkout = false
// Workout que salió del entreno exento: solo su nota puede escribirse (S5).
let exemptSavedWorkoutId: number | null = null

const resetExemptions = (): void => {
  finishedPreReadOnlyWorkout = false
  exemptSavedWorkoutId = null
}

// Agrega, actualiza o quita un motivo sin pisar los demás. Salir del motivo o cambiar
// su límite (día de corte o vencimiento) borra los permisos heredados; los re-renders
// del mismo motivo los conservan.
export const setReadOnlyReason = (
  reason: ReadOnlyReason,
  value: boolean,
  context: ReadOnlyContext = {},
): void => {
  const prev = reasonStates.get(reason)
  if (!value) {
    if (prev) {
      reasonStates.delete(reason)
      resetExemptions()
    }
    return
  }
  const next: ReasonState = {
    readOnlyFrom: context.readOnlyFrom ?? null,
    activeWorkoutStartedAt: context.activeWorkoutStartedAt ?? null,
    expiresAt: context.expiresAt ?? null,
  }
  if (!prev) {
    reasonStates.set(reason, next)
    resetExemptions()
    return
  }
  const boundaryChanged =
    prev.readOnlyFrom !== next.readOnlyFrom || prev.expiresAt !== next.expiresAt
  reasonStates.set(reason, next)
  if (boundaryChanged) resetExemptions()
}

// Atajo del motivo de la ventana legacy (compatibilidad con sus consumidores y tests).
export const setUserDataReadOnly = (value: boolean, context: ReadOnlyContext = {}): void =>
  setReadOnlyReason('legacy-window', value, context)

export const isUserDataReadOnly = (): boolean => reasonStates.size > 0

export const isReadOnlyReason = (reason: ReadOnlyReason): boolean => reasonStates.has(reason)

// S5/S7: el entreno activo empezó con la ventana abierta (legacy) o antes de que
// venciera la sesión (session-expired). Un entreno arrancado después no califica.
const activeWorkoutStartedBeforeReadOnly = (reason: ReadOnlyReason, state: ReasonState): boolean => {
  if (state.activeWorkoutStartedAt === null) return false
  const startedAt = new Date(state.activeWorkoutStartedAt)
  if (Number.isNaN(startedAt.getTime())) return false
  if (reason === 'legacy-window') {
    if (state.readOnlyFrom === null) return false
    return toLocalDateStr(startedAt) < state.readOnlyFrom
  }
  // session-expired: sin instante de vencimiento registrado, cualquier entreno en
  // curso cuenta (no se puede iniciar uno nuevo en solo lectura).
  if (state.expiresAt === null) return true
  const expires = Date.parse(state.expiresAt)
  if (Number.isNaN(expires)) return true
  return startedAt.getTime() < expires
}

const hasExemptActiveWorkout = (): boolean =>
  [...reasonStates.entries()].some(([reason, state]) =>
    activeWorkoutStartedBeforeReadOnly(reason, state),
  )

// 'default': nunca exento (cualquier escritura fuera del entreno exento se bloquea);
// 'workout': escrituras de la sesión activa (series, ejercicios, nota de sesión, salir);
// 'finishWorkout': guardado final del entreno exento, habilita su evaluación de logros;
// 'workoutNote': nota del workout que salió de ese entreno (por id).
export type UserDataWriteScope = 'default' | 'workout' | 'finishWorkout' | 'workoutNote'

const dispatchBlocked = (reason: ReadOnlyReason | null): void => {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
  try {
    window.dispatchEvent(new CustomEvent(READ_ONLY_BLOCKED_EVENT, { detail: { reason } }))
  } catch {
    // Sin entorno DOM (o sin CustomEvent) el bloqueo sigue vigente: solo no hay aviso.
  }
}

export const guardUserDataWrite = (
  scope: UserDataWriteScope = 'default',
  workoutId?: number | null,
): boolean => {
  if (reasonStates.size === 0) return true
  if (scope === 'workoutNote') {
    if (workoutId != null && workoutId === exemptSavedWorkoutId) return true
  } else if (scope === 'workout' || scope === 'finishWorkout') {
    if (hasExemptActiveWorkout()) {
      if (scope === 'finishWorkout') {
        finishedPreReadOnlyWorkout = true
        exemptSavedWorkoutId = null
      }
      return true
    }
  }
  dispatchBlocked(reasonStates.keys().next().value ?? null)
  return false
}

// S5: recuerda el workout que salió del entreno exento para permitir solo su nota.
export const markExemptWorkoutSaved = (workoutId: number): void => {
  if (reasonStates.size > 0 && hasExemptActiveWorkout()) exemptSavedWorkoutId = workoutId
}

// S5: habilita exactamente la evaluación de logros que dispara el guardado del entreno
// exento; se consume en el primer pase para que una evaluación posterior quede bloqueada.
export const takeWorkoutDerivedWriteAllowance = (): boolean => {
  if (reasonStates.size === 0) return true
  if (!finishedPreReadOnlyWorkout) return false
  finishedPreReadOnlyWorkout = false
  return true
}

export const runUserDataWrite = <T>(fallback: T, write: () => Promise<T>): Promise<T> =>
  guardUserDataWrite() ? write() : Promise.resolve(fallback)

export const runUserDataWriteSync = <T>(fallback: T, write: () => T): T =>
  guardUserDataWrite() ? write() : fallback
