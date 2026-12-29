// @vitest-environment jsdom
// Propósito: el aviso de deshacer nombra el peso en la unidad del usuario y guarda kg.
// Cubre: F160.F · Ejecutar: npm test -- applyWeightUndoUnits
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import type { TFunction } from 'i18next'
import { useSessionActions } from '@/hooks/activeSession/useSessionActions'
import type { SessionActionsInput } from '@/hooks/activeSession/useSessionActions'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'

const run = (units: 'kg' | 'lb') => {
  const pushUndo = vi.fn()
  const applyWeightToRemaining = vi.fn()
  useActiveWorkoutStore.setState({
    exercises: [{ exerciseId: 7, exerciseName: 'Press', sets: [] }],
    applyWeightToRemaining,
  } as never)
  const input = {
    settings: { units },
    catalogExercises: [],
    hasActiveSession: true,
    pushUndo,
    t: ((key: string) => key) as unknown as TFunction,
  } as unknown as SessionActionsInput
  const { result } = renderHook(() => useSessionActions(input))
  result.current.handleApplyWeight(7, 60)
  return { pushUndo, applyWeightToRemaining }
}

afterEach(() => {
  cleanup()
  useActiveWorkoutStore.setState(useActiveWorkoutStore.getInitialState(), true)
})

describe('deshacer un peso sugerido', () => {
  it('en libras muestra libras y aplica los mismos kg', () => {
    const { pushUndo, applyWeightToRemaining } = run('lb')
    expect(pushUndo).toHaveBeenCalledWith('Press (132.3 lb)')
    expect(applyWeightToRemaining).toHaveBeenCalledWith(7, 60)
  })

  it('en kg queda como antes', () => {
    expect(run('kg').pushUndo).toHaveBeenCalledWith('Press (60 kg)')
  })
})
