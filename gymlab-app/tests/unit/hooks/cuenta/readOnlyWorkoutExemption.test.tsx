// @vitest-environment jsdom
// Propósito: Un entreno empezado con la ventana legacy abierta (día ≤ 90) se puede editar y guardar tras cruzar a solo lectura (día ≥ 91), también tras reabrir la app; empezar un entreno nuevo y las demás escrituras siguen bloqueadas.
// Cubre: F148.7 S5 (L4; Q2/S7) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/readOnlyWorkoutExemption.test.tsx
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import '@/i18n'
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { LegacyWindowProvider } from '@/components/legacy/LegacyWindowProvider'
import { ExerciseBlock } from '@/components/workout/ExerciseBlock'
import { db } from '@/data/repositories/dexie/db'
import { bodyWeightRepo } from '@/data/repositories/facades/body'
import { isUserDataReadOnly, setUserDataReadOnly } from '@/data/readOnlyGuard'
import { useBodyWeightMutations } from '@/hooks/useBodyWeight'
import { saveWorkoutNote } from '@/hooks/useWorkoutNote'
import { addLocalDays } from '@/domain/dates'
import { legacyWindowState } from '@/domain/legacyWindow'
import { useFinishWorkout } from '@/hooks/useFinishWorkout'
import { useStartSession } from '@/hooks/useStartSession'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import type { SaveWorkoutSessionResult } from '@/data/workoutSession'

const DB_NAME = 'GymLabDB'
const CUT = '2027-01-10'

const dayLocalDate = (day: number) => addLocalDays(CUT, day - 1)
const stateAt = (day: number) =>
  legacyWindowState({ cohort: 'legacy', cutoverLocalDate: CUT, todayLocalDate: dayLocalDate(day) })

// Mediodía local del día indicado: su fecha local es siempre ese día, sin depender de la zona.
const localNoonISO = (localDate: string): string => {
  const [year, month, day] = localDate.split('-').map(Number)
  return new Date(year!, month! - 1, day!, 12).toISOString()
}

const wrapperAt = (day: number) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <LegacyWindowProvider state={stateAt(day)}>{children}</LegacyWindowProvider>
  }

// Sesión activa del día 90 tal como queda persistida al cerrar la app ese día.
const activeWorkoutOnDay = (day: number) =>
  useActiveWorkoutStore.setState({
    startedAt: localNoonISO(dayLocalDate(day)),
    exercises: [
      {
        exerciseId: 1,
        exerciseName: 'Prensa',
        sets: [
          {
            id: 's1',
            exerciseId: 1,
            exerciseName: 'Prensa',
            setNumber: 1,
            weightKg: 80,
            reps: 10,
            completed: true,
          },
        ],
      },
    ],
  })

const renderExerciseBlock = (day: number) =>
  render(
    <LegacyWindowProvider state={stateAt(day)}>
      <ExerciseBlock exerciseId={1} prMap={new Map()} units="kg" showLoadSuggestion={false} />
    </LegacyWindowProvider>,
  )

beforeEach(async () => {
  vi.clearAllMocks()
  setUserDataReadOnly(false)
  useActiveWorkoutStore.getState().reset()
  if (await Dexie.exists(DB_NAME)) await Dexie.delete(DB_NAME)
})

afterEach(async () => {
  cleanup()
  setUserDataReadOnly(false)
  useActiveWorkoutStore.getState().reset()
  if (await Dexie.exists(DB_NAME)) await Dexie.delete(DB_NAME)
})

describe('entreno empezado antes del solo lectura (S5)', () => {
  it('empezado el día 90 se puede terminar y guardar el día 91 tras reabrir la app', async () => {
    // Día 90: la ventana está abierta y el entreno arranca desde el flujo real.
    const open = renderHook(() => useStartSession(), { wrapper: wrapperAt(90) })
    await act(async () => {
      await open.result.current.startFreeExercise(1, 'Prensa')
    })
    const startedAt = useActiveWorkoutStore.getState().startedAt
    expect(startedAt).not.toBeNull()
    expect(useActiveWorkoutStore.getState().exercises).toHaveLength(1)
    // Una serie completada antes de cruzar a solo lectura.
    const set = useActiveWorkoutStore.getState().exercises[0]!.sets[0]!
    useActiveWorkoutStore.getState().updateSet(1, set.id, {
      weightKg: 80,
      reps: 10,
      completed: true,
    })
    open.unmount()

    // Día 91 (app reabierta): rige el solo lectura, pero la sesión empezada el día 90 se guarda.
    const finish = renderHook(() => useFinishWorkout([]), { wrapper: wrapperAt(91) })
    expect(isUserDataReadOnly()).toBe(true)

    let saved: SaveWorkoutSessionResult | null = null
    await act(async () => {
      saved = await finish.result.current()
    })

    expect(saved).not.toBeNull()
    expect(saved!.completedSets).toBe(1)
    const workouts = await db.workouts.toArray()
    expect(workouts).toHaveLength(1)
    expect(workouts[0]!.startedAt).toBe(startedAt)
    const sets = await db.workoutSets.toArray()
    expect(sets).toHaveLength(1)
    expect(sets[0]).toMatchObject({ workoutId: saved!.workoutId, weightKg: 80, reps: 10, completed: true })
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()

    // La nota del workout recién guardado sí se puede escribir; la de otro, no.
    const update = vi.fn(async (_id: number, _patch: { notes: string }) => undefined)
    await saveWorkoutNote(update, saved!.workoutId, 'nota del entreno heredado')
    expect(update).toHaveBeenCalledWith(saved!.workoutId, { notes: 'nota del entreno heredado' })
    const otherUpdate = vi.fn(async (_id: number, _patch: { notes: string }) => undefined)
    await saveWorkoutNote(otherUpdate, saved!.workoutId + 1, 'otra nota')
    expect(otherUpdate).not.toHaveBeenCalled()
  })

  it('empezar un entreno nuevo el día 91 queda bloqueado', async () => {
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      const start = renderHook(() => useStartSession(), { wrapper: wrapperAt(91) })
      expect(isUserDataReadOnly()).toBe(true)

      await act(async () => {
        await start.result.current.startFreeExercise(1, 'Prensa')
      })
      await act(async () => {
        await start.result.current.startRoutineDay(
          [{ exerciseId: 1, exerciseName: 'Prensa', targetSets: 3, targetReps: 10 }],
          1,
          1,
        )
      })

      expect(useActiveWorkoutStore.getState().startedAt).toBeNull()
      expect(useActiveWorkoutStore.getState().exercises).toEqual([])
      expect(blocked).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })

  it('editar las series del entreno en curso el día 91 está permitido', () => {
    activeWorkoutOnDay(90)
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      renderExerciseBlock(91)
      expect(isUserDataReadOnly()).toBe(true)

      fireEvent.change(screen.getByLabelText('Peso en kg'), { target: { value: '85' } })
      expect(useActiveWorkoutStore.getState().exercises[0]!.sets[0]!.weightKg).toBe(85)

      fireEvent.click(screen.getByRole('button', { name: /Añadir serie/i }))
      expect(useActiveWorkoutStore.getState().exercises[0]!.sets).toHaveLength(2)
      expect(blocked).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })

  it('durante un entreno exento el día 91 el peso corporal sigue bloqueado y la serie se edita', async () => {
    activeWorkoutOnDay(90)
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      const weight = renderHook(() => useBodyWeightMutations(), { wrapper: wrapperAt(91) })
      await act(async () => {
        await weight.result.current.addToday(80)
      })
      expect(await bodyWeightRepo.getAll()).toHaveLength(0)
      expect(blocked).toHaveBeenCalledTimes(1)

      renderExerciseBlock(91)
      fireEvent.change(screen.getByLabelText('Peso en kg'), { target: { value: '85' } })
      expect(useActiveWorkoutStore.getState().exercises[0]!.sets[0]!.weightKg).toBe(85)
      expect(blocked).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })

  it('con un entreno heredado en curso, empezar otro el día 91 sigue bloqueado', async () => {
    activeWorkoutOnDay(90)
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      const start = renderHook(() => useStartSession(), { wrapper: wrapperAt(91) })
      await act(async () => {
        await start.result.current.startRoutineDay(
          [{ exerciseId: 2, exerciseName: 'Remo', targetSets: 3, targetReps: 10 }],
          1,
          1,
        )
      })

      expect(blocked).toHaveBeenCalledTimes(1)
      // La sesión del día 90 sigue intacta: no se reemplazó por un entreno nuevo.
      const state = useActiveWorkoutStore.getState()
      expect(state.startedAt).toBe(localNoonISO(dayLocalDate(90)))
      expect(state.exercises.map((ex) => ex.exerciseName)).toEqual(['Prensa'])
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })

  it('sin entreno heredado, las demás escrituras del día 91 siguen bloqueadas', async () => {
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      const session = renderHook(() => useStartSession(), { wrapper: wrapperAt(91) })
      await act(async () => {
        await session.result.current.startFreeExercise(1, 'Prensa')
      })
      expect(useActiveWorkoutStore.getState().startedAt).toBeNull()
      expect(blocked).toHaveBeenCalledTimes(1)
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })
})
