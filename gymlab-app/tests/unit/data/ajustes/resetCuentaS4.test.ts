// Propósito: S4 — datos sin subir de otra cuenta: detectar outbox, tombstones pendientes o syncState sin confirmación (y lo ilegible como sin subir), no migrar bases ajenas al leerlas, y pedir una segunda confirmación antes de borrar.
// Cubre: F148.8 T1 (S4, lectura solo lectura y segunda confirmación) · Ejecutar: npx vitest run tests/unit/data/ajustes/resetCuentaS4.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const memory = new Map<string, string>()
const fullStorage = () => ({
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => void memory.set(key, value),
  removeItem: (key: string) => void memory.delete(key),
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size
  },
})

vi.stubGlobal('localStorage', fullStorage())

vi.mock('@/data/liveStepsBridge', () => ({
  clearLiveStepsData: vi.fn(async () => ({
    available: false,
    enabled: false,
    permission: false,
    sensor: false,
    running: false,
    error: null,
  })),
}))
vi.mock('@/data/liveHeartRateBridge', () => ({
  clearLiveHeartRatePairing: vi.fn(async () => undefined),
}))
vi.mock('@/data/localNotificationsBackend', () => ({
  getLocalNotificationsBackend: vi.fn(async () => ({ cancel: vi.fn(async () => undefined) })),
}))

const { runFactoryReset } = await import('@/data/maintenance/reset')
const {
  inspectAccountDbPending,
  hasOtherAccountUnsyncedData,
  listGymLabDatabaseNames,
} = await import('@/data/accountDbInspection')
const { dbNameFor, backupDbNameFor } = await import('@/domain/accountDb')
const { wipeGymLabDatabases } = await import('@/data/maintenance/wipeDatabases')

const ID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ID_B = '11111111-2222-4333-8444-555555555555'
const DB_A = dbNameFor(ID_A)
const DB_B = dbNameFor(ID_B)

const createDb = async (name: string, version: number, stores: Record<string, string>) => {
  const database = new Dexie(name)
  database.version(version).stores(stores)
  await database.open()
  return database
}

beforeEach(async () => {
  memory.clear()
  await Dexie.delete(DB_A)
  await Dexie.delete(DB_B)
  await Dexie.delete(dbNameFor(null))
  await Dexie.delete(backupDbNameFor(ID_A))
  await Dexie.delete(backupDbNameFor(ID_B))
  await Dexie.delete('GymLabBackup')
})

afterEach(async () => {
  vi.restoreAllMocks()
  await Dexie.delete(DB_A)
  await Dexie.delete(DB_B)
  await Dexie.delete(dbNameFor(null))
  await Dexie.delete(backupDbNameFor(ID_A))
  await Dexie.delete(backupDbNameFor(ID_B))
  await Dexie.delete('GymLabBackup')
})

describe('S4 · detección de datos sin subir de otra cuenta', () => {
  it('cuenta como sin subir una entrada en syncOutbox', async () => {
    const db = await createDb(DB_A, 1, { syncOutbox: '++seq, status', syncTombstones: '[tableName+recordKey]', syncState: 'key' })
    await db.table('syncOutbox').add({ status: 'pending' })
    db.close()
    expect(await inspectAccountDbPending(DB_A)).toBe(true)
  })

  it('cuenta como sin subir un tombstone sin pushedAt y no uno ya empujado con syncState confirmado', async () => {
    const db = await createDb(DB_A, 1, { syncOutbox: '++seq, status', syncTombstones: '[tableName+recordKey]', syncState: 'key' })
    await db.table('syncTombstones').add({ tableName: 'workouts', recordKey: 'w1', deletedAt: '2026-12-01T00:00:00.000Z' })
    await db.table('syncState').put({ key: 'state', lastSyncAt: '2026-12-01T00:00:00.000Z' })
    db.close()
    expect(await inspectAccountDbPending(DB_A)).toBe(true)

    const db2 = new Dexie(DB_A)
    db2.version(1).stores({
      syncOutbox: '++seq, status',
      syncTombstones: '[tableName+recordKey]',
      syncState: 'key',
    })
    await db2.open()
    await db2.table('syncTombstones').put({
      tableName: 'workouts',
      recordKey: 'w1',
      deletedAt: '2026-12-01T00:00:00.000Z',
      pushedAt: '2026-12-01T00:05:00.000Z',
    })
    db2.close()
    expect(await inspectAccountDbPending(DB_A)).toBe(false)
  })

  it('cuenta como sin subir una cuenta que nunca se sincronizó (syncState sin confirmación)', async () => {
    const db = await createDb(DB_A, 1, {
      syncOutbox: '++seq, status',
      syncTombstones: '[tableName+recordKey]',
      syncState: 'key',
    })
    await db.table('syncState').put({ key: 'state', deviceId: 'd1' })
    db.close()
    expect(await inspectAccountDbPending(DB_A)).toBe(true)

    const dbEmpty = await createDb(DB_B, 1, {
      syncOutbox: '++seq, status',
      syncTombstones: '[tableName+recordKey]',
      syncState: 'key',
    })
    dbEmpty.close()
    expect(await inspectAccountDbPending(DB_B)).toBe(true)
  })

  it('lee una base vieja sin migrarla y la trata como sin subir', async () => {
    const old = await createDb(DB_A, 1, { meta: 'key' })
    await old.table('meta').put({ key: 'nota', value: 'vieja' })
    old.close()

    expect(await inspectAccountDbPending(DB_A)).toBe(true)

    const reopened = new Dexie(DB_A)
    await reopened.open()
    expect(reopened.verno).toBe(1)
    expect([...reopened.tables.map((t) => t.name)]).toEqual(['meta'])
    reopened.close()
  })

  it('una base existente ilegible cuenta como sin subir; una inexistente no', async () => {
    const open = vi.spyOn(indexedDB, 'open').mockImplementationOnce(() => {
      throw new Error('bloqueada')
    })
    expect(await inspectAccountDbPending(DB_A)).toBe(true)
    open.mockRestore()
    expect(await inspectAccountDbPending(DB_A)).toBe(false)
  })

  it('ignora la base anónima y la cuenta activa, pero avisa de otra cuenta sin subir', async () => {
    const anon = await createDb('GymLabDB', 1, {
      syncOutbox: '++seq, status',
      syncTombstones: '[tableName+recordKey]',
      syncState: 'key',
    })
    await anon.table('syncOutbox').add({ status: 'pending' })
    anon.close()

    const active = await createDb(DB_A, 1, {
      syncOutbox: '++seq, status',
      syncTombstones: '[tableName+recordKey]',
      syncState: 'key',
    })
    await active.table('syncOutbox').add({ status: 'pending' })
    active.close()

    expect(await hasOtherAccountUnsyncedData(ID_A)).toBe(false)

    const other = await createDb(DB_B, 1, {
      syncOutbox: '++seq, status',
      syncTombstones: '[tableName+recordKey]',
      syncState: 'key',
    })
    await other.table('syncOutbox').add({ status: 'pending' })
    other.close()

    expect(await hasOtherAccountUnsyncedData(ID_A)).toBe(true)
    expect(await hasOtherAccountUnsyncedData(null)).toBe(true)
  })

  it('si no hay enumeración usa las cuentas conocidas y borra sus bases y copias', async () => {
    const db = await createDb(DB_A, 1, { meta: 'key' })
    await db.table('meta').put({ key: 'k', value: 'v' })
    db.close()
    const backup = await createDb(backupDbNameFor(ID_A), 1, { snapshots: '++id' })
    backup.close()
    memory.set(`gymlab.sessionValidated.${ID_A}`, '2026-12-27T10:00:00.000Z')
    const spy = vi.spyOn(indexedDB, 'databases').mockRejectedValue(new Error('sin enumeración'))
    try {
      const listed = await listGymLabDatabaseNames()
      expect(listed.enumerated).toBe(false)
      expect(listed.names).toContain(DB_A)
      expect(listed.names).toContain(backupDbNameFor(ID_A))
      await wipeGymLabDatabases({ activeDbName: 'GymLabDB', includeActive: false })
      expect(await Dexie.exists(DB_A)).toBe(false)
      expect(await Dexie.exists(backupDbNameFor(ID_A))).toBe(false)
    } finally {
      spy.mockRestore()
    }
  })

  it('enumerar bases filtra solo nombres GymLab propios y copias', async () => {
    const foreign = await createDb('OtraAppDB', 1, { meta: 'key' })
    foreign.close()
    const backupA = await createDb(backupDbNameFor(ID_A), 1, { snapshots: '++id' })
    backupA.close()
    const result = await listGymLabDatabaseNames()
    expect(result.names).toContain(backupDbNameFor(ID_A))
    expect(result.names).not.toContain('OtraAppDB')
    await Dexie.delete('OtraAppDB')
  })
})

describe('S4 · segunda confirmación antes de borrar otra cuenta con datos sin subir', () => {
  const makeDeps = () => {
    const events: string[] = []
    return {
      events,
      deps: {
        readSession: async () => ({ sessionActive: false, activeAccountId: null }),
        ensureUploaded: async () => 'confirmed' as const,
        hasOtherUnsyncedData: async () => {
          events.push('check-other')
          return true
        },
        beginWipe: () => events.push('begin-wipe'),
        signOutSession: async () => { events.push('sign-out') },
        cancelNotifications: async () => { events.push('notifications') },
        transaction: async (scope: () => Promise<void>) => {
          events.push('transaction')
          await scope()
        },
        getTables: () => [],
        deleteBackups: async () => { events.push('delete-backups') },
        wipeDatabases: async () => { events.push('wipe-databases') },
        resetStores: () => events.push('stores'),
        clearStorage: () => events.push('storage'),
        endWipe: () => events.push('end-wipe'),
        reload: () => events.push('reload'),
      },
    }
  }

  it('sin confirmación devuelve needs-confirmation y no borra nada', async () => {
    const { deps, events } = makeDeps()
    const result = await runFactoryReset(deps)
    expect(result).toEqual({
      status: 'needs-confirmation',
      reason: 'other-accounts-unsynced',
    })
    expect(events).toEqual(['check-other'])
  })

  it('con confirmación explícita continúa y borra', async () => {
    const { deps, events } = makeDeps()
    const result = await runFactoryReset(deps, { confirmOtherAccounts: true })
    expect(result).toEqual({ status: 'done' })
    expect(events).toEqual([
      'check-other',
      'begin-wipe',
      'notifications',
      'transaction',
      'delete-backups',
      'wipe-databases',
      'stores',
      'storage',
      'end-wipe',
      'reload',
    ])
  })
})
