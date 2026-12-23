// Propósito: Una base v22 con fotos Blob y achievementClaims sube a v25 conservando blobs y claims idénticos.
// Cubre: F148.5 (T2, S2-S3) · F150 U2
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { storesForVersion } from '../../../helpers/migraciones/historicalSchemas'
import {
  fixtureRowsForVersion,
  type Row,
} from '../../../helpers/migraciones/historicalFixtures'
import {
  canonicalRows,
  normalizeRow,
} from '../../../helpers/migraciones/migrationCompare'

const DB_NAME = 'GymLabDB'
const BACKUP_NAME = 'GymLabBackup'

const reset = async (): Promise<void> => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await Dexie.delete(BACKUP_NAME)
}

const seedV22 = async (): Promise<Record<string, Row[]>> => {
  const legacy = new Dexie(DB_NAME)
  legacy.version(22).stores(storesForVersion(22))
  await legacy.open()
  const fixture = fixtureRowsForVersion(22)
  for (const [table, rows] of Object.entries(fixture)) {
    await legacy.table(table).bulkAdd(rows)
  }
  legacy.close()
  return fixture
}

beforeEach(reset)
afterEach(reset)

it('v22 → v25 conserva fotos Blob y achievementClaims exactos', async () => {
  const fixture = await seedV22()
  const originalPhotos = fixture.progressPhotos
  const originalClaims = fixture.achievementClaims

  await db.open()
  expect(db.verno).toBe(25)

  const photos = (await db.table('progressPhotos').toArray()) as Row[]
  const claims = (await db.table('achievementClaims').toArray()) as Row[]

  expect(await canonicalRows('progressPhotos', photos)).toEqual(
    await canonicalRows('progressPhotos', originalPhotos),
  )
  expect(await canonicalRows('achievementClaims', claims)).toEqual(
    await canonicalRows('achievementClaims', originalClaims),
  )

  for (const original of originalPhotos) {
    const finalRow = photos.find((row) => row.id === original.id)!
    expect(finalRow).toBeDefined()
    expect(finalRow).not.toHaveProperty('uid')
    expect(finalRow).not.toHaveProperty('updatedAt')
    const originalBlob = original.imageBlob as Blob
    const finalBlob = finalRow.imageBlob as Blob
    expect(finalBlob).toBeInstanceOf(Blob)
    expect(finalBlob.type).toBe(originalBlob.type)
    expect(finalBlob.size).toBe(originalBlob.size)
    expect(new Uint8Array(await finalBlob.arrayBuffer())).toEqual(
      new Uint8Array(await originalBlob.arrayBuffer()),
    )
    expect(finalRow.dataUrl).toBe(original.dataUrl)
  }

  for (const claim of originalClaims) {
    const finalRow = claims.find((row) => row.id === claim.id)!
    expect(await normalizeRow(finalRow)).toEqual(await normalizeRow(claim))
    expect(Object.keys(finalRow).sort()).toEqual(Object.keys(claim).sort())
  }

  // Segunda apertura: los blobs y claims siguen idénticos.
  db.close()
  await db.open()
  expect(await canonicalRows('progressPhotos', (await db.table('progressPhotos').toArray()) as Row[])).toEqual(
    await canonicalRows('progressPhotos', originalPhotos),
  )
  expect(await canonicalRows('achievementClaims', (await db.table('achievementClaims').toArray()) as Row[])).toEqual(
    await canonicalRows('achievementClaims', originalClaims),
  )
})
