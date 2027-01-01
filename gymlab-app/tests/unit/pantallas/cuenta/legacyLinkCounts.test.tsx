// @vitest-environment jsdom
// Propósito: F150 U7 L6 — los recuentos de la hoja del vínculo agrupan los millares también con cuatro cifras en es («1.028 entrenos») y en («1,028 workouts»), tanto del teléfono como de la cuenta, y la subida «0 de 1.028» / «0 of 1,028».
// Cubre: F150 U7 (S2, S3, S10, L6) · Ejecutar: npx vitest run tests/unit/pantallas/cuenta/legacyLinkCounts.test.tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { i18n } from '@/i18n'
import { en } from '@/i18n/locales/en'
import { LegacyLinkSheet } from '@/components/account/LegacyLinkSheet'
import { LegacyLinkContext, type LegacyLinkContextValue } from '@/hooks/legacyLinkContext'
import { EMPTY_LEGACY_LINK_VIEW } from '@/data/legacyLink/view'
import { SyncStatusLine } from '@/components/account/SyncStatusLine'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { useActiveWorkoutStore } from '@/store/activeWorkoutStore'
import type { LegacyLinkView } from '@/data/legacyLink/view'

vi.mock('@/hooks/useExportMyData', () => ({
  useExportMyData: () => ({ exportMyData: vi.fn(async () => undefined) }),
}))

const hoisted = vi.hoisted(() => ({ snapshot: null as unknown }))

vi.mock('@/data/sync/statusSource', () => ({
  readSyncSnapshot: async () => hoisted.snapshot,
  activeSyncDb: () => ({}),
}))

vi.mock('@/hooks/useSyncStatus', () => ({
  useSyncStatus: () => ({ view: null, syncNow: vi.fn(), retryFailed: vi.fn() }),
}))

const NOW = '2026-12-31T10:00:00.000Z'

const viewWith = (over: Partial<LegacyLinkView>): LegacyLinkView => ({
  ...EMPTY_LEGACY_LINK_VIEW,
  status: 'needs_decision',
  phase: 'probing',
  accountId: '11111111-1111-4111-8111-111111111111',
  journal: {
    accountId: '11111111-1111-4111-8111-111111111111',
    phase: 'probing',
    createdAt: NOW,
    updatedAt: NOW,
    probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
  },
  ...over,
})

const valueWith = (view: LegacyLinkView): LegacyLinkContextValue => ({
  view,
  busy: false,
  coversApp: false,
  hydrated: true,
  actions: {
    refresh: async () => undefined,
    probeNow: async () => undefined,
    choose: async () => ({ ok: true }),
    cancel: async () => undefined,
    retry: async () => undefined,
  },
})

const renderSheet = (view: LegacyLinkView) =>
  render(
    <LegacyLinkContext.Provider value={valueWith(view)}>
      <LegacyLinkSheet />
    </LegacyLinkContext.Provider>,
  )

afterEach(async () => {
  cleanup()
  setAccountsUiEnabledForTests(false)
  useActiveWorkoutStore.getState().reset()
  await i18n.changeLanguage('es')
})

describe('F150 U7 L6 · recuentos con separador de millares', () => {
  it('hoja de cuenta vacía en es: cuatro cifras con punto', async () => {
    setAccountsUiEnabledForTests(true)
    renderSheet(
      viewWith({
        phone: {
          workouts: 1028,
          customRoutines: 0,
          bodyWeightDays: 0,
          mealEntries: 0,
          photos: 0,
          totalUserRows: 1028,
          hasData: true,
        },
      }),
    )
    expect((await screen.findByRole('dialog')).textContent).toContain('1.028 entrenos')
  })

  it('hoja de cuenta vacía en en: cuatro cifras con coma', async () => {
    setAccountsUiEnabledForTests(true)
    i18n.addResourceBundle('en', 'translation', en, true, true)
    await i18n.changeLanguage('en')
    renderSheet(
      viewWith({
        phone: {
          workouts: 1028,
          customRoutines: 0,
          bodyWeightDays: 0,
          mealEntries: 0,
          photos: 0,
          totalUserRows: 1028,
          hasData: true,
        },
      }),
    )
    expect((await screen.findByRole('dialog')).textContent).toContain('1,028 workouts')
  })

  it('hoja de cuenta con datos: agrupa los recuentos de la cuenta y del teléfono', async () => {
    setAccountsUiEnabledForTests(true)
    renderSheet(
      viewWith({
        status: 'needs_decision',
        server: {
          status: 'ok',
          hasData: true,
          totalCount: 1028,
          liveCount: 1028,
          tableCounts: { workouts: 1028 },
          probedAt: NOW,
        },
        serverCounts: { workouts: 1028, customRoutines: 0, bodyWeightDays: 0, mealEntries: 0, photos: 0 },
        phone: {
          workouts: 1028,
          customRoutines: 0,
          bodyWeightDays: 0,
          mealEntries: 0,
          photos: 0,
          totalUserRows: 1028,
          hasData: true,
        },
      }),
    )
    const text = screen.getByRole('dialog').textContent
    expect(text).toContain('1.028 entrenos en la cuenta, 1.028 en este teléfono.')
  })

  it('línea de subida: «0 de 1.028» en es y «0 of 1,028» en en', async () => {
    setAccountsUiEnabledForTests(true)
    hoisted.snapshot = { outbox: [] }
    const view = viewWith({
      status: 'uploading',
      phase: 'uploading',
      progress: { total: 1028, uploaded: 0, active: true, done: false, failed: 0 },
    })
    render(
      <LegacyLinkContext.Provider value={valueWith(view)}>
        <SyncStatusLine />
      </LegacyLinkContext.Provider>,
    )
    expect((await screen.findByTestId('link-upload-count')).textContent).toBe('0 de 1.028')
    cleanup()
    i18n.addResourceBundle('en', 'translation', en, true, true)
    await i18n.changeLanguage('en')
    render(
      <LegacyLinkContext.Provider value={valueWith(view)}>
        <SyncStatusLine />
      </LegacyLinkContext.Provider>,
    )
    expect((await screen.findByTestId('link-upload-count')).textContent).toBe('0 of 1,028')
  })
})
