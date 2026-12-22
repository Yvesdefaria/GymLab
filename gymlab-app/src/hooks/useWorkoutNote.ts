// Nota de sesión unificada (F84): vive SOLO en Workout.notes. La leen el sheet
// post-entreno y el panel del detalle; el guardado pasa por workoutRepo.update.
import { useCallback, useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { workoutRepo } from '@/data/repositories/facades/workouts'
import { guardUserDataWrite } from '@/data/readOnlyGuard'

// Ventana máxima de carga antes de declararla colgada (F84/R3-2): sin tope, un
// IndexedDB que nunca responde deja el Guardar y el lápiz muertos sin mensaje.
export const NOTE_LOAD_TIMEOUT_MS = 4000

// Sentinel de rechazo del querier: dexie-react-hooks re-lanza los errores
// durante el render (los atraparía el error boundary). Capturarlos acá los
// convierte en estado y el hook siempre devuelve algo usable.
const NOTE_LOAD_FAILED = Symbol('note-load-failed')

// Save del hook exportado para test (patrón del repo: lógica pura del hook).
export const saveWorkoutNote = async (
  update: (id: number, patch: { notes: string }) => Promise<unknown>,
  workoutId: number | null,
  value: string,
): Promise<void> => {
  if (workoutId === null) return
  // S5: en solo lectura solo se permite la nota del workout que salió del entreno exento.
  if (!guardUserDataWrite('workoutNote', workoutId)) return
  await update(workoutId, { notes: value.trim() })
}

export const useWorkoutNote = (workoutId: number | null) => {
  // Contrato de entrada (lote 24, R3-NaN-falsy-residual): el id de carga es un
  // número finito o null. Un no finito (NaN/±Infinity) queda fuera de contrato y
  // se normaliza a null (rama sin workout): con el valor crudo, `NaN === NaN` es
  // false y el match `forId === workoutId` quedaría roto para siempre (stall
  // hasta el timeout), e ±Infinity dispararía una lectura de repo sin sentido.
  const id = Number.isFinite(workoutId) ? workoutId : null
  // El querier devuelve `{ forId, value }`: el resultado viaja ligado al id de su
  // carga. dexie-react-hooks conserva el resultado previo al cambiar deps hasta
  // que la query nueva emite; sin esa ligadura, un id nuevo vería la nota (o el
  // sentinel de fallo) de la carga vieja como si fuera propia.
  // Default undefined = «cargando», distinto de «vacía»: la precarga no debe
  // pisar lo que el usuario escribe antes de que la query resuelva.
  const load = useLiveQuery(
    async () => {
      // Sin workout la carga es inmediata y su `forId` es el PROPIO valor de la
      // carga (null, o falsy no-null como 0): el match `forId === id`
      // preserva la semántica de hoy (ready=true con nota vacía).
      if (!id) return { forId: id, value: '' }
      try {
        const workout = await workoutRepo.getById(id)
        return { forId: id, value: workout?.notes ?? '' }
      } catch {
        return { forId: id, value: NOTE_LOAD_FAILED }
      }
    },
    [id],
    undefined
  )

  // Solo cuenta la carga ACTUAL (R3-REL-101): un resultado de otra carga se
  // enmascara como «cargando» (mismo estado que antes de la primera emisión), así
  // el cambio de id nunca expone nota vieja ni `failed` stale y la ventana de 4 s
  // aplica también al cambio.
  const current = load !== undefined && load.forId === id ? load : undefined
  const result = current?.value
  const loadFailed = result === NOTE_LOAD_FAILED
  const note = typeof result === 'string' ? result : undefined
  const ready = note !== undefined

  const [prevId, setPrevId] = useState(id)
  const [timedOut, setTimedOut] = useState(false)
  // Reset del latch por carga (R3-REL-001): al cambiar el id de carga la ventana
  // de 4 s se rearma para la carga nueva. Ajuste durante el render (no en un
  // effect): evita un frame commiteado con `failed` stale tras el cambio.
  if (prevId !== id) {
    setPrevId(id)
    setTimedOut(false)
  }

  // `!ready` en la derivación: si la query resuelve DESPUÉS del timeout, el
  // fallo se limpia solo (recuperación) sin tocar más estado.
  const failed = loadFailed || (timedOut && !ready)

  useEffect(() => {
    if (id == null || ready || failed) return
    const timer = setTimeout(() => setTimedOut(true), NOTE_LOAD_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [id, ready, failed])

  const save = useCallback(
    async (value: string) =>
      saveWorkoutNote((targetId, patch) => workoutRepo.update(targetId, patch), id, value),
    [id]
  )

  return { note, ready, failed, save }
}
