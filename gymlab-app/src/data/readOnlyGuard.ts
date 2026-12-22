// F148.7 (Q2/Q7/S5): guardia única de solo lectura para escrituras de datos del usuario.
// La UI y los hooks que mutan datos la consultan antes de escribir; si está bloqueada
// no se escribe nada y se emite el aviso para que el host navegue al login con motivo.
// S5 (L4): un entreno activo empezado antes del solo lectura (su fecha local de inicio
// es anterior a `readOnlyFrom`, día ≤ 90) se puede seguir editando y guardar. El permiso
// es por alcance: solo pasan las escrituras de ESE entreno (`'workout'`), su guardado
// (`'finishWorkout'`) y la nota de ese workout ya guardado (`'workoutNote'`). El resto
// (peso, comidas, rutinas, ajustes de datos, entrenos nuevos) sigue bloqueado.
// Las escrituras de dispositivo (ajustes, tema, tour), exportar y reset no pasan por acá.
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { toLocalDateStr } from '@/domain/dates'

let readOnly = false
// Fecha local en que empieza el solo lectura (día 91 de la ventana legacy).
let readOnlyFrom: string | null = null
// Inicio del entreno activo, tal como lo persiste el store de sesión.
let activeWorkoutStartedAt: string | null = null
// Un entreno empezado antes del solo lectura ya se guardó: habilita exactamente la
// evaluación de logros que dispara ese guardado (se consume en el primer pase).
let finishedPreReadOnlyWorkout = false
// Workout que salió del entreno exento: solo su nota puede escribirse (S5).
let exemptSavedWorkoutId: number | null = null

// Contexto que aporta la UI de la ventana legacy: desde qué día local rige el solo
// lectura y cuándo arrancó el entreno activo.
export interface ReadOnlyContext {
  readOnlyFrom?: string | null
  activeWorkoutStartedAt?: string | null
}

export const setUserDataReadOnly = (value: boolean, context: ReadOnlyContext = {}): void => {
  const nextFrom = value ? (context.readOnlyFrom ?? null) : null
  // Salir del solo lectura o cambiar de ventana borra los permisos heredados del
  // entreno guardado; los re-renders de la misma ventana los conservan.
  if (!value || (readOnly && nextFrom !== readOnlyFrom)) {
    finishedPreReadOnlyWorkout = false
    exemptSavedWorkoutId = null
  }
  readOnly = value
  readOnlyFrom = nextFrom
  activeWorkoutStartedAt = value ? (context.activeWorkoutStartedAt ?? null) : null
}

export const isUserDataReadOnly = (): boolean => readOnly

// S5: el entreno activo empezó con la ventana abierta (su fecha local de inicio es
// anterior al primer día de solo lectura). Un entreno arrancado el día 91 no califica.
const activeWorkoutStartedBeforeReadOnly = (): boolean => {
  if (readOnlyFrom === null || activeWorkoutStartedAt === null) return false
  const startedAt = new Date(activeWorkoutStartedAt)
  if (Number.isNaN(startedAt.getTime())) return false
  return toLocalDateStr(startedAt) < readOnlyFrom
}

// 'default': nunca exento (cualquier escritura fuera del entreno exento se bloquea);
// 'workout': escrituras de la sesión activa (series, ejercicios, nota de sesión, salir);
// 'finishWorkout': guardado final del entreno exento, habilita su evaluación de logros;
// 'workoutNote': nota del workout que salió de ese entreno (por id).
export type UserDataWriteScope = 'default' | 'workout' | 'finishWorkout' | 'workoutNote'

export const guardUserDataWrite = (
  scope: UserDataWriteScope = 'default',
  workoutId?: number | null,
): boolean => {
  if (!readOnly) return true
  if (scope === 'workoutNote') {
    if (workoutId != null && workoutId === exemptSavedWorkoutId) return true
  } else if (scope === 'workout' || scope === 'finishWorkout') {
    if (activeWorkoutStartedBeforeReadOnly()) {
      if (scope === 'finishWorkout') {
        finishedPreReadOnlyWorkout = true
        exemptSavedWorkoutId = null
      }
      return true
    }
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new Event(READ_ONLY_BLOCKED_EVENT))
    } catch {
      // Sin entorno DOM el bloqueo sigue vigente: solo no hay navegación que avisar.
    }
  }
  return false
}

// S5: recuerda el workout que salió del entreno exento para permitir solo su nota.
export const markExemptWorkoutSaved = (workoutId: number): void => {
  if (readOnly && activeWorkoutStartedBeforeReadOnly()) exemptSavedWorkoutId = workoutId
}

// S5: habilita exactamente la evaluación de logros que dispara el guardado del entreno
// exento; se consume en el primer pase para que una evaluación posterior quede bloqueada.
export const takeWorkoutDerivedWriteAllowance = (): boolean => {
  if (!readOnly) return true
  if (!finishedPreReadOnlyWorkout) return false
  finishedPreReadOnlyWorkout = false
  return true
}

export const runUserDataWrite = <T>(fallback: T, write: () => Promise<T>): Promise<T> =>
  guardUserDataWrite() ? write() : Promise.resolve(fallback)

export const runUserDataWriteSync = <T>(fallback: T, write: () => T): T =>
  guardUserDataWrite() ? write() : fallback
