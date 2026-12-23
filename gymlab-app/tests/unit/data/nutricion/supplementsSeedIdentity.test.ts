// Propósito: Dos instalaciones nuevas con los 8 suplementos sembrados comparten la misma identidad natural seed:<slug> pese a tener uid distintos.
// Cubre: F150 U2 (S4, decisión 8) · Ejecutar: npx vitest run tests/unit/data/nutricion/supplementsSeedIdentity.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { recordIdentity } from '@/domain/recordIdentity'
import { SUPPLEMENT_SEED } from '@/domain/supplements'
import type { Row } from '@/domain/identityMerge'

const opened: GymLabDB[] = []

const openFresh = async (name: string): Promise<GymLabDB> => {
  const d = createDb(name)
  applyMigrations(d)
  installSyncHooks(d)
  await d.open()
  opened.push(d)
  return d
}

const seedSupplements = async (d: GymLabDB): Promise<Row[]> => {
  for (const [index, seed] of SUPPLEMENT_SEED.entries()) {
    await d.table('supplements').add({
      ...seed,
      id: index + 1,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
  }
  return (await d.table('supplements').toArray()) as Row[]
}

afterEach(async () => {
  for (const d of opened.splice(0)) {
    d.close()
    await Dexie.delete(d.name)
  }
})

describe('identidad natural de suplementos sembrados', () => {
  it('dos bases nuevas comparten las 8 claves seed:<slug> aunque los uid sean distintos', async () => {
    const first = await seedSupplements(await openFresh('supp-seed-a'))
    const second = await seedSupplements(await openFresh('supp-seed-b'))

    const keysOf = (rows: Row[]) =>
      rows
        .map((row) => ({ name: row.name, key: recordIdentity('supplements', row) }))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    const firstKeys = keysOf(first)
    const secondKeys = keysOf(second)

    expect(firstKeys).toHaveLength(SUPPLEMENT_SEED.length)
    expect(secondKeys).toEqual(firstKeys)
    for (const entry of firstKeys) expect(entry.key, String(entry.name)).toMatch(/^seed:[a-z0-9-]{1,60}$/)
    expect(new Set(firstKeys.map((entry) => entry.key)).size).toBe(SUPPLEMENT_SEED.length)
    expect(new Set(first.map((row) => row.uid)).size).toBe(SUPPLEMENT_SEED.length)
    expect(first.map((row) => row.uid).sort()).not.toEqual(second.map((row) => row.uid).sort())

    // Un suplemento propio no se confunde con el seed al que se parece por nombre.
    const firstDb = opened[0]
    await firstDb.table('supplements').add({
      name: SUPPLEMENT_SEED[0].name,
      dose: '10g',
      frequency: SUPPLEMENT_SEED[0].frequency,
      active: true,
      id: 99,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    const custom = (await firstDb.table('supplements').get(99)) as Row
    expect(recordIdentity('supplements', custom)).toBe(custom.uid)
    expect(recordIdentity('supplements', custom)).not.toMatch(/^seed:/)
  })
})
