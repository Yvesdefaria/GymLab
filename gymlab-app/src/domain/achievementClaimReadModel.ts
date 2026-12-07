// Read model de logros a partir de los claims durables (F158/T5). Puro: el
// provider solo conecta repositorios; la verdad es «un claim = un logro ganado
// una vez», y las variantes de chapa se derivan del contador más el legado.
import { grantedCollectibles, mergeCollectibles, type Collectible } from './achievementCollectibles'

export interface ClaimLike {
  achievementId: string
}

export interface AchievementReadModel {
  savedIds: string[]
  counts: Record<string, number>
  collectibles: Collectible[]
}

export const countsFromClaims = (claims: readonly ClaimLike[]): Record<string, number> => {
  const counts: Record<string, number> = {}
  for (const claim of claims) {
    counts[claim.achievementId] = (counts[claim.achievementId] ?? 0) + 1
  }
  return counts
}

export const readModelFromClaims = (
  claims: readonly ClaimLike[],
  legacyCollectibles: readonly Collectible[] = [],
): AchievementReadModel => {
  const savedIds: string[] = []
  const seen = new Set<string>()
  const counts = countsFromClaims(claims)
  for (const claim of claims) {
    if (!seen.has(claim.achievementId)) {
      seen.add(claim.achievementId)
      savedIds.push(claim.achievementId)
    }
  }
  return {
    savedIds,
    counts,
    // Unión idempotente: el meta legacy puede traer variantes previas a los claims.
    collectibles: mergeCollectibles([...legacyCollectibles], grantedCollectibles(counts)),
  }
}
