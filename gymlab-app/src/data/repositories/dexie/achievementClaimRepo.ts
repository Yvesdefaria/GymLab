// Repositorio Dexie de claims de logros (F158): inserción idempotente por clave
// natural dentro de UNA transacción. La UI nunca importa `db`; el contrato vive
// en data/repositories/types para poder sustituirlo por un adapter de backend.
import { db } from './db'
import { newUid } from './uid'
import type { AchievementClaimCandidate } from '@/domain/achievementClaims'
import type { AchievementClaimRepository, ClaimInsertResult } from '../types'

const EMPTY_RESULT: ClaimInsertResult = { inserted: [], existing: [] }

export const achievementClaimRepo: AchievementClaimRepository = {
  getAll: () => db.achievementClaims.toArray(),

  async claimIfAbsent(candidates) {
    if (candidates.length === 0) return EMPTY_RESULT

    // Dedupe del lote: la primera aparición de una clave gana.
    const unique = new Map<string, AchievementClaimCandidate>()
    for (const candidate of candidates) {
      if (!unique.has(candidate.claimKey)) unique.set(candidate.claimKey, candidate)
    }
    const keys = [...unique.keys()]

    return db.transaction('rw', db.achievementClaims, async () => {
      const existing = await db.achievementClaims.where('claimKey').anyOf(keys).toArray()
      const existingKeys = new Set(existing.map((row) => row.claimKey))
      const missing = [...unique.values()].filter(
        (candidate) => !existingKeys.has(candidate.claimKey),
      )
      if (missing.length === 0) return { inserted: [], existing }

      const now = new Date().toISOString()
      const rows = missing.map((candidate) => ({
        uid: newUid(),
        achievementId: candidate.achievementId,
        claimKey: candidate.claimKey,
        cycleKey: candidate.cycleKey,
        earnedLocalDate: candidate.earnedLocalDate,
        criteriaVersion: candidate.criteriaVersion,
        createdAt: now,
        updatedAt: now,
      }))
      await db.achievementClaims.bulkAdd(rows as never[])

      // Se releen para devolver la fila completa con su id local autoincremental.
      const inserted = await db.achievementClaims
        .where('claimKey')
        .anyOf(rows.map((row) => row.claimKey))
        .toArray()
      return { inserted, existing }
    })
  },

  clear: () => db.achievementClaims.clear(),
}
