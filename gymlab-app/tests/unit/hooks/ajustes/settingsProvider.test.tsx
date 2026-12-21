// @vitest-environment jsdom
// Propósito: SettingsProvider comparte una sola live query de meta.settings entre N consumidores, serializa escrituras concurrentes con merge sobre lo persistido y useSetting solo re-renderiza cuando cambia su campo.
// Cubre: Fase 160 T4 (S3, 07c H3)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

const track = vi.hoisted(() => vi.fn())
vi.mock('@/lib/telemetry', () => ({ track }))

import { db } from '@/data/repositories/dexie/db'
import { metaRepo } from '@/data/repositories/facades/meta'
import { SettingsProvider } from '@/hooks/SettingsProvider'
import { useSetting, useSettings, useUpdateSettings } from '@/hooks/useSettings'
import {
  DEFAULT_SETTINGS,
  SETTINGS_META_KEY,
  type AppSettings,
} from '@/domain/settings'

const wrapper = ({ children }: { children: ReactNode }) => (
  <SettingsProvider>{children}</SettingsProvider>
)

beforeEach(async () => {
  vi.clearAllMocks()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await db.open()
})

afterEach(async () => {
  cleanup()
  vi.restoreAllMocks()
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
})

describe('SettingsProvider — una sola live query y escrituras serializadas', () => {
  it('N consumidores de useSettings comparten una única lectura de meta.settings', async () => {
    await metaRepo.setJson(SETTINGS_META_KEY, { units: 'lb' })
    const getJsonSpy = vi.spyOn(metaRepo, 'getJson')

    const Consumer = ({ id }: { id: number }) => {
      const { settings, loaded } = useSettings()
      return <span data-testid={`consumer-${id}`}>{`${loaded ? 'loaded' : 'loading'}:${settings.units}`}</span>
    }

    render(
      <SettingsProvider>
        <Consumer id={1} />
        <Consumer id={2} />
        <Consumer id={3} />
        <Consumer id={4} />
        <Consumer id={5} />
      </SettingsProvider>,
    )

    await waitFor(() => {
      for (const id of [1, 2, 3, 4, 5]) {
        expect(screen.getByTestId(`consumer-${id}`).textContent).toBe('loaded:lb')
      }
    })

    const settingsReads = getJsonSpy.mock.calls.filter(([key]) => key === SETTINGS_META_KEY)
    expect(settingsReads).toHaveLength(1)
  })

  it('dos update concurrentes a través del provider conservan ambos campos', async () => {
    const { result } = renderHook(() => useSettings(), { wrapper })
    await waitFor(() => expect(result.current.loaded).toBe(true))

    await act(async () => {
      const first = result.current.update({ autoStartRest: false })
      const second = result.current.update({ restSound: false })
      await Promise.all([first, second])
    })

    const persisted = await metaRepo.getJson<Partial<AppSettings>>(SETTINGS_META_KEY, {})
    expect(persisted.autoStartRest).toBe(false)
    expect(persisted.restSound).toBe(false)
    expect(track).toHaveBeenCalledWith('settings_changed', { key: 'autoStartRest' })
    expect(track).toHaveBeenCalledWith('settings_changed', { key: 'restSound' })
  })

  it('sin settings guardados el primer render usa los defaults y luego marca loaded', async () => {
    const { result } = renderHook(() => useSettings(), { wrapper })
    expect(result.current.loaded).toBe(false)
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS)
    await waitFor(() => expect(result.current.loaded).toBe(true))
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS)
  })
})

describe('useSetting — selector por campo', () => {
  it('un cambio en otro campo no re-renderiza al consumidor de useSetting', async () => {
    await metaRepo.setJson(SETTINGS_META_KEY, { units: 'lb', restSound: true })
    const renders = { units: 0, restSound: 0 }

    const UnitsConsumer = () => {
      renders.units += 1
      const units = useSetting('units')
      return <span data-testid="units">{units}</span>
    }
    const SoundConsumer = () => {
      renders.restSound += 1
      const restSound = useSetting('restSound')
      return <span data-testid="restSound">{String(restSound)}</span>
    }
    const Writer = () => {
      const update = useUpdateSettings()
      return (
        <>
          <button type="button" onClick={() => void update({ restSound: false })}>
            sound
          </button>
          <button type="button" onClick={() => void update({ units: 'kg' })}>
            units
          </button>
        </>
      )
    }

    render(
      <SettingsProvider>
        <UnitsConsumer />
        <SoundConsumer />
        <Writer />
      </SettingsProvider>,
    )

    await waitFor(() => expect(screen.getByTestId('units').textContent).toBe('lb'))
    const unitsBefore = renders.units
    const soundBefore = renders.restSound

    fireEvent.click(screen.getByRole('button', { name: 'sound' }))
    await waitFor(() => expect(screen.getByTestId('restSound').textContent).toBe('false'))
    expect(renders.restSound).toBeGreaterThan(soundBefore)
    expect(renders.units).toBe(unitsBefore)

    fireEvent.click(screen.getByRole('button', { name: 'units' }))
    await waitFor(() => expect(screen.getByTestId('units').textContent).toBe('kg'))
    expect(renders.units).toBeGreaterThan(unitsBefore)
  })
})
