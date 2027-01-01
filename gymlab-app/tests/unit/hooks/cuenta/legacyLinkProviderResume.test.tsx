// @vitest-environment jsdom
// Propósito: F150 U7 T2 (S10, S8) — con el diario en `uploading` antes de terminar el encolado, los cambios reactivos del progreso no lanzan varias ejecuciones concurrentes del motor: un solo encolado, que termina deja `upload.enqueuedAt` y la cola completa; al recargar a mitad del encolado se reanuda una sola vez y no se duplica.
// Cubre: F150 U7 (S10, S8) · Ejecutar: npx vitest run tests/unit/hooks/cuenta/legacyLinkProviderResume.test.tsx
import 'fake-indexeddb/auto'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AuthContextValue } from '@/hooks/authContext'

const hoisted = vi.hoisted(() => {
  const values = new Map<string, string>([['gymlab.activeAccountId', '22222222-2222-4222-8222-222222222222']])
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
  return { db: null as unknown, active: 0, maxActive: 0, calls: 0, rowCount: 4 }
})

vi.mock('@/data/sync/statusSource', () => ({
  activeSyncDb: () => hoisted.db,
  readSyncSnapshot: async () => ({ outbox: [] }),
}))

vi.mock('@/data/legacyLink/firstUpload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/data/legacyLink/firstUpload')>()
  return {
    ...actual,
    enqueueAllSyncableRows: async (
      db: Parameters<typeof actual.enqueueAllSyncableRows>[0],
      options: Parameters<typeof actual.enqueueAllSyncableRows>[1],
    ) => {
      hoisted.calls += 1
      hoisted.active += 1
      hoisted.maxActive = Math.max(hoisted.maxActive, hoisted.active)
      try {
        // Encolado lento con cesión al navegador: el progreso cambia mientras corre.
        const slowYield = () => new Promise<void>((resolve) => setTimeout(resolve, 15))
        return await actual.enqueueAllSyncableRows(db, {
          ...options,
          chunkSize: 1,
          yieldFn: slowYield,
        })
      } finally {
        hoisted.active -= 1
      }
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
import { META_KEYS } from '@/domain/metaKeys'

const USER = '22222222-2222-4222-8222-222222222222'
const NOW = '2026-12-31T10:00:00.000Z'

const openDb = async (): Promise<GymLabDB> => {
  const db = createDb(`GymLabDB__${USER}`)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  return db
}

const journalUploading = {
  accountId: USER,
  phase: 'uploading' as const,
  decision: 'save' as const,
  attemptId: 'a1',
  createdAt: NOW,
  updatedAt: NOW,
  probe: { status: 'ok' as const, hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
  safetyCopy: { verifiedAt: NOW, tables: {}, browserStorageKeys: [] as string[] },
  merge: { written: 4, deleted: 0, expectedCounts: {} },
  verify: { ok: true, checkedAt: NOW },
  linkedAt: NOW,
  emptiedAt: NOW,
}

const session = {
  userId: USER,
  email: 'resume@ejemplo.test',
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

describe('F150 U7 · reanudación de la primera subida sin ejecuciones concurrentes', () => {
  it('un solo encolado aunque el progreso cambie mientras sube; termina y persiste upload.enqueuedAt', async () => {
    hoisted.active = 0
    hoisted.maxActive = 0
    hoisted.calls = 0
    const db = await openDb()
    hoisted.db = db
    for (let i = 1; i <= 4; i += 1) {
      await db.table('workouts').put({
        id: i,
        uid: `0190a000-0000-7000-8000-00000000000${i}`,
        startedAt: '2026-12-01T08:00:00.000Z',
        finishedAt: '2026-12-01T08:00:00.000Z',
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-01',
        notes: '',
        updatedAt: '2026-12-01T08:00:00.000Z',
      })
    }
    await db.table('meta').put({ key: META_KEYS.seedVersion, value: SEED_VERSION })
    await writeLegacyLinkJournal(journalUploading)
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
    await waitFor(
      async () => {
        const journal = await readLegacyLinkJournal(USER)
        expect(journal?.phase).toBe('uploading')
        expect(journal?.upload?.enqueuedAt).toBeTruthy()
      },
      { timeout: 4000 },
    )
    const outbox = await db.table('syncOutbox').toArray()
    expect(outbox).toHaveLength(4)
    expect(outbox.every((row) => (row as { bootstrap?: boolean }).bootstrap === true)).toBe(true)
    // Un solo encolado: los cambios de progreso (liveQuery) no relanzan el paso mientras corre.
    expect(hoisted.calls).toBe(1)
    expect(hoisted.maxActive).toBe(1)
    db.close()
  }, 15_000)
})
