// Propósito: Backup de claims de logros (F158/T4): el archivo nuevo restaura sus claims, el viejo (sin tabla) rearma los legacy desde su meta, y merge une por clave natural sin pisar identidad local ni chocar con los índices únicos.
// Cubre: F158/T4
// Backup de claims de logros (F158/T4): el archivo nuevo restaura sus claims,
// el viejo (sin tabla) rearma los legacy desde su meta, y merge une por clave
// natural sin pisar identidad local ni chocar con los índices únicos.
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { exportBackup, importBackup, type BackupFile } from '@/data/backup'
import { toLocalDateStr } from '@/domain/dates'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_COUNTS_KEY,
  UNLOCKED_ACHIEVEMENTS_KEY,
} from '@/domain/achievementKeys'

const DB_NAME = 'GymLabDB'
const TODAY = toLocalDateStr()

const backupWith = (tables: Record<string, unknown[]>): BackupFile => ({
  app: 'GymLab',
  version: 1,
  schemaVersion: db.verno,
  exportedAt: '2026-12-06T10:00:00.000Z',
  tables,
})

const claimRow = (claimKey: string, id: number, extra: Record<string, unknown> = {}) => ({
  id,
  uid: `uid-${claimKey}`,
  achievementId: claimKey.split(':')[0],
  claimKey,
  cycleKey: 'legacy:1',
  earnedLocalDate: '2026-01-02',
  criteriaVersion: 'legacy',
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  ...extra,
})

const legacyMeta = (unlocked: string[], counts: Record<string, number>) => [
  { key: UNLOCKED_ACHIEVEMENTS_KEY, value: JSON.stringify(unlocked) },
  { key: ACHIEVEMENT_COUNTS_KEY, value: JSON.stringify(counts) },
]

const metaJson = async <T>(key: string): Promise<T | undefined> => {
  const row = await db.meta.get(key)
  return row ? (JSON.parse(row.value) as T) : undefined
}

const claimKeys = async (): Promise<string[]> =>
  (await db.achievementClaims.toArray()).map((row) => row.claimKey).sort()

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await db.open()
})

afterEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
})

describe('importBackup + claims (F158/T4)', () => {
  it('replace con backup nuevo restaura exactamente los claims del archivo', async () => {
    await db.achievementClaims.add(claimRow('volumen-semanal:legacy:1', 1))
    const backup = backupWith({
      achievementClaims: [claimRow('diez-mil-dia:day:2026-12-01', 3, { uid: 'remote-uid' })],
    })

    await importBackup(backup)

    expect(await claimKeys()).toEqual(['diez-mil-dia:day:2026-12-01'])
    expect((await db.achievementClaims.toArray())[0]?.uid).toBe('remote-uid')
  })

  it('replace con backup viejo no conserva claims viejos y rearma solo los legacy del meta importado', async () => {
    await db.achievementClaims.add(claimRow('diez-mil-dia:day:2026-12-05', 1))
    await db.meta.put({ key: ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, value: JSON.stringify('2026-01-01') })

    await importBackup(
      backupWith({
        // racha-8 sigue siendo de una sola vez (racha-4 pasó a repetible en T9c).
        meta: legacyMeta(['volumen-semanal', 'racha-8'], { 'volumen-semanal': 2, 'racha-8': 1 }),
      }),
    )

    expect(await claimKeys()).toEqual([
      'racha-8:once',
      'volumen-semanal:legacy:1',
      'volumen-semanal:legacy:2',
    ])
    // Frontera de activación nueva: los ciclos repetibles arrancan desde hoy.
    expect(await metaJson<string>(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)).toBe(TODAY)
    const rows = await db.achievementClaims.toArray()
    expect(rows.every((row) => row.earnedLocalDate === TODAY)).toBe(true)
  })

  it('replace con tabla de claims vacía limpia los locales', async () => {
    await db.achievementClaims.add(claimRow('volumen-semanal:legacy:1', 1))

    expect(await importBackup(backupWith({ achievementClaims: [] }))).toBe(0)
    expect(await claimKeys()).toEqual([])
  })

  it('replace con meta sin estado legacy limpia los claims locales', async () => {
    await db.achievementClaims.add(claimRow('volumen-semanal:legacy:1', 1))

    const imported = await importBackup(
      backupWith({ meta: [{ key: 'settings', value: JSON.stringify({ units: 'kg' }) }] }),
    )

    expect(imported).toBe(1)
    expect(await claimKeys()).toEqual([])
  })

  it('merge une los claims por clave natural sin pisar la identidad local ni chocar con los índices', async () => {
    await db.achievementClaims.add(claimRow('volumen-semanal:legacy:1', 1))
    const backup = backupWith({
      achievementClaims: [
        // Mismo claimKey con otro id/uid: es el mismo logro de otro dispositivo.
        claimRow('volumen-semanal:legacy:1', 7, { uid: 'remote-uid' }),
        claimRow('diez-mil-dia:day:2026-12-01', 8, { uid: 'remote-uid-2' }),
        // Fila sin clave natural (archivo manipulado): no es un claim.
        { id: 9, uid: 'sin-clave', achievementId: 'x', cycleKey: 'c' },
      ],
    })

    expect(await importBackup(backup, { mode: 'merge' })).toBe(1)

    const rows = await db.achievementClaims.toArray()
    expect(rows).toHaveLength(2)
    expect(rows.find((row) => row.claimKey === 'volumen-semanal:legacy:1')?.uid).toBe(
      'uid-volumen-semanal:legacy:1',
    )
    // El claim nuevo conserva su ciclo/fecha, pero toma identidad local: el uid
    // del otro dispositivo no se copia (chocaría con el índice único `&uid`).
    const merged = rows.find((row) => row.claimKey === 'diez-mil-dia:day:2026-12-01')
    expect(merged?.earnedLocalDate).toBe('2026-01-02')
    expect(merged?.uid).not.toBe('remote-uid-2')
    expect(merged?.uid.length).toBeGreaterThan(0)

    // Segundo merge idéntico: nada nuevo.
    expect(await importBackup(backup, { mode: 'merge' })).toBe(0)
    expect(await db.achievementClaims.count()).toBe(2)
  })

  it('merge con backup viejo rearma los legacy del backup y conserva la activación existente', async () => {
    await db.achievementClaims.add(claimRow('diez-mil-dia:day:2026-12-05', 1))
    await db.meta.put({ key: ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, value: JSON.stringify('2026-01-01') })

    await importBackup(
      backupWith({ meta: legacyMeta(['volumen-semanal'], { 'volumen-semanal': 2 }) }),
      { mode: 'merge' },
    )

    expect(await claimKeys()).toEqual([
      'diez-mil-dia:day:2026-12-05',
      'volumen-semanal:legacy:1',
      'volumen-semanal:legacy:2',
    ])
    expect(await metaJson<string>(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY)).toBe('2026-01-01')
    const legacy = await db.achievementClaims
      .where('claimKey')
      .startsWith('volumen-semanal:legacy:')
      .toArray()
    expect(legacy.every((row) => row.earnedLocalDate === '2026-01-01')).toBe(true)
  })

  it('un meta legacy corrupto no aborta el import ni inventa claims', async () => {
    await db.achievementClaims.add(claimRow('volumen-semanal:legacy:1', 1))

    const imported = await importBackup(
      backupWith({
        meta: [
          { key: UNLOCKED_ACHIEVEMENTS_KEY, value: JSON.stringify(5) },
          { key: ACHIEVEMENT_COUNTS_KEY, value: JSON.stringify(null) },
          { key: 'settings', value: JSON.stringify({ units: 'kg' }) },
        ],
        foods: [{ id: 7 }],
      }),
    )

    expect(imported).toBe(4)
    expect(await db.foods.count()).toBe(1)
    expect(await claimKeys()).toEqual([])
  })

  it('export → replace conserva claims y su uid (ida y vuelta)', async () => {
    await db.achievementClaims.add(claimRow('volumen-semanal:legacy:1', 1, { uid: 'keep-uid' }))
    const exported = await exportBackup()
    await db.achievementClaims.clear()

    await importBackup(exported)

    const rows = await db.achievementClaims.toArray()
    expect(rows.map((row) => row.claimKey)).toEqual(['volumen-semanal:legacy:1'])
    expect(rows[0]?.uid).toBe('keep-uid')
  })
})
