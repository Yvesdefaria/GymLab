// Propósito: El arranque de cuenta no devuelve al storage global las claves movidas mientras el vínculo no terminó (reabrir a mitad de la primera subida), y sí las restaura cuando el vínculo está en `done`.
// Cubre: F150 U7 (S8, S9, L6) · Ejecutar: npx vitest run tests/unit/data/cuenta/legacyLinkAccountBoot.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { prepareAccountBoot } from '@/data/legacyLink/accountBoot'
import { deleteLegacyLinkJournalDatabase, writeLegacyLinkJournal } from '@/data/legacyLink/journal'
import { dbNameFor } from '@/domain/accountDb'

const USER = '77777777-7777-4777-8777-777777777777'
const NOW = '2026-12-31T10:00:00.000Z'

const storage = () => {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size
    },
  }
}

const accountDb = async (): Promise<Dexie> => {
  const db = new Dexie(dbNameFor(USER))
  db.version(1).stores({ syncState: 'key' })
  await db.open()
  await db.table('syncState').put({
    key: 'clientStorage:gymlab-goals',
    clientStorageValue: '{"goals":{"1":120}}',
  })
  return db
}

afterEach(async () => {
  await Dexie.delete(dbNameFor(USER))
  await deleteLegacyLinkJournalDatabase()
})

describe('F150 U7 · arranque de cuenta y claves archivadas', () => {
  it('reabrir en uploading no devuelve las claves al storage global', async () => {
    await writeLegacyLinkJournal({
      accountId: USER,
      phase: 'uploading',
      decision: 'save',
      attemptId: 'a1',
      createdAt: NOW,
      updatedAt: NOW,
      probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
    })
    const db = await accountDb()
    const store = storage()
    await prepareAccountBoot(db, store)
    expect(store.getItem('gymlab-goals')).toBeNull()
    db.close()
  })

  it('en done restaura las claves archivadas para la cuenta', async () => {
    await writeLegacyLinkJournal({
      accountId: USER,
      phase: 'done',
      decision: 'save',
      attemptId: 'a1',
      createdAt: NOW,
      updatedAt: NOW,
      probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
    })
    const db = await accountDb()
    const store = storage()
    await prepareAccountBoot(db, store)
    expect(store.getItem('gymlab-goals')).toBe('{"goals":{"1":120}}')
    db.close()
  })
})
