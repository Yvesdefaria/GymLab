// @vitest-environment jsdom
// Propósito: Un latido nuevo repinta solo el chip de la cabecera y no vuelve a renderizar la página de sesión activa (EntrenamientoPage).
// Cubre: Fase 161 T8b (S11) · Ejecutar: npx vitest run tests/unit/pantallas/wearables/liveHeartRatePageRender.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { LiveHeartRateSnapshot } from '@/domain/liveHeartRate'

const hoisted = vi.hoisted(() => {
  const progressRenders = { count: 0 }
  const initial: LiveHeartRateSnapshot = {
    statusKnown: true,
    supported: true,
    bluetoothOn: true,
    permission: true,
    device: { name: 'HR Watch 4F2A' },
    state: 'connected',
    active: true,
    bpm: 128,
    stale: false,
    lastSampleAt: Date.now(),
  }
  let snapshot = initial
  const listeners = new Set<(next: LiveHeartRateSnapshot) => void>()
  const service = {
    getSnapshot: vi.fn(() => snapshot),
    subscribe: vi.fn((listener: (next: LiveHeartRateSnapshot) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }),
    startWorkout: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    stopWorkout: vi.fn(async () => undefined),
    stopTest: vi.fn(async () => undefined),
    reconnect: vi.fn(async () => undefined),
  }
  return {
    progressRenders,
    service,
    emit(patch: Partial<LiveHeartRateSnapshot>) {
      snapshot = { ...snapshot, ...patch }
      for (const listener of [...listeners]) listener(snapshot)
    },
  }
})

vi.mock('@/data/liveHeartRateService', () => ({ liveHeartRateService: hoisted.service }))
vi.mock('@/platform', () => ({
  isNative: () => false,
  onAppStateChange: async () => ({ remove: () => undefined }),
}))
vi.mock('@/hooks/useElapsedClock', () => ({ useElapsedClock: () => '24:16' }))
vi.mock('@/hooks/useActiveProgram', () => ({ useActiveProgram: () => ({ program: null }) }))
vi.mock('@/hooks/useBodyWeight', () => ({ useBodyWeight: () => ({ today: null }) }))
vi.mock('@/hooks/useRecentLoadHistory', () => ({
  useRecentLoadHistory: () => ({ loadAverages: new Map(), allSetsByExercise: new Map() }),
}))
const noop = () => undefined
vi.mock('@/hooks/useActiveSession', () => ({
  useActiveSession: () => ({
    exercises: [],
    startedAt: '2026-12-24T10:00:00.000Z',
    totalVolume: 0,
    bodyweightReps: 0,
    completedSets: 0,
    totalSets: 0,
    pct: 0,
    suggestions: new Map(),
    dayProposalByExercise: new Map(),
    lastCompletedExercise: null,
    routineObjective: null,
    saving: false,
    showPicker: false,
    showPlates: false,
    confirmLeave: false,
    zeroWeightConfirm: 0,
    showWarmup: false,
    summary: null,
    units: 'kg',
    prMap: new Map(),
    prByKey: new Map(),
    showRpe: false,
    showRir: false,
    showLoadSuggestion: false,
    categoryFor: () => undefined,
    slugFor: () => undefined,
    barKgFor: () => undefined,
    noteFor: () => undefined,
    completeExercise: noop,
    openPicker: noop,
    closePicker: noop,
    openPlates: noop,
    closePlates: noop,
    handleSetCompleted: noop,
    handleAddExercise: async () => undefined,
    handleRemoveExercise: noop,
    handleRemoveSet: noop,
    handleApplyWeight: noop,
    handleAddWarmup: noop,
    handleApplyEscalada: noop,
    handleFinish: noop,
    handleLeave: noop,
    confirmLeaveConfirm: noop,
    cancelLeave: noop,
    confirmZeroWeight: noop,
    cancelZeroWeight: noop,
    closeWarmup: noop,
  }),
}))
vi.mock('@/components/workout/SessionProgress', () => ({
  SessionProgress: () => {
    hoisted.progressRenders.count += 1
    return <div data-testid="session-progress" />
  },
}))
vi.mock('@/components/workout/RestTimer', () => ({ RestTimer: () => null }))
vi.mock('@/components/session/SessionHeaderNote', () => ({ SessionHeaderNote: () => null }))
vi.mock('@/components/ui/UndoToast', () => ({ UndoToast: () => null }))

const { EntrenamientoPage } = await import('@/pages/EntrenamientoPage')
// La página carga el chip en diferido: se precarga aquí para que la primera transformación
// (lenta con toda la suite en paralelo) no consuma el plazo de `findByRole`.
await import('@/components/wearables/LiveHeartRateChip')

beforeEach(() => {
  hoisted.progressRenders.count = 0
  hoisted.service.startWorkout.mockClear()
  hoisted.service.stop.mockClear()
})

afterEach(cleanup)

describe('EntrenamientoPage — chip de pulso aislado', () => {
  it('un tick de bpm actualiza el chip sin re-renderizar la página', async () => {
    render(
      <MemoryRouter initialEntries={['/entrenamiento/active']}>
        <EntrenamientoPage />
      </MemoryRouter>,
    )
    expect(
      await screen.findByRole('button', { name: 'Pulso: 128 latidos por minuto' }, { timeout: 10_000 }),
    ).toBeTruthy()
    expect(hoisted.progressRenders.count).toBe(1)

    act(() => {
      hoisted.emit({ bpm: 132 })
    })
    expect(screen.getByRole('button', { name: 'Pulso: 132 latidos por minuto' })).toBeTruthy()
    expect(hoisted.progressRenders.count).toBe(1)
  })
})
