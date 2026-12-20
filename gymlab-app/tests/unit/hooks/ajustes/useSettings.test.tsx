// @vitest-environment jsdom
// Propósito: useSettings conserva ambos campos cuando dos update seguidos ocurren sin re-render, y mantiene la carga persistida y el track del cambio.
// Cubre: Fase 160 T1 (S5)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'

const track = vi.hoisted(() => vi.fn())
vi.mock('@/lib/telemetry', () => ({ track }))

import { db } from '@/data/repositories/dexie/db'
import { metaRepo } from '@/data/repositories/dexie/metaRepo'
import { useSettings } from '@/hooks/useSettings'
import {
  DEFAULT_SETTINGS,
  SETTINGS_META_KEY,
  type AppSettings,
} from '@/domain/settings'

beforeEach(async () => {
  vi.clearAllMocks()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
})

afterEach(async () => {
  cleanup()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
})

describe('useSettings — updates consecutivos', () => {
  it('conserva los dos campos cuando dos update ocurren antes de re-renderizar', async () => {
    const { result } = renderHook(() => useSettings())
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => {
      const first = result.current.update({ autoStartRest: false })
      const second = result.current.update({ restSound: false })
      await Promise.all([first, second])
    })

    const persisted = await metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
    expect(persisted.autoStartRest).toBe(false)
    expect(persisted.restSound).toBe(false)
  })

  it('lee los settings persistidos sobre los defaults y update persiste el patch con track', async () => {
    await metaRepo.setJson(SETTINGS_META_KEY, { units: 'lb' })
    const { result } = renderHook(() => useSettings())
    await waitFor(() => expect(result.current.loaded).toBe(true))

    expect(result.current.settings.units).toBe('lb')
    expect(result.current.settings.language).toBe(DEFAULT_SETTINGS.language)

    await act(async () => {
      await result.current.update({ showRpe: true })
    })

    expect(track).toHaveBeenCalledWith('settings_changed', { key: 'showRpe' })
    const persisted = await metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
    expect(persisted).toMatchObject({ units: 'lb', showRpe: true })
  })
})
