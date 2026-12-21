// @vitest-environment jsdom
// Propósito: useActiveSession conserva exactamente el objeto de retorno que consumen EntrenamientoPage y SesionPage tras el split (07c H9).
// Cubre: Fase 160 · T3 (S2, 07c H9) · Ejecutar: npm test
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('react-router-dom', () => ({
  useNavigate: () => () => undefined,
}))
vi.mock('@/store/activeWorkoutStore', () => {
  const state = {
    exercises: [] as unknown[],
    startedAt: null as string | null,
    warmupSeen: false,
    completeExercise: () => undefined,
    pushUndo: () => undefined,
    markWarmupSeen: () => undefined,
  }
  const hook = <T,>(selector: (s: typeof state) => T): T => selector(state)
  return { useActiveWorkoutStore: Object.assign(hook, { getState: () => state }) }
})
vi.mock('@/hooks/achievements/TrainingStatsContext', () => ({
  useTrainingStats: () => ({
    prs: [],
    prMap: new Map(),
    prByKey: new Map(),
    prMaxWeight: new Map(),
    streak: { currentStreak: 0 },
  }),
}))
vi.mock('@/hooks/useActiveProgram', () => ({
  useActiveProgram: () => ({ program: null, routine: null }),
}))
vi.mock('@/hooks/useSettings', () => ({
  useSetting: (key: string) => {
    const values: Record<string, unknown> = {
      keepScreenAwake: false,
      confirmLeaveSession: true,
      restVibrate: false,
      autoStartRest: false,
      loadProgressionPct: 2.5,
      showLoadSuggestion: true,
      units: 'kg',
      showRpe: true,
      showRir: false,
    }
    return values[key]
  },
  useWakeLock: () => undefined,
}))
vi.mock('@/hooks/useStartSession', () => ({
  useStartSession: () => ({
    startFreeExercise: async () => undefined,
    startRoutineDay: async () => undefined,
  }),
}))
vi.mock('@/hooks/useExerciseCatalog', () => ({
  useExerciseCatalog: () => ({ exercises: [] }),
}))
vi.mock('@/hooks/useExerciseNote', () => ({ useExerciseNotesMap: () => new Map() }))
vi.mock('@/hooks/useFinishWorkout', () => ({ useFinishWorkout: () => async () => null }))
vi.mock('@/hooks/useBlockSuggestions', () => ({ useBlockSuggestions: () => new Map() }))
vi.mock('@/platform', () => ({ isNative: () => false }))

import { useActiveSession } from '@/hooks/useActiveSession'

// Claves del objeto que devolvía useActiveSession antes del split (07c H9): el
// contrato que consumen EntrenamientoPage y SesionPage sin cambios.
const EXPECTED_KEYS = [
  'exercises',
  'startedAt',
  'totalVolume',
  'bodyweightReps',
  'completedSets',
  'totalSets',
  'pct',
  'suggestions',
  'dayProposalByExercise',
  'lastCompletedExercise',
  'saving',
  'showPicker',
  'showPlates',
  'confirmLeave',
  'zeroWeightConfirm',
  'showWarmup',
  'summary',
  'units',
  'prMap',
  'prByKey',
  'showRpe',
  'showRir',
  'showLoadSuggestion',
  'routineObjective',
  'categoryFor',
  'slugFor',
  'barKgFor',
  'noteFor',
  'completeExercise',
  'openPicker',
  'closePicker',
  'openPlates',
  'closePlates',
  'handleSetCompleted',
  'handleAddExercise',
  'handleRemoveExercise',
  'handleRemoveSet',
  'handleApplyWeight',
  'handleAddWarmup',
  'handleApplyEscalada',
  'handleFinish',
  'handleLeave',
  'confirmLeaveConfirm',
  'cancelLeave',
  'confirmZeroWeight',
  'cancelZeroWeight',
  'closeWarmup',
].sort()

describe('useActiveSession — contrato de retorno de la fachada (07c H9)', () => {
  it('devuelve exactamente las mismas claves que antes del split', () => {
    const { result } = renderHook(() => useActiveSession())
    expect(Object.keys(result.current).sort()).toEqual(EXPECTED_KEYS)
  })

  it('mantiene valores por defecto y el mapeo de ajustes', () => {
    const { result } = renderHook(() => useActiveSession(new Map()))
    expect(result.current.units).toBe('kg')
    expect(result.current.showRpe).toBe(true)
    expect(result.current.showRir).toBe(false)
    expect(result.current.showLoadSuggestion).toBe(true)
    expect(result.current.suggestions).toEqual(new Map())
    expect(result.current.dayProposalByExercise).toEqual({})
    expect(result.current.categoryFor(99)).toBeUndefined()
    expect(result.current.slugFor(99)).toBeUndefined()
    expect(result.current.barKgFor(99)).toBeNull()
    expect(result.current.noteFor(99)).toBeUndefined()
    for (const fn of [
      'openPicker',
      'closePicker',
      'openPlates',
      'closePlates',
      'handleSetCompleted',
      'handleAddExercise',
      'handleRemoveExercise',
      'handleRemoveSet',
      'handleApplyWeight',
      'handleAddWarmup',
      'handleApplyEscalada',
      'handleFinish',
      'handleLeave',
      'confirmLeaveConfirm',
      'cancelLeave',
      'confirmZeroWeight',
      'cancelZeroWeight',
      'closeWarmup',
      'completeExercise',
    ] as const) {
      expect(typeof result.current[fn], fn).toBe('function')
    }
  })
})
