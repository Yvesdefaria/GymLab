// Propósito: El repo de claims de logros persiste, lee y deduplica por clave natural sin repetir.
// Cubre: persist achievement claims with idempotent repository
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { achievementClaimRepo } from '@/data/repositories/dexie/achievementClaimRepo'
import type { AchievementClaimCandidate } from '@/domain/achievementClaims'

const DB_NAME = 'GymLabDB'

const candidate = (
  achievementId = 'diez-mil-dia',
  cycleKey = 'day:2026-12-06',
): AchievementClaimCandidate => ({
  achievementId,
  claimKey: `${achievementId}:${cycleKey}`,
  cycleKey,
  earnedLocalDate: cycleKey.startsWith('day:') ? cycleKey.slice(4) : '2026-12-06',
  criteriaVersion: '1',
})

beforeEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
  await db.open()
})

afterEach(async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete(DB_NAME)
})

describe('achievementClaimRepo', () => {
  it('inserts new claims and reads them back with local identity', async () => {
    const result = await achievementClaimRepo.claimIfAbsent([
      candidate('diez-mil-dia', 'day:2026-12-06'),
      candidate('diez-mil-dia', 'day:2026-12-07'),
    ])

    expect(result.inserted).toHaveLength(2)
    expect(result.existing).toHaveLength(0)
    expect(result.inserted.map((row) => row.claimKey).sort()).toEqual([
      'diez-mil-dia:day:2026-12-06',
      'diez-mil-dia:day:2026-12-07',
    ])
    expect(result.inserted.every((row) => row.id > 0 && row.uid.length > 0)).toBe(true)
    expect(await achievementClaimRepo.getAll()).toHaveLength(2)
  })

  it('does not duplicate an existing natural key', async () => {
    const claim = candidate()
    await achievementClaimRepo.claimIfAbsent([claim])

    const second = await achievementClaimRepo.claimIfAbsent([claim])

    expect(second.inserted).toHaveLength(0)
    expect(second.existing).toHaveLength(1)
    expect(second.existing[0]?.claimKey).toBe(claim.claimKey)
    expect(await achievementClaimRepo.getAll()).toHaveLength(1)
  })

  it('dedupes duplicate keys inside one batch', async () => {
    const result = await achievementClaimRepo.claimIfAbsent([candidate(), candidate()])

    expect(result.inserted).toHaveLength(1)
    expect(result.existing).toHaveLength(0)
    expect(await achievementClaimRepo.getAll()).toHaveLength(1)
  })

  it('keeps different cycles of the same achievement', async () => {
    await achievementClaimRepo.claimIfAbsent([
      candidate('diez-mil-dia', 'day:2026-12-06'),
      candidate('diez-mil-dia', 'day:2026-12-07'),
    ])

    const rows = await achievementClaimRepo.getAll()
    expect(rows.map((row) => row.cycleKey).sort()).toEqual([
      'day:2026-12-06',
      'day:2026-12-07',
    ])
  })

  it('is idempotent under concurrent calls for the same key', async () => {
    const claim = candidate()

    const [first, second] = await Promise.all([
      achievementClaimRepo.claimIfAbsent([claim]),
      achievementClaimRepo.claimIfAbsent([claim]),
    ])

    expect(first.inserted.length + second.inserted.length).toBe(1)
    expect(first.existing.length + second.existing.length).toBe(1)
    expect(await achievementClaimRepo.getAll()).toHaveLength(1)
  })

  it('returns inserted and existing separately for a mixed batch', async () => {
    await achievementClaimRepo.claimIfAbsent([
      candidate('diez-mil-dia', 'day:2026-12-06'),
    ])

    const result = await achievementClaimRepo.claimIfAbsent([
      candidate('diez-mil-dia', 'day:2026-12-06'),
      candidate('diez-mil-dia', 'day:2026-12-07'),
    ])

    expect(result.inserted.map((row) => row.claimKey)).toEqual([
      'diez-mil-dia:day:2026-12-07',
    ])
    expect(result.existing.map((row) => row.claimKey)).toEqual([
      'diez-mil-dia:day:2026-12-06',
    ])
    expect(await achievementClaimRepo.getAll()).toHaveLength(2)
  })

  it('returns empty arrays for an empty candidate list', async () => {
    const result = await achievementClaimRepo.claimIfAbsent([])

    expect(result).toEqual({ inserted: [], existing: [] })
    expect(await achievementClaimRepo.getAll()).toHaveLength(0)
  })

  it('clears all claims', async () => {
    await achievementClaimRepo.claimIfAbsent([candidate()])

    await achievementClaimRepo.clear()

    expect(await achievementClaimRepo.getAll()).toHaveLength(0)
  })
})
