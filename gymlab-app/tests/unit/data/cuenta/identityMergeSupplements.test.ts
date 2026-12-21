// Propósito: «Añadir» una copia con los suplementos seed sobre una base que ya los sembró no duplica los 8: el merge los empareja por identidad seed y conserva los suplementos propios por uid.
// Cubre: Fase 160 T2 (S5)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks, markRestoreTransaction } from '@/data/repositories/dexie/syncHooks'
import { applyIdentityMerge } from '@/data/identityMergeApply'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import type { Row } from '@/domain/identityMerge'
import { SUPPLEMENT_SEED } from '@/domain/supplements'
import type { SupplementEntry } from '@/domain/types'

const OLD = '2026-01-01T00:00:00.000Z'
const NEW = '2026-06-01T00:00:00.000Z'
const opened: GymLabDB[] = []

const openDb = async (name: string): Promise<GymLabDB> => {
  const d = createDb(name)
  applyMigrations(d)
  installSyncHooks(d)
  await d.open()
  opened.push(d)
  return d
}

afterEach(async () => {
  for (const d of opened.splice(0)) {
    d.close()
    await Dexie.delete(d.name)
  }
})

const seeded = (prefix: string, updatedAt = OLD): SupplementEntry[] =>
  SUPPLEMENT_SEED.map((s, i) => ({
    ...s,
    id: i + 1,
    uid: `${prefix}-sup-${i + 1}`,
    createdAt: OLD,
    updatedAt,
  }))

const asRows = (rows: SupplementEntry[]): Row[] => rows.map((row) => ({ ...row }) as Row)

const seedTarget = async (d: GymLabDB, rows: SupplementEntry[]) => {
  await d.transaction('rw', ['supplements'], async (tx) => {
    markRestoreTransaction(tx)
    await d.table('supplements').bulkAdd(rows)
  })
}

describe('aplicar «Añadir» con suplementos seed', () => {
  it('dos instalaciones con los 8 suplementos seed no los duplican al fusionar', async () => {
    const target = await openDb('merge-target')
    await seedTarget(target, seeded('dst'))
    const custom: SupplementEntry = {
      id: 9,
      uid: 'src-custom',
      name: 'Mioplex propio',
      dose: '1 scoop',
      frequency: 'post_entreno',
      active: true,
      createdAt: OLD,
      updatedAt: OLD,
    }

    const result = await applyIdentityMerge(createDexieMaintenance(target), {
      supplements: asRows([...seeded('src'), custom]),
    })

    expect(result).toMatchObject({ status: 'merged' })
    const rows = (await target.table('supplements').orderBy('id').toArray()) as SupplementEntry[]
    expect(rows).toHaveLength(SUPPLEMENT_SEED.length + 1)
    for (const seed of SUPPLEMENT_SEED) {
      expect(rows.filter((r) => r.name === seed.name)).toHaveLength(1)
    }
    // Los 8 seed conservan la identidad del destino; el suplemento propio se agrega.
    for (const row of rows.slice(0, SUPPLEMENT_SEED.length)) {
      expect(row.uid).toMatch(/^dst-sup-/)
    }
    expect(rows.find((r) => r.name === 'Mioplex propio')?.uid).toBe('src-custom')
    if (result.status === 'merged') {
      expect(result.counts.supplements).toEqual({ inserted: 1, replaced: 0, kept: 8 })
    }
  })

  it('un seed más reciente en la fuente actualiza la misma fila del destino sin duplicarla', async () => {
    const target = await openDb('merge-target')
    await seedTarget(target, seeded('dst'))
    const source = seeded('src', NEW)
    source[0] = { ...source[0], lastCheckedAt: NEW }

    const result = await applyIdentityMerge(createDexieMaintenance(target), { supplements: asRows([source[0]]) })

    expect(result).toMatchObject({ status: 'merged' })
    const rows = (await target.table('supplements').orderBy('id').toArray()) as SupplementEntry[]
    expect(rows).toHaveLength(SUPPLEMENT_SEED.length)
    expect(rows[0]).toMatchObject({
      id: 1,
      uid: 'dst-sup-1',
      name: SUPPLEMENT_SEED[0].name,
      lastCheckedAt: NEW,
      updatedAt: NEW,
    })
    if (result.status === 'merged') {
      expect(result.counts.supplements).toEqual({ inserted: 0, replaced: 1, kept: 0 })
    }
  })
})
