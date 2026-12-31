// @vitest-environment jsdom
// Propósito: Línea de estado de sincronización en «Más» (S2, S5–S7): todos los estados del boceto 01 con su copy exacto es/en, singular y plural, primera vez sin afirmar sincronizado, sin «0 cambios», cuota llena como error sin promesa de arreglo solo, oculta durante entreno y sesión caducada, aviso de manual diferido, acciones (Sincronizar ahora, Reintentar, Exportar mis datos) y anuncio accesible que no se repite al cambiar el minuto.
// Cubre: F150 U6 (S2, S5–S7, diseño §4.7) · Ejecutar: npx vitest run tests/unit/pantallas/cuenta/syncStatusLine.test.tsx
import 'fake-indexeddb/auto'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { i18n } from '@/i18n'
import { en } from '@/i18n/locales/en'
import type { SyncOutboxRow, SyncStateRow } from '@/domain/sync'
import type { SyncStatusSnapshot } from '@/domain/syncStatus'
import { setSyncController, updateSyncController } from '@/data/sync/statusBus'
import { SessionValidityContext } from '@/hooks/sessionValidityContext'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { SyncStatusLine } from '@/components/account/SyncStatusLine'

const hoisted = vi.hoisted(() => ({
  snapshot: null as SyncStatusSnapshot | null,
  exportMyData: vi.fn(),
}))

vi.mock('@/data/sync/statusSource', () => ({
  readSyncSnapshot: async () => hoisted.snapshot,
  activeSyncDb: () => ({}),
}))

vi.mock('@/hooks/useExportMyData', () => ({
  useExportMyData: () => ({ exportMyData: hoisted.exportMyData }),
}))

const NOW = Date.now()
const MIN = 60_000

const outboxRow = (over: Partial<SyncOutboxRow> = {}): SyncOutboxRow => ({
  tableName: 'workouts',
  recordKey: 'k',
  op: 'upsert',
  clientUpdatedAt: new Date(NOW).toISOString(),
  status: 'pending',
  attempts: 0,
  createdAt: new Date(NOW).toISOString(),
  ...over,
})

const snapshotOf = (
  state: Partial<SyncStateRow> | undefined,
  outbox: SyncOutboxRow[],
): SyncStatusSnapshot => ({
  ...(state ? { state: { key: 'state', ...state } } : {}),
  outbox,
})

const controller = {
  running: false,
  manualDeferred: false,
  syncNow: vi.fn(),
  retryFailed: vi.fn(),
}

const setOnline = (value: boolean): void => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
}

const renderLine = async (snapshot: SyncStatusSnapshot) => {
  hoisted.snapshot = snapshot
  render(<SyncStatusLine />)
  return screen.findByTestId('sync-status-line')
}

const lineText = (line: HTMLElement): string => (line.textContent ?? '').replace(/\s+/g, ' ').trim()

const switchToEnglish = async (): Promise<void> => {
  i18n.addResourceBundle('en', 'translation', en, true, true)
  await act(async () => {
    await i18n.changeLanguage('en')
  })
}

const todayAt = (hours: number, minutes: number): string => {
  const date = new Date()
  date.setHours(hours, minutes, 0, 0)
  return date.toISOString()
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
  setOnline(true)
  hoisted.exportMyData.mockReset()
  hoisted.snapshot = null
  controller.running = false
  controller.manualDeferred = false
  controller.syncNow = vi.fn()
  controller.retryFailed = vi.fn()
  setSyncController(controller)
  useActiveWorkoutStore.getState().reset()
})

afterEach(async () => {
  cleanup()
  setSyncController(null)
  setAccountsUiEnabledForTests(false)
  useActiveWorkoutStore.getState().reset()
  setOnline(true)
  vi.useRealTimers()
  await act(async () => {
    await i18n.changeLanguage('es')
  })
})

describe('S5 · todo subido', () => {
  it('muestra «Sincronizado hace 4 min» y «Sincronizar ahora», y el anuncio accesible no incluye el minuto', async () => {
    const line = await renderLine(
      snapshotOf({ status: 'idle', lastSyncAt: new Date(NOW - 4 * MIN - 10_000).toISOString() }, []),
    )
    expect(lineText(line)).toContain('Sincronizado hace 4 min')
    const status = within(line).getByRole('status')
    expect(status.textContent).toBe('Sincronizado')
    // El espacio entre «Sincronizado» y «hace» se pierde si son hijos directos del flex.
    expect(status.parentElement?.className).not.toContain('flex')
    const syncNow = within(line).getByRole('button', { name: 'Sincronizar ahora' })
    expect(syncNow.className).toContain('min-h-[44px]')
    fireEvent.click(syncNow)
    expect(controller.syncNow).toHaveBeenCalledTimes(1)
  })

  it('actualiza «hace N min» al refrescar la hora sin cambiar la región viva (no se re-anuncia)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const lastSyncAt = new Date(Date.now() - 4 * MIN - 10_000).toISOString()
    const line = await renderLine(snapshotOf({ status: 'idle', lastSyncAt }, []))
    expect(lineText(line)).toContain('Sincronizado hace 4 min')
    expect(within(line).getByRole('status').textContent).toBe('Sincronizado')
    act(() => {
      vi.setSystemTime(Date.now() + MIN)
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(lineText(line)).toContain('Sincronizado hace 5 min')
    // La región viva conserva exactamente el titular: el minuto no se anuncia.
    expect(within(line).getByRole('status').textContent).toBe('Sincronizado')
    vi.useRealTimers()
  })

  it('en inglés: «Synced 4 min ago» y «Sync now» (con días singulares y plurales)', async () => {
    await switchToEnglish()
    const line = await renderLine(
      snapshotOf({ status: 'idle', lastSyncAt: new Date(NOW - 4 * MIN - 10_000).toISOString() }, []),
    )
    expect(lineText(line)).toContain('Synced 4 min ago')
    expect(within(line).getByRole('button', { name: 'Sync now' })).toBeTruthy()
    cleanup()
    const dayLine = await renderLine(
      snapshotOf({ status: 'idle', lastSyncAt: new Date(NOW - 25 * 60 * MIN).toISOString() }, []),
    )
    expect(lineText(dayLine)).toContain('Synced 1 day ago')
    cleanup()
    const daysLine = await renderLine(
      snapshotOf({ status: 'idle', lastSyncAt: new Date(NOW - 50 * 60 * MIN).toISOString() }, []),
    )
    expect(lineText(daysLine)).toContain('Synced 2 days ago')
  })
})

describe('S5 · en curso, sin conexión, error y fallidos', () => {
  it('en curso muestra «Sincronizando…» con barra de progreso', async () => {
    act(() => updateSyncController({ running: true }))
    const line = await renderLine(snapshotOf({ status: 'idle' }, []))
    expect(lineText(line)).toContain('Sincronizando…')
    expect(within(line).getByRole('progressbar', { name: 'Sincronizando…' })).toBeTruthy()
    expect(within(line).queryByRole('button')).toBeNull()
  })

  it('sin conexión: singular y plural en español, y sin cambios no dice «0 cambios»', async () => {
    setOnline(false)
    const one = await renderLine(snapshotOf(undefined, [outboxRow()]))
    expect(lineText(one)).toContain('Sin conexión')
    expect(lineText(one)).toContain(
      '1 cambio guardado en este teléfono. Se subirá cuando vuelva la conexión.',
    )
    cleanup()
    const three = await renderLine(
      snapshotOf(undefined, [outboxRow({ recordKey: 'a' }), outboxRow({ recordKey: 'b' }), outboxRow({ recordKey: 'c' })]),
    )
    expect(lineText(three)).toContain(
      '3 cambios guardados en este teléfono. Se subirán cuando vuelva la conexión.',
    )
    cleanup()
    const none = await renderLine(snapshotOf(undefined, []))
    expect(lineText(none)).toBe('Sin conexión')
    expect(lineText(none)).not.toContain('cambios')
  })

  it('sin conexión en inglés: singular y plural', async () => {
    await switchToEnglish()
    setOnline(false)
    const one = await renderLine(snapshotOf(undefined, [outboxRow()]))
    expect(lineText(one)).toContain('Offline')
    expect(lineText(one)).toContain(
      '1 change saved on this phone. It will be uploaded when you’re back online.',
    )
    cleanup()
    const two = await renderLine(
      snapshotOf(undefined, [outboxRow({ recordKey: 'a' }), outboxRow({ recordKey: 'b' })]),
    )
    expect(lineText(two)).toContain(
      '2 changes saved on this phone. They will be uploaded when you’re back online.',
    )
  })

  it('error: «No se pudo sincronizar», «Reintentar» y los cambios con la última vez', async () => {
    const line = await renderLine(
      snapshotOf(
        { status: 'retry', lastError: 'http_503', lastSyncAt: todayAt(9, 12) },
        [outboxRow({ recordKey: 'a' }), outboxRow({ recordKey: 'b' }), outboxRow({ recordKey: 'c' })],
      ),
    )
    expect(lineText(line)).toContain('No se pudo sincronizar')
    expect(lineText(line)).toContain(
      '3 cambios guardados en este teléfono. Última vez: hoy, 09:12.',
    )
    const retry = within(line).getByRole('button', { name: 'Reintentar' })
    expect(retry.className).toContain('min-h-[44px]')
    fireEvent.click(retry)
    expect(controller.retryFailed).toHaveBeenCalledTimes(1)
  })

  it('error sin cambios pendientes no dice «0 cambios»', async () => {
    const line = await renderLine(
      snapshotOf({ status: 'retry', lastError: 'http_503', lastSyncAt: todayAt(9, 12) }, []),
    )
    expect(lineText(line)).toContain('No se pudo sincronizar')
    expect(lineText(line)).toContain('Última vez: hoy, 09:12.')
    expect(lineText(line)).not.toContain('0 cambios')
  })

  it('error en inglés con última vez de ayer', async () => {
    await switchToEnglish()
    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    yesterday.setHours(21, 5, 0, 0)
    const line = await renderLine(
      snapshotOf({ status: 'retry', lastError: 'network', lastSyncAt: yesterday.toISOString() }, [outboxRow()]),
    )
    expect(lineText(line)).toContain('Couldn’t sync')
    expect(lineText(line)).toContain(
      '1 change saved on this phone. Last sync: yesterday, 21:05.',
    )
    expect(within(line).getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('filas failed: headline singular/plural, cuerpo, «Exportar mis datos» y «Reintentar»', async () => {
    const failed = [
      outboxRow({ recordKey: 'a', status: 'failed', lastError: 'invalid_data' }),
      outboxRow({ recordKey: 'b', status: 'failed', lastError: 'parent_failed' }),
    ]
    const line = await renderLine(snapshotOf({ status: 'idle' }, failed))
    expect(lineText(line)).toContain('2 cambios no se pudieron subir')
    expect(lineText(line)).toContain(
      'Siguen en este teléfono. Vuelve a intentarlo o guarda una copia.',
    )
    const exportButton = within(line).getByRole('button', { name: 'Exportar mis datos' })
    const retryButton = within(line).getByRole('button', { name: 'Reintentar' })
    expect(exportButton.className).toContain('min-h-[44px]')
    expect(retryButton.className).toContain('min-h-[44px]')
    fireEvent.click(exportButton)
    expect(hoisted.exportMyData).toHaveBeenCalledTimes(1)
    fireEvent.click(retryButton)
    expect(controller.retryFailed).toHaveBeenCalledTimes(1)
    cleanup()

    const single = await renderLine(
      snapshotOf({ status: 'idle' }, [outboxRow({ status: 'failed', lastError: 'invalid_data' })]),
    )
    expect(lineText(single)).toContain('1 cambio no se pudo subir')
    expect(lineText(single)).toContain('Sigue en este teléfono.')
  })

  it('filas failed en inglés', async () => {
    await switchToEnglish()
    const line = await renderLine(
      snapshotOf({ status: 'idle' }, [
        outboxRow({ recordKey: 'a', status: 'failed' }),
        outboxRow({ recordKey: 'b', status: 'failed' }),
      ]),
    )
    expect(lineText(line)).toContain('2 changes couldn’t be uploaded')
    expect(lineText(line)).toContain(
      'They’re still on this phone. Try again or save a copy.',
    )
    expect(within(line).getByRole('button', { name: 'Export my data' })).toBeTruthy()
    expect(within(line).getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})

describe('S5/S7 · primera vez y cuota llena', () => {
  it('primera vez: estado propio sin afirmar que está sincronizado, con «Sincronizar ahora»', async () => {
    const line = await renderLine(snapshotOf(undefined, []))
    expect(lineText(line)).toContain('Aún sin sincronizar')
    expect(lineText(line)).not.toContain('Sincronizado')
    fireEvent.click(within(line).getByRole('button', { name: 'Sincronizar ahora' }))
    expect(controller.syncNow).toHaveBeenCalledTimes(1)
    cleanup()
    await switchToEnglish()
    const enLine = await renderLine(snapshotOf(undefined, []))
    expect(lineText(enLine)).toContain('Not synced yet')
    expect(lineText(enLine)).not.toContain('Synced')
  })

  it('cuota llena se muestra como error con los cambios guardados y sin prometer que se arreglará solo', async () => {
    const line = await renderLine(
      snapshotOf({ status: 'retry', lastError: 'quota_exceeded' }, [
        outboxRow({ recordKey: 'a' }),
        outboxRow({ recordKey: 'b' }),
        outboxRow({ recordKey: 'c' }),
      ]),
    )
    const text = lineText(line)
    expect(text).toContain('No se pudo sincronizar')
    expect(text).toContain('3 cambios guardados en este teléfono.')
    expect(text).toContain('límite de almacenamiento')
    expect(text).toContain('no se subirán solos')
    expect(text).not.toMatch(/se reintentará solo|automáticamente/i)
    expect(within(line).getByRole('button', { name: 'Exportar mis datos' })).toBeTruthy()
    expect(within(line).getByRole('button', { name: 'Reintentar' })).toBeTruthy()
    cleanup()

    await switchToEnglish()
    const enLine = await renderLine(
      snapshotOf({ status: 'retry', lastError: 'quota_exceeded' }, [outboxRow()]),
    )
    const enText = lineText(enLine)
    expect(enText).toContain('Couldn’t sync')
    expect(enText).toContain('1 change saved on this phone.')
    expect(enText).toContain('won’t upload by itself')
    expect(within(enLine).getByRole('button', { name: 'Export my data' })).toBeTruthy()
  })
})

describe('S2/S6 · oculto y diferido', () => {
  it('durante un entreno activo el estado nunca aparece', async () => {
    useActiveWorkoutStore.setState({ startedAt: new Date().toISOString() })
    hoisted.snapshot = snapshotOf({ status: 'idle', lastSyncAt: new Date(NOW).toISOString() }, [])
    const { container } = render(<SyncStatusLine />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(container.querySelector('[data-testid="sync-status-line"]')).toBeNull()
    expect(screen.queryByText('Sincronizado')).toBeNull()
  })

  it('manual durante un entreno muestra solo «Se sincronizará al terminar tu entreno»', async () => {
    useActiveWorkoutStore.setState({ startedAt: new Date().toISOString() })
    hoisted.snapshot = snapshotOf({ status: 'idle', lastSyncAt: new Date(NOW).toISOString() }, [])
    render(<SyncStatusLine />)
    await act(async () => {
      updateSyncController({ manualDeferred: true })
    })
    const line = await screen.findByTestId('sync-status-line')
    expect(lineText(line)).toBe('Se sincronizará al terminar tu entreno')
    expect(lineText(line)).not.toContain('Sincronizado')
    cleanup()
    await switchToEnglish()
    render(<SyncStatusLine />)
    expect(lineText(await screen.findByTestId('sync-status-line'))).toBe(
      'It will sync when your workout ends',
    )
  })

  it('con sesión caducada no hay línea propia (manda el aviso de Reconectar)', async () => {
    hoisted.snapshot = snapshotOf({ status: 'idle', lastSyncAt: new Date(NOW).toISOString() }, [])
    const value = {
      state: 'expired' as const,
      daysLeft: 0,
      expiresAt: null,
      revalidating: false,
      revalidate: async () => 'validated' as const,
    }
    const { container } = render(
      <SessionValidityContext.Provider value={value}>
        <SyncStatusLine />
      </SessionValidityContext.Provider>,
    )
    await act(async () => {
      await Promise.resolve()
    })
    expect(container.querySelector('[data-testid="sync-status-line"]')).toBeNull()
  })
})
