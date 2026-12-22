// @vitest-environment jsdom
// Propósito: En solo lectura se bloquea una escritura de datos del usuario (sin tocar la tabla y avisando para ir al login) mientras exportar, ajustes del dispositivo y reset de fábrica siguen disponibles.
// Cubre: F148.7 S2 (Q2, Q7, Q9) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/readOnlyGuard.test.tsx
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { READ_ONLY_BLOCKED_EVENT } from '@/contracts/readOnly'
import { setUserDataReadOnly } from '@/data/readOnlyGuard'
import { useBodyWeightMutations } from '@/hooks/useBodyWeight'
import { bodyWeightRepo } from '@/data/repositories/facades/body'
import { metaRepo } from '@/data/repositories/facades/meta'
import { exportBackup } from '@/data/maintenance/exportBackup'
import { SETTINGS_META_KEY } from '@/domain/settings'
import { updateSettings } from '@/hooks/settingsStore'
import { performFactoryReset, type FactoryResetDeps } from '@/data/maintenance/reset'

const DB_NAME = 'GymLabDB'

beforeEach(async () => {
  vi.clearAllMocks()
  setUserDataReadOnly(false)
  if (await Dexie.exists(DB_NAME)) await Dexie.delete(DB_NAME)
})

afterEach(async () => {
  setUserDataReadOnly(false)
  cleanup()
  await Dexie.delete(DB_NAME)
})

describe('guardia única de solo lectura', () => {
  it('bloquea una escritura de peso, no escribe en Dexie y emite el aviso para ir al login', async () => {
    const blocked = vi.fn()
    window.addEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    try {
      const { result } = renderHook(() => useBodyWeightMutations())
      setUserDataReadOnly(true)

      await act(async () => {
        await result.current.addToday(80)
      })

      expect(await bodyWeightRepo.getAll()).toHaveLength(0)
      expect(blocked).toHaveBeenCalledTimes(1)

      setUserDataReadOnly(false)
      await act(async () => {
        await result.current.addToday(80)
      })
      expect(await bodyWeightRepo.getAll()).toHaveLength(1)
    } finally {
      window.removeEventListener(READ_ONLY_BLOCKED_EVENT, blocked)
    }
  })

  it('permite exportar, cambiar ajustes del dispositivo y resetear a fábrica en solo lectura', async () => {
    setUserDataReadOnly(true)

    const backup = await exportBackup()
    expect(backup.app).toBe('GymLab')

    await updateSettings({ language: 'es' })
    expect((await metaRepo.getJson<{ language?: string }>(SETTINGS_META_KEY, {})).language).toBe('es')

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
  })
})
