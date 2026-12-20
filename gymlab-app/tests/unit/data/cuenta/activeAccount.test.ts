// Propósito: La cuenta activa del dispositivo decide qué base se abre al arrancar.
// Cubre: F148.4
// F148.4: la cuenta activa del dispositivo decide qué base se abre al arrancar. Solo se
// guarda el id de usuario (nunca un token); cualquier valor raro vuelve a la anónima.
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ACTIVE_ACCOUNT_STORAGE_KEY, readActiveAccountId, writeActiveAccountId } from '@/data/activeAccount'

const ID = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const memoryStorage = () => {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('cuenta activa', () => {
  it('la clave del dispositivo es gymlab.activeAccountId', () => {
    expect(ACTIVE_ACCOUNT_STORAGE_KEY).toBe('gymlab.activeAccountId')
  })

  it('sin valor, sin storage o con storage que falla devuelve null', () => {
    expect(readActiveAccountId(memoryStorage())).toBeNull()
    expect(readActiveAccountId(undefined)).toBeNull()
    expect(
      readActiveAccountId({
        getItem: () => {
          throw new Error('denied')
        },
      }),
    ).toBeNull()
  })

  it('guarda y lee un id válido; un id inválido se ignora', () => {
    const s = memoryStorage()
    writeActiveAccountId(ID, s)
    expect(readActiveAccountId(s)).toBe(ID)
    s.setItem(ACTIVE_ACCOUNT_STORAGE_KEY, '../otra')
    expect(readActiveAccountId(s)).toBeNull()
    writeActiveAccountId(null, s)
    expect(s.getItem(ACTIVE_ACCOUNT_STORAGE_KEY)).toBeNull()
  })

  it('no permite guardar un id inválido', () => {
    const s = memoryStorage()
    expect(() => writeActiveAccountId('../otra', s)).toThrow()
    expect(s.getItem(ACTIVE_ACCOUNT_STORAGE_KEY)).toBeNull()
  })
})

describe('base que abre la app', () => {
  it('sin cuenta activa abre GymLabDB, como hoy', async () => {
    vi.resetModules()
    const { db } = await import('@/data/repositories/dexie/db')
    expect(db.name).toBe('GymLabDB')
  })

  it('con cuenta activa abre la base de esa cuenta', async () => {
    const s = memoryStorage()
    s.setItem('gymlab.activeAccountId', ID)
    vi.stubGlobal('localStorage', s)
    vi.resetModules()
    const { db } = await import('@/data/repositories/dexie/db')
    expect(db.name).toBe(`GymLabDB__${ID}`)
  })

  it('la copia previa usa la base y la copia de la cuenta activa', async () => {
    const s = memoryStorage()
    s.setItem('gymlab.activeAccountId', ID)
    vi.stubGlobal('localStorage', s)
    vi.resetModules()
    const snap = await import('@/data/migrationSnapshot')
    expect(snap.currentAppDbName()).toBe(`GymLabDB__${ID}`)
    expect(snap.currentBackupDbName()).toBe(`GymLabBackup__${ID}`)
  })
})
