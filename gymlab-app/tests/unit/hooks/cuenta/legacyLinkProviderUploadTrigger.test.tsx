// @vitest-environment jsdom
// Propósito: F150 U7 T2 (S10, S12) — con la primera subida ya encolada (`upload.enqueuedAt`), los cambios reactivos de progreso/outbox no piden un ciclo manual en cada cambio (eso saltaba el backoff y agotaba los 8 intentos durante un 503): el pedido de reanudación se hace una sola vez por encolado y el programador maneja reintentos y conexión.
// Cubre: F150 U7 (S10, S12, S8) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/legacyLinkProviderUploadTrigger.test.tsx
import 'fake-indexeddb/auto'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AuthContextValue } from '@/hooks/authContext'

const hoisted = vi.hoisted(() => {
  const values = new Map<string, string>([['gymlab.activeAccountId', '33333333-3333-4333-8333-333333333333']])
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
  return { db: null as unknown, triggerCalls: 0 }
})

vi.mock('@/data/sync/statusSource', () => ({
  activeSyncDb: () => hoisted.db,
  readSyncSnapshot: async () => ({ outbox: [] }),
}))

vi.mock('@/data/sync/statusBus', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/data/sync/statusBus')>()
  return {
    ...actual,
    requestSyncNow: () => {
      hoisted.triggerCalls += 1
    },
  }
})

import { AuthContext } from '@/hooks/authContext'
import { LegacyLinkProvider } from '@/hooks/LegacyLinkProvider'
import { writeLegacyLinkJournal, deleteLegacyLinkJournalDatabase } from '@/data/legacyLink/journal'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { SEED_VERSION } from '@/data/schemaInfo'
import { META_KEYS } from '@/domain/metaKeys'

const USER = '33333333-3333-4333-8333-333333333333'
const NOW = '2026-12-31T10:00:00.000Z'

const openDb = async (): Promise<GymLabDB> => {
  const db = createDb(`GymLabDB__${USER}`)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  return db
}

const session = {
  userId: USER,
  email: 'upload@ejemplo.test',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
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

describe('F150 U7 · pedido de subida una sola vez tras encolar', () => {
  it('los cambios de progreso y de la cola no repiten el pedido manual', async () => {
    hoisted.triggerCalls = 0
    const db = await openDb()
    hoisted.db = db
    await db.table('meta').put({ key: META_KEYS.seedVersion, value: SEED_VERSION })
    await db.table('syncState').put({
      key: 'bootstrapProgress',
      bootstrapProgress: { total: 4, uploaded: 0, enqueuedAt: NOW, source: 'save' },
    })
    await writeLegacyLinkJournal({
      accountId: USER,
      phase: 'uploading',
      decision: 'save',
      attemptId: 'a1',
      createdAt: NOW,
      updatedAt: NOW,
      probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
      safetyCopy: { verifiedAt: NOW, tables: {}, browserStorageKeys: [] },
      merge: { written: 4, deleted: 0, expectedCounts: {} },
      verify: { ok: true, checkedAt: NOW },
      linkedAt: NOW,
      emptiedAt: NOW,
      upload: { total: 4, uploaded: 0, enqueuedAt: NOW },
    })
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
    render(
      <AuthContext.Provider value={auth}>
        <LegacyLinkProvider>
          <div />
        </LegacyLinkProvider>
      </AuthContext.Provider>,
    )
    await waitFor(() => expect(hoisted.triggerCalls).toBe(1), { timeout: 3000 })
    // Cambios reactivos: avance del contador, cola con reintentos y fallo parcial.
    for (let uploaded = 1; uploaded <= 3; uploaded += 1) {
      await db.table('syncState').put({
        key: 'bootstrapProgress',
        bootstrapProgress: { total: 4, uploaded, enqueuedAt: NOW, source: 'save' },
      })
      await db.table('syncOutbox').put({
        tableName: 'workouts',
        recordKey: `k-${uploaded}`,
        uid: `0190a000-0000-7000-8000-00000000000${uploaded}`,
        op: 'upsert',
        status: uploaded === 3 ? 'failed' : 'pending',
        attempts: uploaded,
        nextAttemptAt: '2026-12-31T10:00:30.000Z',
        clientUpdatedAt: NOW,
        createdAt: NOW,
        bootstrap: true,
      })
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(hoisted.triggerCalls).toBe(1)
    db.close()
  }, 15_000)
})
