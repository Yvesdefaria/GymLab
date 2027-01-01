// Propósito: F150 U7 L6 — la app detrás de la hoja se cubre con una pantalla neutra mientras el vínculo está entre la decisión y `linked` (incluidos fallos previos a `linked`), y un fallo previo a `linked` devuelve la base activa a la anónima para que la persona vea sus datos.
// Cubre: F150 U7 (S1, S6, S8, L6) · Ejecutar: npx vitest run tests/unit/domain/cuenta/legacyLinkCover.test.ts
import { describe, expect, it } from 'vitest'
import type { LegacyLinkJournal, LegacyLinkPhase } from '@/domain/legacyLink'
import { shouldCoverLegacyLinkApp, shouldReturnToAnonAfterLinkFailure } from '@/domain/legacyLink'

const NOW = '2026-12-31T10:00:00.000Z'

const journal = (over: Partial<LegacyLinkJournal> = {}): LegacyLinkJournal => ({
  accountId: '11111111-1111-4111-8111-111111111111',
  phase: 'copying',
  decision: 'save',
  createdAt: NOW,
  updatedAt: NOW,
  probe: { status: 'ok', hasData: false, totalCount: 0, liveCount: 0, tableCounts: {}, probedAt: NOW },
  ...over,
})

describe('F150 U7 L6 · cobertura de la app durante el vínculo', () => {
  it('cubre las fases con decisión tomada anteriores a linked', () => {
    for (const phase of ['copying', 'downloading', 'merging', 'verifying'] as LegacyLinkPhase[]) {
      expect(shouldCoverLegacyLinkApp(journal({ phase }))).toBe(true)
    }
  })

  it('no cubre antes de decidir ni desde linked en adelante', () => {
    for (const phase of ['undecided', 'probing', 'linked', 'emptied', 'uploading', 'done', 'cancelled'] as LegacyLinkPhase[]) {
      expect(shouldCoverLegacyLinkApp(journal({ phase }))).toBe(false)
    }
    expect(shouldCoverLegacyLinkApp(journal({ phase: 'copying', decision: undefined }))).toBe(false)
    expect(shouldCoverLegacyLinkApp(null)).toBe(false)
  })

  it('cubre y devuelve a la anónima un fallo posterior a la decisión y previo a linked', () => {
    for (const failedFrom of ['copying', 'downloading', 'merging', 'verifying'] as LegacyLinkPhase[]) {
      const failed = journal({ phase: 'failed', failedFrom, errorCode: failedFrom === 'copying' ? 'copy_failed' : 'merge_failed' })
      expect(shouldCoverLegacyLinkApp(failed)).toBe(true)
      expect(shouldReturnToAnonAfterLinkFailure(failed)).toBe(true)
    }
  })

  it('un fallo antes de decidir o después de linked no cubre ni vuelve a la anónima', () => {
    const probeFailed = journal({ phase: 'failed', failedFrom: 'probing', errorCode: 'offline' })
    expect(shouldCoverLegacyLinkApp(probeFailed)).toBe(false)
    expect(shouldReturnToAnonAfterLinkFailure(probeFailed)).toBe(false)
    const uploadFailed = journal({ phase: 'failed', failedFrom: 'uploading', errorCode: 'merge_failed' })
    expect(shouldCoverLegacyLinkApp(uploadFailed)).toBe(false)
    expect(shouldReturnToAnonAfterLinkFailure(uploadFailed)).toBe(false)
    const preDecision = journal({ phase: 'failed', failedFrom: 'merging', decision: undefined, errorCode: 'merge_failed' })
    expect(shouldReturnToAnonAfterLinkFailure(preDecision)).toBe(false)
  })
})
