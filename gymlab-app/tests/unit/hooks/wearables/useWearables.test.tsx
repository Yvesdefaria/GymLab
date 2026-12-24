// @vitest-environment jsdom
// Propósito: Hooks para T5: overview de wearables y pulso por workout exponen datos/estado y acciones protegidas por solo lectura, sin que los componentes toquen data.
// Cubre: Fase 161 T4/T5 (S4, S6, S7) · Ejecutar: npx vitest run tests/unit/hooks/wearables/useWearables.test.tsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { useEffect, useRef, useState } from 'react'

const {
  statusState,
  listeners,
  lastResultRef,
  refreshSpy,
  connectSpy,
  openSettingsSpy,
  openPlayStoreSpy,
  queryResultRef,
  workoutViewRef,
  loadOverviewSpy,
  loadWorkoutSpy,
  readOnlyRef,
  guardSpy,
} = vi.hoisted(() => ({
  statusState: { value: 'connected' as 'unavailable' | 'notConnected' | 'partial' | 'connected' },
  listeners: new Set<(status: string) => void>(),
  lastResultRef: { current: null as unknown },
  refreshSpy: vi.fn(async () => ({})),
  connectSpy: vi.fn(async () => ({})),
  openSettingsSpy: vi.fn(async () => undefined),
  openPlayStoreSpy: vi.fn(async () => undefined),
  queryResultRef: { current: null as unknown },
  workoutViewRef: { current: null as unknown },
  loadOverviewSpy: vi.fn(async () => queryResultRef.current),
  loadWorkoutSpy: vi.fn(async () => workoutViewRef.current),
  readOnlyRef: { value: false },
  guardSpy: vi.fn(() => !readOnlyRef.value),
}))

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (query: () => Promise<unknown>, deps: unknown[] = []) => {
    const [value, setValue] = useState<unknown>(undefined)
    const queryRef = useRef(query)
    queryRef.current = query
    const depKey = JSON.stringify(deps)
    useEffect(() => {
      let active = true
      Promise.resolve(queryRef.current()).then((result) => {
        if (active) setValue(result)
      })
      return () => {
        active = false
      }
    }, [depKey])
    return value
  },
}))

vi.mock('@/data/wearableService', () => ({
  wearableService: {
    getStatus: () => statusState.value,
    getLastResult: () => lastResultRef.current,
    subscribe: (listener: (status: string) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    subscribeResults: () => () => undefined,
    refresh: refreshSpy,
    connect: connectSpy,
    openHealthConnectSettings: openSettingsSpy,
    showHealthConnectInPlayStore: openPlayStoreSpy,
  },
  getWearableStatus: () => statusState.value,
  getLastWearableResult: () => lastResultRef.current,
  subscribeWearableStatus: (listener: (status: string) => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  subscribeWearableResults: () => () => undefined,
}))
vi.mock('@/data/wearableQueries', () => ({
  loadWearablesOverview: loadOverviewSpy,
  loadWorkoutHeartRate: loadWorkoutSpy,
}))
vi.mock('@/data/readOnlyGuard', () => ({
  isUserDataReadOnly: () => readOnlyRef.value,
  guardUserDataWrite: guardSpy,
}))

const { useWearablesOverview, useWorkoutHeartRate } = await import('@/hooks/useWearables')

const overviewData = {
  latestSession: null,
  lastSleep: null,
  restingHeartRate: null,
  unmatchedWatchSessions: [],
  sourceLabel: null,
  lastUpdatedAt: null,
}

const overviewPermissions = {
  heartRate: true,
  sleep: false,
  restingHeartRate: true,
  exercise: true,
  calories: false,
}

const workoutView = {
  heartRate: null,
  watchCalories: null,
  watchSession: null,
}

beforeEach(() => {
  statusState.value = 'connected'
  listeners.clear()
  lastResultRef.current = {
    status: 'partial',
    permissions: {
      heartRate: true,
      sleep: false,
      restingHeartRate: true,
      exercise: true,
      calories: false,
    },
    outcomes: {
      heartRate: 'ok',
      sleep: 'noPermission',
      restingHeartRate: 'noData',
      exercise: 'ok',
      calories: 'noPermission',
    },
    written: { heartRate: 1, sleep: 0, restingHeartRate: 0, exercise: 1 },
    range: null,
    lastSyncAt: null,
  }
  refreshSpy.mockClear().mockResolvedValue({})
  connectSpy.mockClear().mockResolvedValue({})
  openSettingsSpy.mockClear().mockResolvedValue(undefined)
  openPlayStoreSpy.mockClear().mockResolvedValue(undefined)
  guardSpy.mockClear().mockImplementation(() => !readOnlyRef.value)
  readOnlyRef.value = false
  queryResultRef.current = overviewData
  workoutViewRef.current = workoutView
  loadOverviewSpy.mockClear()
  loadWorkoutSpy.mockClear()
})

afterEach(() => {
  cleanup()
})

describe('useWearablesOverview', () => {
  it('devuelve el resumen, el estado y refresca en modo auto al montar', async () => {
    const { result } = renderHook(() => useWearablesOverview())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.status).toBe('connected')
    expect(result.current.latestSession).toBeNull()
    expect(result.current.unmatchedWatchSessions).toEqual([])
    expect(result.current.permissions).toMatchObject({
      heartRate: true,
      sleep: false,
      calories: false,
    })
    expect(result.current.outcomes).toMatchObject({
      sleep: 'noPermission',
      restingHeartRate: 'noData',
    })
    expect(loadOverviewSpy).toHaveBeenCalled()
    expect(refreshSpy).toHaveBeenCalledTimes(1)
  })

  it('expone connect y refresh protegidos por la guardia de escritura', async () => {
    const { result } = renderHook(() => useWearablesOverview())
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.refresh()
    })
    expect(refreshSpy).toHaveBeenCalledTimes(2)

    await act(async () => {
      await result.current.connect()
    })
    expect(guardSpy).toHaveBeenCalled()
    expect(connectSpy).toHaveBeenCalledTimes(1)

    readOnlyRef.value = true
    await act(async () => {
      await result.current.connect()
    })
    expect(connectSpy).toHaveBeenCalledTimes(1)
  })

  it('en solo lectura no dispara el refresh automático al montar', async () => {
    readOnlyRef.value = true
    renderHook(() => useWearablesOverview())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(refreshSpy).not.toHaveBeenCalled()
  })

  it('en solo lectura refresh tampoco llama al servicio ni explota', async () => {
    readOnlyRef.value = true
    const { result } = renderHook(() => useWearablesOverview())
    await act(async () => {
      await result.current.refresh()
    })
    expect(refreshSpy).not.toHaveBeenCalled()
  })

  it('expone statusKnown según haya resultado y las acciones de Health Connect/Play Store', async () => {
    lastResultRef.current = null
    const { result, unmount } = renderHook(() => useWearablesOverview())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.statusKnown).toBe(false)
    unmount()

    lastResultRef.current = { status: 'connected', permissions: { ...overviewPermissions } }
    const second = renderHook(() => useWearablesOverview())
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    expect(second.result.current.statusKnown).toBe(true)
    await act(async () => {
      await second.result.current.openHealthConnectSettings()
      await second.result.current.openPlayStore()
    })
    expect(openSettingsSpy).toHaveBeenCalledTimes(1)
    expect(openPlayStoreSpy).toHaveBeenCalledTimes(1)
    openSettingsSpy.mockRejectedValueOnce(new Error('sin actividad'))
    await act(async () => {
      await expect(second.result.current.openHealthConnectSettings()).resolves.toBeUndefined()
    })
  })

  it('en web (unavailable) muestra el estado sin datos inventados', async () => {
    statusState.value = 'unavailable'
    const { result } = renderHook(() => useWearablesOverview())
    await waitFor(() => expect(result.current.status).toBe('unavailable'))
    expect(result.current.latestSession).toBeNull()
  })
})

describe('useWorkoutHeartRate', () => {
  it('carga el pulso del workout por id y expone calorías del reloj', async () => {
    workoutViewRef.current = {
      heartRate: {
        avgBpm: 128,
        maxBpm: 160,
        sampleCount: 20,
        curveKind: 'curve',
        points: [{ t: 1, bpm: 128 }],
        source: 'com.reloj',
        sourceLabel: 'FitCloudPro',
      },
      watchCalories: 210,
      watchSession: { externalId: 's1', calories: 210 },
    }
    const { result } = renderHook(() => useWorkoutHeartRate(7))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(loadWorkoutSpy).toHaveBeenCalledWith(7)
    expect(result.current.heartRate?.avgBpm).toBe(128)
    expect(result.current.watchCalories).toBe(210)
    expect(result.current.status).toBe('connected')
  })

  it('expone refresh protegido por solo lectura', async () => {
    const { result } = renderHook(() => useWorkoutHeartRate(7))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => {
      await result.current.refresh()
    })
    expect(refreshSpy).toHaveBeenCalledTimes(1)
    readOnlyRef.value = true
    await act(async () => {
      await result.current.refresh()
    })
    expect(refreshSpy).toHaveBeenCalledTimes(1)
  })

  it('sin workout devuelve vacío sin consultar', async () => {
    const { result } = renderHook(() => useWorkoutHeartRate(null))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(loadWorkoutSpy).not.toHaveBeenCalled()
    expect(result.current.heartRate).toBeNull()
    expect(result.current.watchCalories).toBeNull()
  })
})
