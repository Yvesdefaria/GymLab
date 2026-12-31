// @vitest-environment jsdom
// Propósito: F150 U7 T2 — el proveedor de React del vínculo: crea/lee el diario, expone la vista tipada (decisión pendiente, cuenta con datos, decisiones disponibles), mantiene busy y acciones, «Ahora no» cancela y cierra sesión, y sin conexión al decidir no empieza ni toca el diario.
// Cubre: F150 U7 (S1, S3, S4, S12, L2) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/legacyLinkProvider.test.tsx
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { AuthContextValue } from '@/hooks/authContext'
import type { LegacyLinkJournal } from '@/domain/legacyLink'

const hoisted = vi.hoisted(() => ({ db: null as unknown }))

vi.mock('@/data/sync/statusSource', () => ({
  activeSyncDb: () => hoisted.db,
  readSyncSnapshot: async () => ({ outbox: [] }),
}))

import { AuthContext } from '@/hooks/authContext'
import { LegacyLinkProvider } from '@/hooks/LegacyLinkProvider'
import { useLegacyLink } from '@/hooks/legacyLinkContext'
import { writeLegacyLinkJournal, readLegacyLinkJournal, deleteLegacyLinkJournalDatabase } from '@/data/legacyLink/journal'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'

const memoryStorage = () => {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
  }
}

const openTestDb = async () => {
  const db = createDb('LinkProviderTestDb')
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  return db
}

const USER = '11111111-1111-4111-8111-111111111111'
const NOW = '2026-12-31T10:00:00.000Z'

const session = {
  userId: USER,
  email: 'link@ejemplo.test',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
}

const journalBase = (): LegacyLinkJournal => ({
  accountId: USER,
  phase: 'probing',
  createdAt: NOW,
  updatedAt: NOW,
  probe: {
    status: 'ok',
    hasData: true,
    totalCount: 96,
    liveCount: 96,
    tableCounts: { workouts: 96 },
    probedAt: NOW,
  },
})

const Probe = () => {
  const { view, busy, actions } = useLegacyLink()
  return (
    <div>
      <span data-testid="status">{view.status}</span>
      <span data-testid="busy">{String(busy)}</span>
      <span data-testid="decisions">{view.decisions.join(',')}</span>
      <span data-testid="server-workouts">{view.serverCounts?.workouts ?? 0}</span>
      <span data-testid="error">{view.error?.code ?? ''}</span>
      <button onClick={() => void actions.choose('accountOnly')}>choose-account-only</button>
      <button onClick={() => void actions.cancel()}>cancel</button>
      <button onClick={() => void actions.retry()}>retry</button>
    </div>
  )
}

const renderProvider = (signOut: () => Promise<void>, children: ReactNode = <Probe />) => {
  const auth = {
    session,
    booted: true,
    configured: true,
    linkError: false,
    sendMagicLink: async () => undefined,
    verifyEmailCode: async () => session,
    signInWithGoogle: () => undefined,
    signOut,
    revalidateSession: async () => ({ status: 'valid' as const }),
  } as unknown as AuthContextValue
  return render(
    <AuthContext.Provider value={auth}>
      <LegacyLinkProvider>{children}</LegacyLinkProvider>
    </AuthContext.Provider>,
  )
}

beforeAll(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  setAccountsUiEnabledForTests(true)
})
afterAll(() => {
  setAccountsUiEnabledForTests(false)
})
afterEach(async () => {
  cleanup()
  localStorage.clear()
  await deleteLegacyLinkJournalDatabase()
  vi.restoreAllMocks()
})

describe('F150 U7 · LegacyLinkProvider', () => {
  it('expone la decisión pendiente con datos en la cuenta y ofrece unir o usar solo la cuenta', async () => {
    hoisted.db = await openTestDb()
    await writeLegacyLinkJournal(journalBase())
    renderProvider(async () => undefined)
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('needs_decision'))
    expect(screen.getByTestId('decisions').textContent).toBe('merge,accountOnly')
    expect(screen.getByTestId('server-workouts').textContent).toBe('96')
    expect(screen.getByTestId('busy').textContent).toBe('false')
    expect(screen.getByTestId('error').textContent).toBe('')
  })

  it('«Ahora no» cancela el diario, cierra la sesión y deja busy en false', async () => {
    hoisted.db = await openTestDb()
    await writeLegacyLinkJournal(journalBase())
    const signOut = vi.fn(async () => undefined)
    renderProvider(signOut)
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('needs_decision'))
    fireEvent.click(screen.getByText('cancel'))
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
    const journal = await readLegacyLinkJournal(USER)
    expect(journal?.phase).toBe('cancelled')
    expect(screen.getByTestId('busy').textContent).toBe('false')
  })

  it('sin conexión al decidir no empieza: devuelve el error, no toca el diario y sigue esperando decisión', async () => {
    hoisted.db = await openTestDb()
    await writeLegacyLinkJournal(journalBase())
    const original = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine')
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    try {
      const signOut = vi.fn(async () => undefined)
      renderProvider(signOut)
      await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('needs_decision'))
      fireEvent.click(screen.getByText('choose-account-only'))
      await waitFor(() => expect(screen.getByTestId('busy').textContent).toBe('false'))
      const journal = await readLegacyLinkJournal(USER)
      expect(journal?.phase).toBe('probing')
      expect(journal?.decision).toBeUndefined()
      expect(signOut).not.toHaveBeenCalled()
      expect(localStorage.getItem('gymlab.activeAccountId')).toBeNull()
      expect(screen.getByTestId('status').textContent).toBe('needs_decision')
    } finally {
      if (original) Object.defineProperty(Navigator.prototype, 'onLine', original)
      else Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
    }
  })
})
