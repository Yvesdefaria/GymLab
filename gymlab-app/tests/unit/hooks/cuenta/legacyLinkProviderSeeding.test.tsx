// @vitest-environment jsdom
// Propósito: F150 U7 T2 (S6, S8) — en la base de la cuenta el motor del vínculo no corre mientras el seed de la cuenta sigue en curso: el seed escribe filas de catálogo/por defecto y la verificación de recuentos de la unión fallaría por una carrera; al quedar listo, el motor arranca una vez.
// Cubre: F150 U7 (S6, S8) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/legacyLinkProviderSeeding.test.tsx
import 'fake-indexeddb/auto'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { AuthContextValue } from '@/hooks/authContext'

const hoisted = vi.hoisted(() => {
  const values = new Map<string, string>([['gymlab.activeAccountId', '44444444-4444-4444-8444-444444444444']])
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
  return { db: null as unknown, status: 'seeding' as 'seeding' | 'ready', engineCalls: 0 }
})

vi.mock('@/data/sync/statusSource', () => ({
  activeSyncDb: () => hoisted.db,
  readSyncSnapshot: async () => ({ outbox: [] }),
}))

vi.mock('@/data/legacyLink/engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/data/legacyLink/engine')>()
  return {
    ...actual,
    runLegacyLinkUntilSettled: async (...args: Parameters<typeof actual.runLegacyLinkUntilSettled>) => {
      hoisted.engineCalls += 1
      return actual.runLegacyLinkUntilSettled(...args)
    },
  }
})

import { AuthContext } from '@/hooks/authContext'
import { LegacyLinkProvider } from '@/hooks/LegacyLinkProvider'
import { writeLegacyLinkJournal, readLegacyLinkJournal, deleteLegacyLinkJournalDatabase } from '@/data/legacyLink/journal'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { SEED_VERSION } from '@/data/schemaInfo'

const USER = '44444444-4444-4444-8444-444444444444'
const NOW = '2026-12-31T10:00:00.000Z'

const openDb = async (): Promise<GymLabDB> => {
  const db = createDb(`GymLabDB__${USER}`)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  return db
}

const session = { userId: USER, email: 'seed@ejemplo.test', expiresAt: '2099-01-01T00:00:00.000Z', method: 'email' as const }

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

describe('F150 U7 · el motor espera al seed de la cuenta', () => {
  it('no ejecuta pasos mientras el seed está en curso y arranca al quedar listo', async () => {
    hoisted.engineCalls = 0
    hoisted.status = 'seeding'
    const db = await openDb()
    hoisted.db = db
    await writeLegacyLinkJournal({
      accountId: USER,
      phase: 'copying',
      decision: 'save',
      createdAt: NOW,
      updatedAt: NOW,
      probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
    })
    render(<Wrapper><div /></Wrapper>)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(hoisted.engineCalls).toBe(0)
    expect((await readLegacyLinkJournal(USER))?.phase).toBe('copying')
    // El seed termina: escribe seedVersion en meta (observado por la liveQuery).
    await db.table('meta').put({ key: 'seedVersion', value: SEED_VERSION })
    await waitFor(() => expect(hoisted.engineCalls).toBeGreaterThanOrEqual(1), { timeout: 3000 })
    db.close()
  }, 15_000)
})
