// Propósito: T3 (S2/S3) — el reset de fábrica sobre la base real borra las 30 tablas, la base GymLabBackup (copias previas y copia previa a restaurar) y las claves de storage prometidas, sin tocar las claves que sobreviven y sin dejar pasos a medias.
// Cubre: verificacion-cuentas-pre-merge T3 (S2, S3) · Ejecutar: npx vitest run tests/unit/data/copias/factoryResetReal.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ALL_TABLES, exportBackup } from '@/data/backup'
import {
  createFactoryResetDefaultDeps,
  performFactoryReset,
  RESET_LOCAL_STORAGE_KEYS,
  RESET_SESSION_STORAGE_KEYS,
} from '@/data/maintenance/reset'
import { saveRestoreCopy } from '@/data/migrationSnapshot'
import { db } from '@/data/repositories/dexie/db'
import { SYNC_STATE_TABLES } from '@/domain/sync'
import { dexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { populatedTables, seedTables } from '../../../helpers/copias/backupFixture'

const memoryStorage = () => {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
  }
}

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
  await Dexie.delete('GymLabBackup')
}

afterEach(async () => {
  vi.unstubAllGlobals()
  await reset()
})

describe('T3 · reset de fábrica real', () => {
  it('borra las 30 tablas, GymLabBackup y las claves prometidas; conserva las que sobreviven', async () => {
    const local = memoryStorage()
    const session = memoryStorage()
    const survivors = [
      'gymlab.debug',
      'gymlab.dev.accountsUi',
      'gymlab.sessionClockHighest',
      'otra-clave-ajena',
    ]
    for (const key of survivors) local.setItem(key, 'sobrevive')
    for (const key of RESET_LOCAL_STORAGE_KEYS) local.setItem(key, 'se-borra')
    // Claves dinámicas por cuenta (prefijos del registro) y sesión web de Supabase.
    local.setItem('gymlab.deviceMetaCarried.abc', 'se-borra')
    local.setItem('gymlab.sessionValidated.abc', 'se-borra')
    for (const key of RESET_SESSION_STORAGE_KEYS) session.setItem(key, 'se-borra')

    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', session)
    vi.stubGlobal('window', {
      localStorage: local,
      sessionStorage: session,
      location: { replace: vi.fn() },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })

    await db.open()
    await seedTables(db, populatedTables())
    await saveRestoreCopy(await exportBackup())
    expect(await Dexie.exists('GymLabBackup')).toBe(true)
    for (const table of ALL_TABLES) {
      expect(await db.table(table).count(), `semilla ${table}`).toBeGreaterThan(0)
    }

    const calls: string[] = []
    const base = createFactoryResetDefaultDeps(dexieMaintenance)
    await performFactoryReset({
      ...base,
      cancelNotifications: async (ids) => {
        calls.push(`notifications:${ids.join(',')}`)
      },
      resetStores: () => calls.push('stores'),
      clearStorage: () => {
        calls.push('storage')
        base.clearStorage()
      },
      reload: () => calls.push('reload'),
    })

    // 1) Las 30 tablas reales quedaron vacías.
    expect(db.tables.map((table) => table.name).sort()).toEqual(
      [...ALL_TABLES, ...SYNC_STATE_TABLES].sort(),
    )
    for (const table of ALL_TABLES) {
      expect(await db.table(table).count(), `quedó algo en ${table}`).toBe(0)
    }
    for (const table of SYNC_STATE_TABLES) {
      expect(await db.table(table).count(), `quedó algo en ${table}`).toBe(0)
    }
    // 2) La base de copias (snapshots + restoreCopies) se borró entera.
    expect(await Dexie.exists('GymLabBackup')).toBe(false)
    // 3) Storage: se fueron las claves prometidas y quedaron las que sobreviven.
    for (const key of RESET_LOCAL_STORAGE_KEYS) expect(local.getItem(key), key).toBeNull()
    for (const key of RESET_SESSION_STORAGE_KEYS) expect(session.getItem(key), key).toBeNull()
    expect(local.getItem('gymlab.deviceMetaCarried.abc')).toBeNull()
    expect(local.getItem('gymlab.sessionValidated.abc')).toBeNull()
    expect(local.getItem('gymlab.resetInProgress')).toBeNull()
    for (const key of survivors) expect(local.getItem(key), key).toBe('sobrevive')
    // 4) Orden y pasos finales completos.
    expect(calls).toEqual(['notifications:9601,9602,9603,9604', 'stores', 'storage', 'reload'])
  })
})
