// Propósito: Una base por cuenta — regresión propuesta por el verificador independiente, más la garantía de que la copia previa usa la MISMA base que abrió db.ts (resuelta una sola vez por arranque).
// Cubre: F148.4 (C1)
// F148.4 (C1): una base por cuenta — regresión propuesta por el verificador independiente,
// más la garantía de que la copia previa usa la MISMA base que abrió db.ts (resuelta una
// sola vez por arranque).
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'

const KEY = 'gymlab.activeAccountId'
const ID = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const ACC = 'GymLabDB__' + ID
const ACCB = 'GymLabBackup__' + ID
const memory = (v?: string) => {
  const m = new Map<string, string>(v ? [[KEY, v]] : [])
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, x: string) => void m.set(k, x),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  }
}
const loadDb = async (s: unknown) => {
  vi.stubGlobal('localStorage', s)
  vi.resetModules()
  return (await import('@/data/repositories/dexie/db')).db
}
const loadSnap = async (s: unknown) => {
  vi.stubGlobal('localStorage', s)
  vi.resetModules()
  return await import('@/data/migrationSnapshot')
}
const anon = ['GymLabDB', 'GymLabBackup']
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.resetModules()
  for (const n of [...anon, ACC, ACCB]) await Dexie.delete(n).catch(() => {})
})

describe('una base por cuenta (C1)', () => {
  it.each([[undefined], [{ getItem: () => { throw new Error('denied') } }], [memory()]])(
    'sin cuenta abre/usa GymLabDB (%s)',
    async (s) => {
      expect((await loadDb(s)).name).toBe('GymLabDB')
      const snap = await loadSnap(s)
      expect([snap.currentAppDbName(), snap.currentBackupDbName(), snap.APP_DB_NAME, snap.BACKUP_DB_NAME]).toEqual([
        ...anon,
        ...anon,
      ])
    },
  )

  it.each(['', ' ', 'abc', '../GymLabDB', ID + 'x', 'GymLabDB', 'GymLabDB__' + ID, ID.slice(0, -1) + 'g', ID + '\n', ' ' + ID, ID.replace(/-/g, '')])(
    'un id inválido nunca arma un nombre (%s)',
    async (bad) => {
      expect((await loadDb(memory(bad))).name).toBe('GymLabDB')
      const snap = await loadSnap(memory(bad))
      expect([snap.currentAppDbName(), snap.currentBackupDbName()]).toEqual(anon)
    },
  )

  it('UUID en mayúsculas se normaliza; dos cuentas no comparten nombres', async () => {
    expect((await loadDb(memory(ID.toUpperCase()))).name).toBe(ACC)
    const a = await loadSnap(memory(ID))
    const an = [a.currentAppDbName(), a.currentBackupDbName()]
    const b = await loadSnap(memory('11111111-2222-4333-8444-555555555555'))
    expect(an).toEqual([ACC, ACCB])
    expect([b.currentAppDbName(), b.currentBackupDbName()]).toEqual([
      'GymLabDB__11111111-2222-4333-8444-555555555555',
      'GymLabBackup__11111111-2222-4333-8444-555555555555',
    ])
  })

  it('writeActiveAccountId rechaza ids inválidos y conserva el valor previo', async () => {
    const { writeActiveAccountId } = await import('@/data/activeAccount')
    const s = memory()
    expect(() => writeActiveAccountId('../otra', s)).toThrow('Id de cuenta inválido')
    expect(s.raw.size).toBe(0)
    writeActiveAccountId(ID, s)
    expect(() => writeActiveAccountId('GymLabDB', s)).toThrow()
    expect(s.raw.get(KEY)).toBe(ID)
    writeActiveAccountId(ID.toUpperCase(), s)
    expect(s.raw.get(KEY)).toBe(ID)
    writeActiveAccountId(null, s)
    expect(s.raw.has(KEY)).toBe(false)
  })

  it('la copia previa copia la base de la cuenta, no la anónima', async () => {
    const seed = async (n: string, tag: string) => {
      const d = new Dexie(n)
      d.version(1).stores({ workouts: 'id' })
      await d.open()
      await d.table('workouts').add({ id: 1, tag })
      d.close()
    }
    await seed('GymLabDB', 'anon')
    await seed(ACC, 'account')
    const snap = await loadSnap(memory(ID))
    expect(await snap.ensurePreMigrationSnapshot(2)).toBe('created')
    expect(await Dexie.exists(ACCB)).toBe(true)
    expect(await Dexie.exists('GymLabBackup')).toBe(false)
    const last = await snap.latestSnapshot()
    expect((last?.tables.workouts?.[0] as { tag?: string }).tag).toBe('account')
  })

  it('dentro del mismo arranque, cambiar la clave no cambia la base de la copia (resuelta una vez)', async () => {
    const s = memory()
    vi.stubGlobal('localStorage', s)
    vi.resetModules()
    const { db } = await import('@/data/repositories/dexie/db')
    const snap = await import('@/data/migrationSnapshot')
    s.setItem(KEY, ID)
    expect(db.name).toBe('GymLabDB')
    expect(snap.currentAppDbName()).toBe('GymLabDB')
    expect(snap.currentBackupDbName()).toBe('GymLabBackup')
  })
})
