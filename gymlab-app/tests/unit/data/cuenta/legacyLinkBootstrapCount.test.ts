// Propósito: F150 U7 (S10, S8) — el total de la primera subida cuenta solo las filas que de verdad entran a la cola como bootstrap: una fila ya enviada por un ciclo normal (sin flag bootstrap) no infla el total, y repetir el encolado tras cortarse no re-cuenta lo ya encolado (el total efectivo sale de las entradas bootstrap reales).
// Cubre: F150 U7 (S10, S8) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkBootstrapCount.test.ts
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import Dexie from 'dexie'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks, markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { dbNameFor } from '@/domain/accountDb'
import type { SyncOutboxRow } from '@/domain/sync'
import { countBootstrapOutbox, enqueueAllSyncableRows } from '@/data/legacyLink/firstUpload'

const opened: GymLabDB[] = []
const uid = (i: number): string => `0190a000-0000-7000-8000-00000000000${i}`

const openAccount = async (): Promise<{ db: GymLabDB; name: string }> => {
  const name = dbNameFor(randomUUID())
  const db = createDb(name)
  applyMigrations(db)
  installSyncHooks(db)
  await db.open()
  opened.push(db)
  return { db, name }
}

beforeAll(() => {
  setAccountsUiEnabledForTests(true)
})
afterAll(() => {
  setAccountsUiEnabledForTests(false)
})
afterEach(async () => {
  for (const db of opened.splice(0)) {
    if (db.isOpen()) db.close()
    await Dexie.delete(db.name)
  }
})

describe('F150 U7 · total de la primera subida', () => {
  it('no cuenta filas ya enviadas ni re-cuenta lo ya encolado; el total efectivo es el de entradas bootstrap reales', async () => {
    const { db } = await openAccount()
    for (let i = 1; i <= 3; i += 1) {
      await db.table('workouts').put({
        id: i,
        uid: uid(i),
        startedAt: '2026-12-01T08:00:00.000Z',
        finishedAt: '2026-12-01T08:00:00.000Z',
        routineId: null,
        routineDayId: null,
        localDate: '2026-12-01',
        notes: '',
        updatedAt: '2026-12-01T08:00:00.000Z',
      })
    }
    // Los hooks encolaron al sembrar: se limpia la cola y se deja solo la fila 1 ya
    // enviada por un ciclo normal (sent, sin bootstrap), como tras un ciclo previo.
    const outbox = db.table('syncOutbox')
    await outbox.clear()
    await outbox.put({
      tableName: 'workouts',
      recordKey: uid(1),
      uid: uid(1),
      op: 'upsert',
      status: 'sent',
      clientUpdatedAt: '2026-12-01T08:00:00.000Z',
      attempts: 0,
      createdAt: '2026-12-01T08:00:00.000Z',
      lastAckedAt: '2026-12-01T08:00:05.000Z',
    } as SyncOutboxRow)

    const first = await enqueueAllSyncableRows(db, { nowIso: '2026-12-01T09:00:00.000Z' })
    expect(first.total).toBe(2)
    const counts = await countBootstrapOutbox(db)
    expect(counts.totalBootstrap).toBe(2)
    const sentRow = (await outbox.toArray() as SyncOutboxRow[]).find((row) => row.recordKey === uid(1))
    expect(sentRow?.status).toBe('sent')
    expect(sentRow?.bootstrap).toBeUndefined()

    // Corte y reintento del encolado: no vuelve a contar lo ya encolado.
    const second = await enqueueAllSyncableRows(db, { nowIso: '2026-12-01T09:01:00.000Z' })
    expect(second.total).toBe(0)
    expect((await countBootstrapOutbox(db)).totalBootstrap).toBe(2)
    const effective = Math.max(second.total, (await countBootstrapOutbox(db)).totalBootstrap)
    expect(effective).toBe(2)
  })

  it('conserva la hora original de la fila aunque la captura previa ya tuviera una entrada pendiente más nueva', async () => {
    const { db } = await openAccount()
    const OLD = '2026-12-01T08:00:00.000Z'
    const NEW = '2026-12-01T08:05:00.000Z'
    await db.transaction('rw', ['profile'], async (tx) => {
      markRestoreTransaction(tx)
      await db.table('profile').put({
        id: 1,
        uid: '0190a000-0000-7000-8000-000000000010',
        displayName: 'Yves',
        weeklyGoal: 5,
        createdAt: OLD,
        userId: '0190a000-0000-7000-8000-000000000011',
        updatedAt: OLD,
      })
    })
    const outbox = db.table('syncOutbox')
    await outbox.clear()
    await outbox.put({
      tableName: 'profile',
      recordKey: '1',
      op: 'upsert',
      status: 'pending',
      clientUpdatedAt: NEW,
      attempts: 0,
      createdAt: NEW,
    } as SyncOutboxRow)
    const result = await enqueueAllSyncableRows(db, { nowIso: NEW })
    expect(result.total).toBe(1)
    const rows = (await outbox.toArray()) as SyncOutboxRow[]
    const profileRow = rows.find((row) => row.tableName === 'profile' && row.recordKey === '1')
    expect(profileRow?.clientUpdatedAt).toBe(OLD)
    expect(profileRow?.bootstrap).toBe(true)
    expect(rows).toHaveLength(1)
  })
})
