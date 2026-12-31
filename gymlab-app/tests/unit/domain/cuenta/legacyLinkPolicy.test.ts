// Propósito: F150 U7 — la política de tablas/claves no deja ninguna sin decisión, las horas de subida conservan la original y la máquina de estados pura transiciona bien.
// Cubre: F150 U7 T1 (S6, S8, S10) · Ejecutar: npx vitest run tests/unit/domain/cuenta/legacyLinkPolicy.test.ts
import { describe, expect, it } from 'vitest'
import { TABLE_POLICY } from '@/domain/tableRegistry'
import { SYNC_STATE_TABLES } from '@/domain/sync'
import { STORAGE_KEYS } from '@/contracts/storage'
import { META_KEYS } from '@/domain/metaKeys'
import {
  META_LINK_POLICY,
  STORAGE_LINK_POLICY,
  TABLE_LINK_POLICY,
  effectiveClientUpdatedAt,
  isAuthSessionStorageKey,
  newLegacyLinkJournal,
  nextPhaseAfterCopy,
  validateJournalStructure,
  buildServerProbe,
  checkTableDecisionsForTest,
} from '@/domain/legacyLink'
import { legacyWindowState } from '@/domain/legacyWindow'
import { legacyGraceState } from '@/domain/legacyWindowGrace'

describe('F150 U7 · política de tablas y claves', () => {
  it('toda tabla de TABLE_POLICY y del motor de sync tiene decisión', () => {
    const tables = [...Object.keys(TABLE_POLICY), ...SYNC_STATE_TABLES]
    for (const table of tables) {
      expect(
        Object.prototype.hasOwnProperty.call(TABLE_LINK_POLICY, table),
        `sin decisión para la tabla ${table}`,
      ).toBe(true)
      expect(['moved', 'copied', 'stays', 'derived']).toContain(
        TABLE_LINK_POLICY[table as keyof typeof TABLE_LINK_POLICY],
      )
    }
    expect(checkTableDecisionsForTest()).toBe(true)
    // Fotos y reloj se mueven; catálogo y prs no; estado del motor no.
    expect(TABLE_LINK_POLICY.progressPhotos).toBe('moved')
    expect(TABLE_LINK_POLICY.wearableDays).toBe('moved')
    expect(TABLE_LINK_POLICY.workoutHeartRates).toBe('moved')
    expect(TABLE_LINK_POLICY.prs).toBe('derived')
    expect(TABLE_LINK_POLICY.exercises).toBe('derived')
    expect(TABLE_LINK_POLICY.syncOutbox).toBe('stays')
  })

  it('toda clave de storage y de meta tiene decisión; la sesión de Supabase nunca se mueve', () => {
    for (const key of Object.keys(STORAGE_KEYS)) {
      expect(
        Object.prototype.hasOwnProperty.call(STORAGE_LINK_POLICY, key),
        `sin decisión para storage ${key}`,
      ).toBe(true)
    }
    for (const key of Object.keys(META_KEYS)) {
      expect(
        Object.prototype.hasOwnProperty.call(META_LINK_POLICY, key),
        `sin decisión para meta ${key}`,
      ).toBe(true)
    }
    expect(STORAGE_LINK_POLICY.goals).toBe('moved')
    expect(STORAGE_LINK_POLICY.equipment).toBe('moved')
    expect(STORAGE_LINK_POLICY.activeWorkout).toBe('moved')
    expect(STORAGE_LINK_POLICY.theme).toBe('stays')
    expect(STORAGE_LINK_POLICY.activeAccountId).toBe('stays')
    expect(META_LINK_POLICY.profileName).toBe('moved')
    expect(META_LINK_POLICY.settings).toBe('copied')
    expect(META_LINK_POLICY.avatarUri).toBe('copied')
    expect(isAuthSessionStorageKey('sb-abc-auth-token')).toBe(true)
    expect(isAuthSessionStorageKey('gymlab-goals')).toBe(false)
  })
})

describe('F150 U7 · horas de subida', () => {
  it('conserva updatedAt (incluida futura) y cae a fechas propias o a la época si falta', () => {
    expect(effectiveClientUpdatedAt({ updatedAt: '2025-03-04T05:06:07.000Z' })).toBe(
      '2025-03-04T05:06:07.000Z',
    )
    const future = '2999-01-01T00:00:00.000Z'
    expect(effectiveClientUpdatedAt({ updatedAt: future })).toBe(future)
    expect(effectiveClientUpdatedAt({ createdAt: '2024-01-02T03:04:05.000Z' })).toBe(
      '2024-01-02T03:04:05.000Z',
    )
    expect(effectiveClientUpdatedAt({ localDate: '2024-05-06' })).toBe('2024-05-06T00:00:00.000Z')
    expect(effectiveClientUpdatedAt({ earnedLocalDate: '2024-05-07' })).toBe(
      '2024-05-07T00:00:00.000Z',
    )
    expect(effectiveClientUpdatedAt({})).toBe('1970-01-01T00:00:00.000Z')
    expect(effectiveClientUpdatedAt({ updatedAt: 'no-es-fecha' })).toBe('1970-01-01T00:00:00.000Z')
  })
})

describe('F150 U7 · estado puro y sondeo', () => {
  it('valida el diario y decide el siguiente paso tras la copia', () => {
    const journal = newLegacyLinkJournal('AAAA', '2026-12-31T00:00:00.000Z')
    expect(journal.phase).toBe('undecided')
    expect(validateJournalStructure(journal)).not.toBeNull()
    expect(validateJournalStructure({ ...journal, phase: 'inventada' })).toBeNull()
    const probeEmpty = buildServerProbe({ tableCounts: {}, totalCount: 0, nowIso: journal.createdAt })
    expect(nextPhaseAfterCopy({ ...journal, phase: 'copying', decision: 'save', probe: probeEmpty })).toBe('merging')
    const probeData = buildServerProbe({
      tableCounts: { workouts: 2, routines: 1 },
      totalCount: 3,
      nowIso: journal.createdAt,
    })
    expect(probeData.hasData).toBe(true)
    expect(nextPhaseAfterCopy({ ...journal, phase: 'copying', decision: 'merge', probe: probeData })).toBe('downloading')
    expect(nextPhaseAfterCopy({ ...journal, phase: 'copying', decision: 'accountOnly', probe: probeData })).toBe('downloading')
  })

  it('las reglas legacy de 90 días y 7 días siguen intactas tras cancelar', () => {
    const window = legacyWindowState({
      cohort: 'legacy',
      cutoverLocalDate: '2026-09-01',
      todayLocalDate: '2026-12-05',
    })
    expect(window.phase).toBe('readOnly')
    expect(window.daysLeft).toBe(0)
    const grace = legacyGraceState({
      window,
      firstFailureLocalDate: '2026-12-01',
      todayLocalDate: '2026-12-05',
    })
    expect(grace?.daysLeft).toBe(3)
    expect(
      legacyGraceState({ window, firstFailureLocalDate: '2026-11-20', todayLocalDate: '2026-12-05' }),
    ).toBeNull()
  })
})
