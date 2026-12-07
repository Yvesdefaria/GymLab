// Bootstrap legacy de claims de logros (F158/T3): convierte el estado viejo
// (`unlockedAchievements` + `achievementCounts`) en claims durables idempotentes
// y fija la fecha de activación. Sin Dexie directo: recibe repo y meta por deps.
import { REPEAT_POLICIES, type AchievementClaimCandidate } from '@/domain/achievementClaims'
import {
  ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY,
  ACHIEVEMENT_COUNTS_KEY,
  UNLOCKED_ACHIEVEMENTS_KEY,
} from '@/domain/achievementKeys'
import type { AchievementClaimRepository } from './repositories/types'
import type { MetaRepository } from './repositories/dexie/metaRepo'

export interface LegacyClaimStateInput {
  unlockedIds: string[]
  counts: Record<string, number>
  activationLocalDate: string
}

const legacyClaim = (
  achievementId: string,
  index: number,
  activationLocalDate: string,
): AchievementClaimCandidate => ({
  achievementId,
  claimKey: `${achievementId}:legacy:${index}`,
  cycleKey: `legacy:${index}`,
  earnedLocalDate: activationLocalDate,
  criteriaVersion: 'legacy',
})

// Tope defensivo: un `achievementCounts` corrupto no debe generar un array
// gigante de claims. Los conteos reales del sistema viejo son muy chicos.
export const MAX_LEGACY_CLAIMS = 100

const countFor = (counts: Record<string, number>, achievementId: string): number => {
  const raw = counts[achievementId]
  if (!Number.isFinite(raw)) return 1
  return Math.max(1, Math.min(MAX_LEGACY_CLAIMS, Math.trunc(raw)))
}

// Un repetible conserva `legacy:1..N`. Un hito único usa `once` (para que la
// evaluación futura no lo vuelva a conceder) y conserva los extra como legacy.
export const legacyClaimsFromState = (
  input: LegacyClaimStateInput,
): AchievementClaimCandidate[] => {
  const claims: AchievementClaimCandidate[] = []
  for (const achievementId of input.unlockedIds) {
    const count = countFor(input.counts, achievementId)
    if (REPEAT_POLICIES[achievementId]) {
      for (let index = 1; index <= count; index++) {
        claims.push(legacyClaim(achievementId, index, input.activationLocalDate))
      }
      continue
    }
    claims.push({
      achievementId,
      claimKey: `${achievementId}:once`,
      cycleKey: 'once',
      earnedLocalDate: input.activationLocalDate,
      criteriaVersion: 'legacy',
    })
    for (let index = 2; index <= count; index++) {
      claims.push(legacyClaim(achievementId, index, input.activationLocalDate))
    }
  }
  return claims
}

export interface BootstrapDeps {
  claimRepo: Pick<AchievementClaimRepository, 'claimIfAbsent'>
  meta: Pick<MetaRepository, 'getJson' | 'setJson'>
  todayLocalDate: string
}

export interface BootstrapResult {
  activationLocalDate: string
  inserted: number
  reusedActivation: boolean
}

// La activación se escribe ANTES de los claims: si la inserción falla, el
// siguiente intento reutiliza la misma frontera y reintenta los claims.
export const ensureAchievementClaimsBootstrapped = async (
  deps: BootstrapDeps,
): Promise<BootstrapResult> => {
  const existing = await deps.meta.getJson<string | null>(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, null)
  const activationLocalDate = existing ?? deps.todayLocalDate
  if (existing === null) {
    await deps.meta.setJson(ACHIEVEMENT_CLAIMS_ACTIVATED_AT_KEY, activationLocalDate)
  }

  const [unlockedRaw, countsRaw] = await Promise.all([
    deps.meta.getJson<unknown>(UNLOCKED_ACHIEVEMENTS_KEY, []),
    deps.meta.getJson<unknown>(ACHIEVEMENT_COUNTS_KEY, {}),
  ])
  // Un backup manipulado puede traer tipos inválidos: el import no debe romper
  // por eso (validación en el borde, no crash del bootstrap).
  const unlockedIds = Array.isArray(unlockedRaw)
    ? unlockedRaw.filter((id): id is string => typeof id === 'string')
    : []
  const counts =
    countsRaw && typeof countsRaw === 'object' && !Array.isArray(countsRaw)
      ? (countsRaw as Record<string, number>)
      : {}
  const candidates = legacyClaimsFromState({ unlockedIds, counts, activationLocalDate })
  const result = await deps.claimRepo.claimIfAbsent(candidates)
  return { activationLocalDate, inserted: result.inserted.length, reusedActivation: existing !== null }
}
