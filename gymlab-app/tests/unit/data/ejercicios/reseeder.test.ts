// Propósito: ensureSeeded conserva los ejercicios propios que ya no están en la semilla nueva.
// Cubre: preservar ejercicios ajenos al reseed v8
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, SEED_VERSION } from '@/data/repositories/dexie/db'
import { ensureSeeded } from '@/data/seed/reseeder'
import type { Exercise } from '@/domain/types'

const DB_NAME = 'GymLabDB'
const customExercise = {
  id: 999_999,
  slug: 'user-created-exercise',
  name: 'User-created exercise',
  muscleGroup: 'pierna' as const,
  equipment: ['otro'] as Exercise['equipment'],
  instructions: 'User-authored instructions',
  imageUrls: [],
  category: 'strength' as const,
}

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: false, status: 404 })
  )
})

afterEach(async () => {
  vi.unstubAllGlobals()
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
})

describe('ensureSeeded', () => {
  it('preserves user-created exercises absent from the new seed', async () => {
    await db.open()
    await db.exercises.add(customExercise)
    await db.meta.put({ key: 'seedVersion', value: '30' })

    await ensureSeeded()

    expect(await db.exercises.get(customExercise.id)).toEqual(customExercise)
    expect((await db.exercises.get(1302))?.muscles).toEqual({ 'hip-flexors': 1 })
    expect((await db.exercises.get(1147))?.equipment).toEqual(['fitball'])
    expect((await db.exercises.get(1002))?.equipment).toEqual(['otro'])
    expect(await db.meta.get('seedVersion')).toEqual({
      key: 'seedVersion',
      value: SEED_VERSION,
    })
  })
})
