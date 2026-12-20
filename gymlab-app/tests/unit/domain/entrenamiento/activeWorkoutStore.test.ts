// Propósito: Store de sesión activa: deadline de descanso persistido y reconciliado (F96, D4).
// Cubre: F96
// Store de sesión activa: deadline de descanso persistido y reconciliado (F96, D4).
// Entorno node de vitest: se sustituye localStorage por un mapa en memoria antes
// de importar el store, porque la persistencia hidrata al cargar el módulo.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActiveSet } from '@/store/activeWorkoutStore'

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value)
  },
  removeItem: (key: string) => {
    memory.delete(key)
  },
  clear: () => {
    memory.clear()
  },
})

const { useActiveWorkoutStore } = await import('@/store/activeWorkoutStore')
const { startRestCountdownTick } = await import('@/hooks/useRestCountdown')

const STORAGE_KEY = 'gymLab-activeWorkout'
const NOW = 1_700_000_000_000

const nowSpy = vi.spyOn(Date, 'now')
const serialize = (state: Record<string, unknown>) => JSON.stringify({ state, version: 0 })

const partialize = () => {
  const fn = useActiveWorkoutStore.persist.getOptions().partialize
  if (!fn) throw new Error('partialize missing')
  return fn(useActiveWorkoutStore.getState())
}

describe('activeWorkoutStore — deadline de descanso', () => {
  beforeEach(() => {
    memory.clear()
    nowSpy.mockReturnValue(NOW)
    useActiveWorkoutStore.setState({
      isResting: false,
      restRemaining: 0,
      restEndsAt: null,
      restSeconds: 90,
    })
  })

  it('startRest ancla el deadline al reloj de pared', () => {
    useActiveWorkoutStore.getState().startRest()
    expect(useActiveWorkoutStore.getState().restEndsAt).toBe(NOW + 90_000)
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(90)
    expect(useActiveWorkoutStore.getState().isResting).toBe(true)
  })

  it('reconcileRest deriva el restante del deadline aunque se pierdan ticks', () => {
    useActiveWorkoutStore.getState().startRest()
    nowSpy.mockReturnValue(NOW + 30_000)
    expect(useActiveWorkoutStore.getState().reconcileRest()).toBe(true)
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(60)
    expect(useActiveWorkoutStore.getState().isResting).toBe(true)
  })

  it('reconcileRest corta y asienta en cero al vencer el deadline', () => {
    useActiveWorkoutStore.getState().startRest()
    nowSpy.mockReturnValue(NOW + 90_000)
    expect(useActiveWorkoutStore.getState().reconcileRest()).toBe(false)
    expect(useActiveWorkoutStore.getState().isResting).toBe(false)
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(0)
    expect(useActiveWorkoutStore.getState().restEndsAt).toBeNull()
  })

  it('reconcileRest sin descanso activo no hace nada', () => {
    expect(useActiveWorkoutStore.getState().reconcileRest()).toBe(false)
  })

  it('stopRest borra el deadline', () => {
    useActiveWorkoutStore.getState().startRest()
    useActiveWorkoutStore.getState().stopRest()
    expect(useActiveWorkoutStore.getState().restEndsAt).toBeNull()
    expect(useActiveWorkoutStore.getState().isResting).toBe(false)
  })

  it('partialize guarda el deadline sólo mientras hay descanso', () => {
    expect(partialize().restEndsAt).toBeNull()
    useActiveWorkoutStore.getState().startRest()
    expect(partialize().restEndsAt).toBe(NOW + 90_000)
  })

  it('rehidratar un descanso guardado recalcula el restante del deadline', async () => {
    memory.set(STORAGE_KEY, serialize({ restEndsAt: NOW + 42_000 }))
    await useActiveWorkoutStore.persist.rehydrate()
    expect(useActiveWorkoutStore.getState().isResting).toBe(true)
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(42)
    expect(useActiveWorkoutStore.getState().restEndsAt).toBe(NOW + 42_000)
  })

  it('rehidratar un deadline vencido deja el descanso terminado', async () => {
    memory.set(STORAGE_KEY, serialize({ restEndsAt: NOW - 5_000 }))
    await useActiveWorkoutStore.persist.rehydrate()
    expect(useActiveWorkoutStore.getState().isResting).toBe(false)
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(0)
    expect(useActiveWorkoutStore.getState().restEndsAt).toBeNull()
  })

  it('rehidratar un estado previo a F96 (sin restEndsAt) no deja descanso fantasma', async () => {
    memory.set(STORAGE_KEY, serialize({ workoutId: 7 }))
    await useActiveWorkoutStore.persist.rehydrate()
    expect(useActiveWorkoutStore.getState().isResting).toBe(false)
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(0)
    expect(useActiveWorkoutStore.getState().workoutId).toBe(7)
  })
})

// Tick local del descanso (F103/T5): el repintado de 1 Hz no escribe el store;
// el único set es la transición de vencimiento.
describe('activeWorkoutStore — tick local del descanso (F103/T5)', () => {
  beforeEach(() => {
    memory.clear()
    nowSpy.mockReturnValue(NOW)
    useActiveWorkoutStore.setState({
      isResting: false,
      restRemaining: 0,
      restEndsAt: null,
      restSeconds: 90,
    })
    // Fake timers COMPLETOS de temporizadores (R3-001 de F103/T5): el persist
    // del store agenda un setTimeout de 400 ms que, con timers reales, podía
    // dispararse en tests posteriores. `Date.now` queda FUERA del fake para que
    // siga mandando el spy del módulo.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('los ticks repintan en local sin tocar el store; el vencimiento corta una vez', () => {
    const repaint = vi.fn()
    useActiveWorkoutStore.getState().startRest()
    const stop = startRestCountdownTick(NOW + 90_000, 90, repaint, () =>
      useActiveWorkoutStore.getState().reconcileRest()
    )

    nowSpy.mockReturnValue(NOW + 30_000)
    vi.advanceTimersByTime(30_000)

    expect(repaint).toHaveBeenCalledTimes(30)
    // Sin escrituras por tick: el restante del store queda congelado en el arranque.
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(90)
    expect(useActiveWorkoutStore.getState().isResting).toBe(true)

    nowSpy.mockReturnValue(NOW + 90_000)
    vi.advanceTimersByTime(60_000)

    expect(useActiveWorkoutStore.getState().isResting).toBe(false)
    expect(useActiveWorkoutStore.getState().restRemaining).toBe(0)
    expect(useActiveWorkoutStore.getState().restEndsAt).toBeNull()
    stop()
  })
})

describe('activeWorkoutStore — modo de descanso Auto (F96, D2)', () => {
  beforeEach(() => {
    memory.clear()
    nowSpy.mockReturnValue(NOW)
    useActiveWorkoutStore.setState({
      isResting: false,
      restRemaining: 0,
      restEndsAt: null,
      restSeconds: 90,
      restMode: 'auto',
      routineRestSec: null,
      autoRestSeconds: 90,
    })
  })

  it('arranca en Auto por defecto', () => {
    expect(useActiveWorkoutStore.getState().restMode).toBe('auto')
  })

  it('Auto sin rutina usa la recomendación pasada al iniciar', () => {
    useActiveWorkoutStore.getState().startRest(240)
    expect(useActiveWorkoutStore.getState().restMode).toBe('auto')
    expect(useActiveWorkoutStore.getState().restSeconds).toBe(240)
    expect(useActiveWorkoutStore.getState().restEndsAt).toBe(NOW + 240_000)
  })

  it('un preset explícito gana a la recomendación', () => {
    useActiveWorkoutStore.getState().setRestMode(90)
    useActiveWorkoutStore.getState().startRest(240)
    expect(useActiveWorkoutStore.getState().restMode).toBe(90)
    expect(useActiveWorkoutStore.getState().restSeconds).toBe(90)
    expect(useActiveWorkoutStore.getState().restEndsAt).toBe(NOW + 90_000)
  })

  it('Auto con restSec de rutina usa la rutina por delante de la recomendación', () => {
    useActiveWorkoutStore.setState({ routineRestSec: 180 })
    useActiveWorkoutStore.getState().startRest(240)
    expect(useActiveWorkoutStore.getState().restSeconds).toBe(180)
    expect(useActiveWorkoutStore.getState().restEndsAt).toBe(NOW + 180_000)
  })

  it('elegir un preset desactiva Auto', () => {
    useActiveWorkoutStore.getState().setRestMode(120)
    expect(useActiveWorkoutStore.getState().restMode).toBe(120)
    expect(useActiveWorkoutStore.getState().restSeconds).toBe(120)
  })

  it('volver a Auto reactiva el modo y resuelve la recomendación', () => {
    useActiveWorkoutStore.getState().setRestMode(120)
    useActiveWorkoutStore.getState().setRestMode('auto')
    expect(useActiveWorkoutStore.getState().restMode).toBe('auto')
    expect(useActiveWorkoutStore.getState().restSeconds).toBe(90)
  })

  it('Auto es pegajoso: sobrevive a iniciar y parar el descanso', () => {
    useActiveWorkoutStore.getState().startRest(240)
    useActiveWorkoutStore.getState().stopRest()
    expect(useActiveWorkoutStore.getState().restMode).toBe('auto')
  })

  it('setAutoRestSeconds actualiza la recomendación y el preview en Auto', () => {
    useActiveWorkoutStore.getState().setAutoRestSeconds(176)
    expect(useActiveWorkoutStore.getState().autoRestSeconds).toBe(176)
    expect(useActiveWorkoutStore.getState().restSeconds).toBe(176)
  })

  it('partialize persiste el modo de descanso elegido', () => {
    useActiveWorkoutStore.getState().setRestMode(120)
    expect(partialize().restMode).toBe(120)
  })
})

// Nota de sesión (F98.1): valor inicial capturado al importar el store, antes de
// cualquier mutación de los otros bloques de tests.
const initialSessionNote = useActiveWorkoutStore.getState().sessionNote

describe('activeWorkoutStore — nota de sesión (F98.1)', () => {
  beforeEach(() => {
    memory.clear()
    nowSpy.mockReturnValue(NOW)
    useActiveWorkoutStore.setState({ sessionNote: '' })
  })

  it('la nota arranca vacía', () => {
    expect(initialSessionNote).toBe('')
  })

  it('setSessionNote guarda el texto y reset lo limpia', () => {
    useActiveWorkoutStore.getState().setSessionNote('Trabajé hasta fallo en press')
    expect(useActiveWorkoutStore.getState().sessionNote).toBe('Trabajé hasta fallo en press')
    useActiveWorkoutStore.getState().reset()
    expect(useActiveWorkoutStore.getState().sessionNote).toBe('')
  })

  it('partialize persiste la nota en el guardado diferido', () => {
    useActiveWorkoutStore.getState().setSessionNote('nota parcial')
    expect(partialize().sessionNote).toBe('nota parcial')
  })

  it('editar la nota no altera los ejercicios ni sus notas por ejercicio', () => {
    useActiveWorkoutStore.setState({
      exercises: [{ exerciseId: 1, exerciseName: 'Press banca', sets: [] }],
    })
    useActiveWorkoutStore.getState().setSessionNote('solo sesión')
    expect(useActiveWorkoutStore.getState().exercises).toEqual([
      { exerciseId: 1, exerciseName: 'Press banca', sets: [] },
    ])
  })
})

// Acción del chip de sugerencias (F118/G5): fija el objetivo ABSOLUTO del motor en las
// series pendientes de trabajo. Con series vacías ya no escribe el delta (bug real:
// prensa a 200 kg con «+70» dejaba 70 en lugar de 270).
describe('activeWorkoutStore — applyWeightToRemaining fija el objetivo (F118/G5)', () => {
  const set = (id: string, weightKg: number, overrides: Partial<ActiveSet> = {}): ActiveSet => ({
    id,
    exerciseId: 1,
    exerciseName: 'Prensa',
    setNumber: Number(id.replace(/\D/g, '')) || 1,
    weightKg,
    reps: 10,
    completed: false,
    ...overrides,
  })

  const seed = (sets: ActiveSet[]) => {
    useActiveWorkoutStore.setState({
      exercises: [{ exerciseId: 1, exerciseName: 'Prensa', sets }],
    })
  }

  const weights = () => useActiveWorkoutStore.getState().exercises[0].sets.map((s) => s.weightKg)

  beforeEach(() => {
    memory.clear()
    useActiveWorkoutStore.setState({ exercises: [] })
  })

  it('fija el objetivo en series pendientes vacías (no suma el delta)', () => {
    seed([set('s1', 200, { completed: true }), set('s2', 0), set('s3', 0)])
    useActiveWorkoutStore.getState().applyWeightToRemaining(1, 270)
    expect(weights()).toEqual([200, 270, 270])
  })

  it('fija el objetivo en series pendientes con peso', () => {
    seed([set('s1', 200, { completed: true }), set('s2', 200)])
    useActiveWorkoutStore.getState().applyWeightToRemaining(1, 270)
    expect(weights()).toEqual([200, 270])
  })

  it('no toca completadas ni calentamientos', () => {
    seed([set('s1', 200, { completed: true }), set('s2', 100, { isWarmup: true }), set('s3', 0)])
    useActiveWorkoutStore.getState().applyWeightToRemaining(1, 270)
    expect(weights()).toEqual([200, 100, 270])
  })

  it('redondea el objetivo a medio kilo', () => {
    seed([set('s1', 0)])
    useActiveWorkoutStore.getState().applyWeightToRemaining(1, 271.3)
    expect(weights()).toEqual([271.5])
  })
})

// F122: la propuesta del día escribe la escalada completa, en orden, sobre las pendientes
// de trabajo; completadas y calentamientos quedan intactos.
describe('activeWorkoutStore — applyEscalada por serie (F122)', () => {
  const set = (id: string, weightKg: number, overrides: Partial<ActiveSet> = {}): ActiveSet => ({
    id,
    exerciseId: 1,
    exerciseName: 'Prensa',
    setNumber: Number(id.replace(/\D/g, '')) || 1,
    weightKg,
    reps: 10,
    completed: false,
    ...overrides,
  })

  const seed = (sets: ActiveSet[]) => {
    useActiveWorkoutStore.setState({
      exercises: [{ exerciseId: 1, exerciseName: 'Prensa', sets }],
    })
  }

  const weights = () => useActiveWorkoutStore.getState().exercises[0].sets.map((s) => s.weightKg)

  beforeEach(() => {
    memory.clear()
    useActiveWorkoutStore.setState({ exercises: [] })
  })

  it('fija cada pendiente en orden con su peso de la escalada', () => {
    seed([set('s1', 80, { completed: true }), set('s2', 80), set('s3', 80), set('s4', 80)])
    useActiveWorkoutStore.getState().applyEscalada(1, [80, 85, 90])
    expect(weights()).toEqual([80, 80, 85, 90])
  })

  it('no toca completadas ni calentamientos', () => {
    seed([
      set('s1', 200, { completed: true }),
      set('s2', 100, { isWarmup: true }),
      set('s3', 0),
      set('s4', 0),
    ])
    useActiveWorkoutStore.getState().applyEscalada(1, [80, 90])
    expect(weights()).toEqual([200, 100, 80, 90])
  })

  it('redondea a medio kilo y deja intactas las series sin peso asignado', () => {
    seed([set('s1', 0), set('s2', 0), set('s3', 55)])
    useActiveWorkoutStore.getState().applyEscalada(1, [82.3, 91.7])
    expect(weights()).toEqual([82.5, 91.5, 55])
  })
})
