// @vitest-environment jsdom
// Propósito: Con la sesión vencida la guardia única de solo lectura bloquea escrituras de datos y deja exportar, cambiar ajustes y resetear; el entreno en curso empezado antes del vencimiento se termina y guarda, y uno iniciado después no queda exento.
// Cubre: F149.2 T2 (S6) · Ejecutar: npx vitest run tests/integracion/sessionRevalidationReadOnly.test.tsx
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import type { ReactNode } from 'react'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { STORAGE_KEYS } from '@/contracts/storage'
import { exportBackup } from '@/data/maintenance/exportBackup'
import { performFactoryReset, type FactoryResetDeps } from '@/data/maintenance/reset'
import {
  guardUserDataWrite,
  isUserDataReadOnly,
  setReadOnlyReason,
} from '@/data/readOnlyGuard'
import { bodyWeightRepo } from '@/data/repositories/facades/body'
import { metaRepo } from '@/data/repositories/facades/meta'
import { db } from '@/data/repositories/dexie/db'
import type { SaveWorkoutSessionResult } from '@/data/workoutSession'
import { SETTINGS_META_KEY } from '@/domain/settings'
import { AuthProvider } from '@/hooks/AuthProvider'
import { SessionValidityProvider } from '@/components/account/SessionValidityProvider'
import { useFinishWorkout } from '@/hooks/useFinishWorkout'
import { updateSettings } from '@/hooks/settingsStore'
import { useBodyWeightMutations } from '@/hooks/useBodyWeight'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { makeFakeAuthRepo, SESSION_A } from '../helpers/cuenta/fakeAuthRepo'

const DAY = 86_400_000
const DB_NAME = 'GymLabDB'
const VALIDATED_KEY = `${STORAGE_KEYS.sessionValidatedPrefix}${SESSION_A.userId}`

const memoryStorage = () => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  }
}

const setOnline = (online: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online })
}

const wrapperFor = (repo: ReturnType<typeof makeFakeAuthRepo>['repo']) => {
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
      <AuthProvider repo={repo} apply={vi.fn()}>
        <SessionValidityProvider>{children}</SessionValidityProvider>
      </AuthProvider>
    </MemoryRouter>
  )
  return Wrapper
}

const fakeOfflineRepo = () =>
  makeFakeAuthRepo({
    getSession: vi.fn(async () => SESSION_A),
    revalidateSession: vi.fn(async () => {
      throw new Error('no debería revalidar sin red')
    }),
  }).repo

const seedExpired = (daysAgo = 31): string => {
  const iso = new Date(Date.now() - daysAgo * DAY).toISOString()
  return iso
}

beforeEach(async () => {
  vi.clearAllMocks()
  setOnline(false)
  vi.stubGlobal('localStorage', memoryStorage())
  useActiveWorkoutStore.getState().reset()
  setReadOnlyReason('session-expired', false)
  setReadOnlyReason('legacy-window', false)
  if (await Dexie.exists(DB_NAME)) await Dexie.delete(DB_NAME)
})

afterEach(async () => {
  cleanup()
  useActiveWorkoutStore.getState().reset()
  setReadOnlyReason('session-expired', false)
  setReadOnlyReason('legacy-window', false)
  delete (window.navigator as unknown as { onLine?: unknown }).onLine
  vi.unstubAllGlobals()
  if (await Dexie.exists(DB_NAME)) await Dexie.delete(DB_NAME)
})

describe('sesión vencida: solo lectura sin perder nada', () => {
  it('bloquea una escritura y permite exportar, ajustes del dispositivo y reset', async () => {
    localStorage.setItem(VALIDATED_KEY, seedExpired())
    const blocked: Array<{ reason?: string }> = []
    const onBlocked = (event: Event) => blocked.push((event as CustomEvent).detail ?? {})
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, onBlocked)
    try {
      const { result } = renderHook(() => useBodyWeightMutations(), {
        wrapper: wrapperFor(fakeOfflineRepo()),
      })
      await waitFor(() => expect(isUserDataReadOnly()).toBe(true))

      await act(async () => {
        await result.current.addToday(80)
      })
      expect(await bodyWeightRepo.getAll()).toHaveLength(0)
      expect(blocked).toHaveLength(1)
      expect(blocked[0]?.reason).toBe('session-expired')

      const backup = await exportBackup()
      expect(backup.app).toBe('GymLab')

      await updateSettings({ language: 'es' })
      expect((await metaRepo.getJson<{ language?: string }>(SETTINGS_META_KEY, {})).language).toBe(
        'es',
      )

      let reloaded = false
      const deps: FactoryResetDeps = {
        cancelNotifications: async () => {},
        resetStores: () => {},
        transaction: async (scope) => scope(),
        getTables: () => [],
        deleteBackups: async () => {},
        clearStorage: () => {},
        reload: () => {
          reloaded = true
        },
      }
      await performFactoryReset(deps)
      expect(reloaded).toBe(true)
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, onBlocked)
    }
  })

  it('un entreno en curso empezado antes del vencimiento se termina y guarda; el resto sigue bloqueado', async () => {
    const lastValidatedAt = seedExpired(31)
    localStorage.setItem(VALIDATED_KEY, lastValidatedAt)
    const expiresAt = Date.parse(lastValidatedAt) + 30 * DAY
    const startedAt = new Date(expiresAt - 3_600_000).toISOString()
    useActiveWorkoutStore.setState({
      startedAt,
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

    const finish = renderHook(() => useFinishWorkout([]), {
      wrapper: wrapperFor(fakeOfflineRepo()),
    })
    await waitFor(() => expect(isUserDataReadOnly()).toBe(true))

    let saved: SaveWorkoutSessionResult | null = null
    await act(async () => {
      saved = await finish.result.current()
    })

    expect(saved).not.toBeNull()
    expect(await db.workouts.toArray()).toHaveLength(1)
    expect(await db.workoutSets.toArray()).toHaveLength(1)
    expect(useActiveWorkoutStore.getState().startedAt).toBeNull()

    // Sin entreno activo exento, cualquier escritura vuelve a quedar bloqueada.
    expect(guardUserDataWrite('default')).toBe(false)
    finish.unmount()
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      const body = renderHook(() => useBodyWeightMutations(), {
        wrapper: wrapperFor(fakeOfflineRepo()),
      })
      await waitFor(() => expect(isUserDataReadOnly()).toBe(true))
      await act(async () => {
        await body.result.current.addToday(80)
      })
      expect(await bodyWeightRepo.getAll()).toHaveLength(0)
      expect(blocked).toHaveBeenCalled()
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })

  it('un entreno iniciado después del vencimiento no queda exento', async () => {
    const lastValidatedAt = seedExpired(31)
    localStorage.setItem(VALIDATED_KEY, lastValidatedAt)
    const expiresAt = Date.parse(lastValidatedAt) + 30 * DAY
    const startedAt = new Date(Math.max(expiresAt + 60_000, Date.now() - 60_000)).toISOString()
    useActiveWorkoutStore.setState({ startedAt })

    renderHook(() => useFinishWorkout([]), { wrapper: wrapperFor(fakeOfflineRepo()) })
    await waitFor(() => expect(isUserDataReadOnly()).toBe(true))

    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      expect(guardUserDataWrite('workout')).toBe(false)
      expect(guardUserDataWrite('finishWorkout')).toBe(false)
      expect(blocked).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })
})
