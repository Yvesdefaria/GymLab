// @vitest-environment jsdom
// Propósito: F150 U7 L6 — el proveedor cubre la app (coversApp) en una base de cuenta con el vínculo entre la decisión y `linked`, y la deja visible cuando el diario ya está en `linked`/`done` o antes de decidir.
// Cubre: F150 U7 (S1, S6, S8, L11/L6) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/legacyLinkProviderCover.test.tsx
import 'fake-indexeddb/auto'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { AuthContextValue } from '@/hooks/authContext'

const hoisted = vi.hoisted(() => {
  const values = new Map<string, string>([['gymlab.activeAccountId', '55555555-5555-4555-8555-555555555555']])
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
      clear: () => values.clear(),
      key: (index: number) => [...values.keys()][index] ?? null,
      get length() {
        return values.size
      },
    },
    configurable: true,
    writable: true,
  })
  return { db: null as unknown }
})

vi.mock('@/data/sync/statusSource', () => ({
  activeSyncDb: () => hoisted.db,
  readSyncSnapshot: async () => ({ outbox: [] }),
}))

vi.mock('@/data/legacyLink/engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/data/legacyLink/engine')>()
  return {
    ...actual,
    runLegacyLinkStep: async () => null,
    runLegacyLinkUntilSettled: async () => null,
  }
})

import { AuthContext } from '@/hooks/authContext'
import { LegacyLinkProvider } from '@/hooks/LegacyLinkProvider'
import { useLegacyLink } from '@/hooks/legacyLinkContext'
import { deleteLegacyLinkJournalDatabase, writeLegacyLinkJournal } from '@/data/legacyLink/journal'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { SEED_VERSION } from '@/data/schemaInfo'

const USER = '55555555-5555-4555-8555-555555555555'
const NOW = '2026-12-31T10:00:00.000Z'
const session = { userId: USER, email: 'cover@ejemplo.test', expiresAt: '2099-01-01T00:00:00.000Z', method: 'email' as const }

const openDb = async (): Promise<GymLabDB> => {
  const db = createDb(`GymLabDB__${USER}`)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  await db.table('meta').put({ key: 'seedVersion', value: SEED_VERSION })
  return db
}

const Probe = () => {
  const { coversApp, hydrated } = useLegacyLink()
  return (
    <div>
      <span data-testid="covers">{String(coversApp)}</span>
      <span data-testid="hydrated">{String(hydrated)}</span>
    </div>
  )
}

const Wrapper = ({ children }: { children: ReactNode }) => {
  const auth = {
    session,
    booted: true,
    configured: true,
    linkError: false,
    sendMagicLink: async () => undefined,
    verifyEmailCode: async () => session,
    signInWithGoogle: () => undefined,
    signOut: async () => undefined,
    revalidateSession: async () => ({ status: 'valid' as const }),
  } as unknown as AuthContextValue
  return (
    <AuthContext.Provider value={auth}>
      <LegacyLinkProvider>{children}</LegacyLinkProvider>
    </AuthContext.Provider>
  )
}

beforeAll(() => {
  setAccountsUiEnabledForTests(true)
})
afterAll(() => {
  setAccountsUiEnabledForTests(false)
})
afterEach(async () => {
  cleanup()
  await deleteLegacyLinkJournalDatabase()
  vi.restoreAllMocks()
})

describe('F150 U7 L6 · cobertura del proveedor', () => {
  it('cubre la app en downloading con decisión y la muestra al llegar a linked', async () => {
    const db = await openDb()
    hoisted.db = db
    await writeLegacyLinkJournal({
      accountId: USER,
      phase: 'downloading',
      decision: 'merge',
      createdAt: NOW,
      updatedAt: NOW,
      probe: { status: 'ok', hasData: true, totalCount: 4, liveCount: 4, tableCounts: { workouts: 4 }, probedAt: NOW },
    })
    render(<Wrapper><Probe /></Wrapper>)
    await waitFor(() => expect(screen.getByTestId('hydrated').textContent).toBe('true'))
    expect(screen.getByTestId('covers').textContent).toBe('true')
    cleanup()
    await writeLegacyLinkJournal({
      accountId: USER,
      phase: 'linked',
      decision: 'merge',
      createdAt: NOW,
      updatedAt: NOW,
      probe: { status: 'ok', hasData: true, totalCount: 4, liveCount: 4, tableCounts: { workouts: 4 }, probedAt: NOW },
      linkedAt: NOW,
    })
    render(<Wrapper><Probe /></Wrapper>)
    await waitFor(() => expect(screen.getByTestId('hydrated').textContent).toBe('true'))
    expect(screen.getByTestId('covers').textContent).toBe('false')
    db.close()
  }, 15_000)

  it('no cubre antes de decidir (la app sigue en la anónima)', async () => {
    const db = await openDb()
    hoisted.db = db
    await writeLegacyLinkJournal({
      accountId: USER,
      phase: 'probing',
      createdAt: NOW,
      updatedAt: NOW,
      probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
    })
    render(<Wrapper><Probe /></Wrapper>)
    await waitFor(() => expect(screen.getByTestId('hydrated').textContent).toBe('true'))
    expect(screen.getByTestId('covers').textContent).toBe('false')
    db.close()
  }, 15_000)
})
