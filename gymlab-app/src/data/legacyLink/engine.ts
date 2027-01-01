// F150 U7: motor del vínculo de datos del teléfono con la cuenta. Máquina de estados
// explícita con diario durable, un paso idempotente por fase:
// undecided -> probing -> copying -> (downloading) -> merging -> verifying -> linked
// -> emptied -> uploading -> done, más cancelled/failed.
import { ANON_DB_NAME } from '@/domain/accountDb'
import type { AuthSession } from '@/domain/auth'
import { MERGED_TABLES, type TableRows } from '@/domain/identityMerge'
import {
  META_LINK_POLICY,
  isLinkActivePhase,
  newLegacyLinkJournal,
  nextPhaseAfterCopy,
  type LegacyLinkDecision,
  type LegacyLinkErrorCode,
  type LegacyLinkJournal,
  type LegacyLinkPhase,
  type LegacyLinkProbeResult,
  type SyncProbeTransport,
} from '@/domain/legacyLink'
import type { MetaKey } from '@/domain/metaKeys'
import type { SyncPullTransport } from '@/domain/syncPull'
import type { SyncPushTransport } from '@/domain/sync'
import { isSyncBootstrapped, type SyncStateRow } from '@/domain/sync'
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { applyIdentityMerge } from '@/data/identityMergeApply'
import { createPullEngine } from '@/data/sync/pull'
import { probeServerAccount } from './probe'
import { readLegacyLinkJournal, writeLegacyLinkJournal } from './journal'
import { saveVerifiedSafetyCopy } from './safetyCopy'
import { archiveBrowserStorageToAccount } from './browserStorageMove'
import { clearAnonDatabase, readAnonDatabase } from './anonDb'
import {
  LEGACY_LINK_PLAN_ROW,
  clearLegacyLinkUploadPlan,
  countBootstrapOutbox,
  enqueueAllSyncableRows,
  enqueueMergePlanChanges,
  markBootstrapStateDone,
  readBootstrapProgress,
  readLegacyLinkUploadPlan,
  writeBootstrapProgress,
} from './firstUpload'
import {
  forceInitialPullHold,
  releaseInitialPullHold,
} from '@/data/sync/initialPullHold'
import { localStorageOrNull, type SafeStorage } from '@/data/browserStorage'
import { readLegacyLinked, LEGACY_LINKED_STORAGE_KEY } from '@/data/bootGateLinked'
import { signOutAndClearSession } from '@/data/accountReset'

export interface LegacyLinkEngineDeps {
  accountId: string
  db: GymLabDB
  now?: () => Date
  storage?: SafeStorage
  anonDbName?: string
  schemaVersion?: number
  probeTransport?: SyncProbeTransport
  pullTransport?: SyncPullTransport
  pushTransport?: SyncPushTransport
  getSession?: () => Promise<AuthSession | null>
  isSessionValid?: (accountId: string, session: AuthSession | null, now: Date) => boolean | Promise<boolean>
  accountsEnabled?: () => boolean
  isActiveWorkout?: () => boolean
  isReadOnly?: () => boolean
  isResetInProgress?: () => boolean
  isRestoreInProgress?: () => boolean
  isOnline?: () => boolean
  chunkSize?: number
  yieldFn?: () => Promise<void>
  triggerUpload?: (accountId: string) => void
  signOut?: () => Promise<void>
}

export interface LegacyLinkStepResult {
  journal: LegacyLinkJournal
  // true: espera decisión, subida en curso, fallo, cancelado o terminado.
  settled: boolean
}

const nowOf = (deps: LegacyLinkEngineDeps): Date => (deps.now ?? (() => new Date()))()
const isoOf = (deps: LegacyLinkEngineDeps): string => nowOf(deps).toISOString()

const setMarker = (storage: SafeStorage | undefined): void => {
  const target = storage ?? localStorageOrNull()
  if (!target) return
  try {
    target.setItem(LEGACY_LINKED_STORAGE_KEY, '1')
  } catch {
    // Storage bloqueado: el diario durable conserva el paso y se reintenta.
  }
}

const save = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
  patch: Partial<LegacyLinkJournal>,
): Promise<LegacyLinkJournal> => {
  const next: LegacyLinkJournal = {
    ...journal,
    ...patch,
    updatedAt: isoOf(deps),
  }
  await writeLegacyLinkJournal(next)
  return next
}

const fail = (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
  failedFrom: LegacyLinkPhase,
  errorCode: LegacyLinkErrorCode,
  extra: Partial<LegacyLinkJournal> = {},
): Promise<LegacyLinkJournal> =>
  save(deps, journal, {
    ...extra,
    phase: 'failed',
    failedFrom,
    errorCode,
    attempts: (journal.attempts ?? 0) + 1,
  })

const probeFailureCode = (probe: Extract<LegacyLinkProbeResult, { status: string }>): LegacyLinkErrorCode => {
  if (probe.status === 'offline') return 'offline'
  if (probe.status === 'needs_reauth') return 'needs_reauth'
  return 'server'
}

const mapPullFailure = (status: string): LegacyLinkErrorCode => {
  if (status === 'offline') return 'offline'
  if (status === 'needs_reauth') return 'needs_reauth'
  return 'server'
}

const hasServerData = (journal: LegacyLinkJournal): boolean =>
  journal.probe?.status === 'ok' && journal.probe.hasData

const readSourceRows = async (deps: LegacyLinkEngineDeps): Promise<TableRows | null> => {
  const raw = await readAnonDatabase(deps.anonDbName ?? ANON_DB_NAME)
  if (!raw) return null
  const source: TableRows = {}
  for (const table of MERGED_TABLES) {
    if (Array.isArray(raw.tables[table])) source[table] = raw.tables[table]
  }
  return source
}

const verifyRelations = async (db: GymLabDB): Promise<boolean> => {
  try {
    const [workouts, routineDays, routines, sets, items, journals] = await Promise.all([
      db.table('workouts').toArray(),
      db.table('routineDays').toArray(),
      db.table('routines').toArray(),
      db.table('workoutSets').toArray(),
      db.table('routineItems').toArray(),
      db.table('sessionJournals').toArray(),
    ]) as Array<Array<Record<string, unknown>>>
    const routineIds = new Set(routines.map((row) => row.id))
    const dayIds = new Set(routineDays.map((row) => row.id))
    const workoutIds = new Set(workouts.map((row) => row.id))
    for (const row of workouts) {
      if (row.routineId !== null && row.routineId !== undefined && !routineIds.has(row.routineId)) return false
      if (row.routineDayId !== null && row.routineDayId !== undefined && !dayIds.has(row.routineDayId)) return false
    }
    for (const row of routineDays) {
      if (!routineIds.has(row.routineId)) return false
    }
    for (const row of sets) {
      if (!workoutIds.has(row.workoutId)) return false
    }
    for (const row of items) {
      if (!dayIds.has(row.routineDayId)) return false
    }
    for (const row of journals) {
      if (!workoutIds.has(row.workoutId)) return false
    }
    return true
  } catch {
    return false
  }
}

const copyDeviceMetaFromAnon = async (
  deps: LegacyLinkEngineDeps,
): Promise<void> => {
  const raw = await readAnonDatabase(deps.anonDbName ?? ANON_DB_NAME)
  if (!raw) return
  const rows = (raw.tables.meta ?? []).filter(
    (row) =>
      typeof row.key === 'string' &&
      META_LINK_POLICY[row.key as MetaKey] === 'copied',
  )
  if (rows.length === 0) return
  await deps.db.transaction('rw', deps.db.table('meta'), async (tx) => {
    for (const row of rows) {
      const key = String(row.key)
      const existing = await tx.table('meta').get(key)
      if (!existing) await tx.table('meta').put(row)
    }
  })
}

const mergeStep = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
): Promise<LegacyLinkStepResult> => {
  if (journal.decision === 'accountOnly') {
    const next = await save(deps, journal, { phase: 'verifying' })
    return { journal: next, settled: false }
  }
  try {
    await copyDeviceMetaFromAnon(deps)
  } catch {
    const failed = await fail(deps, journal, 'merging', 'merge_failed')
    return { journal: failed, settled: true }
  }
  let plan = await readLegacyLinkUploadPlan(deps.db)
  if (!plan) {
    let source: TableRows | null = null
    try {
      source = await readSourceRows(deps)
    } catch {
      // Error tipado de la base anónima (con su causa): no se une nada y se explica.
      const failed = await fail(deps, journal, 'merging', 'merge_failed')
      return { journal: failed, settled: true }
    }
    if (!source) {
      const failed = await fail(deps, journal, 'merging', 'merge_failed')
      return { journal: failed, settled: true }
    }
    try {
      const port = createDexieMaintenance(deps.db)
      const outcome = await applyIdentityMerge(port, source, {
        skipSyncEnqueue: true,
        collectSyncChanges: true,
        normalizeMissingUpdatedAt: true,
        persistSyncPlanKey: LEGACY_LINK_PLAN_ROW,
        ...(journal.decision === 'save' ? { treatTargetEmpty: ['profile'] } : {}),
      })
      if (outcome.status === 'blocked') {
        const failed = await fail(deps, journal, 'merging', 'merge_failed')
        return { journal: failed, settled: true }
      }
      plan = await readLegacyLinkUploadPlan(deps.db)
      if (!plan) {
        // El plan no quedó persistido (no debería): se deriva de lo que escribió la unión.
        const expectedCounts: Record<string, number> = {}
        for (const table of MERGED_TABLES) {
          if (!deps.db.tables.some((t) => t.name === table)) continue
          expectedCounts[table] = await deps.db.table(table).count()
        }
        let written = 0
        for (const counts of Object.values(outcome.counts)) written += counts.inserted + counts.replaced
        plan = {
          changes: [],
          expectedCounts,
          written,
          deleted: 0,
          detached: outcome.detached,
        }
      }
    } catch {
      const failed = await fail(deps, journal, 'merging', 'merge_failed')
      return { journal: failed, settled: true }
    }
  }
  const next = await save(deps, journal, {
    phase: 'verifying',
    merge: {
      written: plan.written,
      deleted: plan.deleted,
      expectedCounts: plan.expectedCounts,
      ...(plan.detached !== undefined ? { detached: plan.detached } : {}),
    },
    errorCode: undefined,
    failedFrom: undefined,
  })
  return { journal: next, settled: false }
}

const downloadingStep = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
): Promise<LegacyLinkStepResult> => {
  const nowIso = isoOf(deps)
  await forceInitialPullHold(deps.db, nowIso, 'link_download')
  const pull = createPullEngine({
    db: deps.db,
    accountId: deps.accountId,
    ...(deps.pullTransport ? { transport: deps.pullTransport } : {}),
    ...(deps.getSession ? { getSession: deps.getSession } : {}),
    ...(deps.isSessionValid ? { isSessionValid: deps.isSessionValid } : {}),
    ...(deps.accountsEnabled ? { accountsEnabled: deps.accountsEnabled } : {}),
    ...(deps.isActiveWorkout ? { isActiveWorkout: deps.isActiveWorkout } : {}),
    ...(deps.isReadOnly ? { isReadOnly: deps.isReadOnly } : {}),
    ...(deps.isResetInProgress ? { isResetInProgress: deps.isResetInProgress } : {}),
    ...(deps.isRestoreInProgress ? { isRestoreInProgress: deps.isRestoreInProgress } : {}),
    now: deps.now ?? (() => new Date()),
  })
  let result
  try {
    result = await pull.pull()
  } catch {
    result = null
  }
  if (!result || result.status !== 'done') {
    const code = mapPullFailure(result?.status ?? 'retry')
    const failed = await fail(deps, journal, 'downloading', code)
    return { journal: failed, settled: true }
  }
  const next = await save(deps, journal, {
    phase: journal.decision === 'accountOnly' ? 'verifying' : 'merging',
    download: {
      completedAt: isoOf(deps),
      pages: result.pages,
    },
    errorCode: undefined,
    failedFrom: undefined,
  })
  return { journal: next, settled: false }
}

const uploadingStep = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
): Promise<LegacyLinkStepResult> => {
  const nowIso = isoOf(deps)
  if (journal.decision === 'accountOnly') {
    await writeBootstrapProgress(deps.db, {
      total: 0,
      uploaded: 0,
      enqueuedAt: nowIso,
      doneAt: nowIso,
      source: 'accountOnly',
    })
    await markBootstrapStateDone(deps.db, { total: 0, source: 'accountOnly', nowIso })
    await releaseInitialPullHold(deps.db, 'account_only', nowIso)
    const next = await save(deps, journal, {
      phase: 'done',
      upload: { total: 0, uploaded: 0, enqueuedAt: nowIso, doneAt: nowIso },
    })
    return { journal: next, settled: true }
  }

  const state = (await deps.db.table('syncState').get('state')) as SyncStateRow | undefined
  const progressBefore = await readBootstrapProgress(deps.db)
  const alreadyEnqueued =
    journal.upload?.enqueuedAt !== undefined ||
    progressBefore?.enqueuedAt !== undefined ||
    isSyncBootstrapped(state)

  if (!alreadyEnqueued) {
    const source = journal.decision === 'merge' ? 'merge' : 'save'
    const onTotal = async (total: number): Promise<void> => {
      await writeBootstrapProgress(deps.db, {
        total,
        uploaded: 0,
        source,
      })
    }
    let total = 0
    try {
      if (journal.decision === 'merge') {
        const plan = await readLegacyLinkUploadPlan(deps.db)
        if (!plan) {
          const failed = await fail(deps, journal, 'uploading', 'merge_failed')
          return { journal: failed, settled: true }
        }
        const result = await enqueueMergePlanChanges(deps.db, plan, {
          nowIso,
          ...(deps.chunkSize ? { chunkSize: deps.chunkSize } : {}),
          ...(deps.yieldFn ? { yieldFn: deps.yieldFn } : {}),
          onTotal,
        })
        total = result.total
      } else {
        const result = await enqueueAllSyncableRows(deps.db, {
          nowIso,
          ...(deps.chunkSize ? { chunkSize: deps.chunkSize } : {}),
          ...(deps.yieldFn ? { yieldFn: deps.yieldFn } : {}),
          onTotal,
        })
        total = result.total
      }
    } catch {
      const failed = await fail(deps, journal, 'uploading', 'server')
      return { journal: failed, settled: true }
    }
    const counts = await countBootstrapOutbox(deps.db)
    const effectiveTotal = Math.max(total, counts.totalBootstrap)
    await writeBootstrapProgress(deps.db, {
      total: effectiveTotal,
      uploaded: 0,
      enqueuedAt: nowIso,
      source,
    })
    await markBootstrapStateDone(deps.db, { total: effectiveTotal, source, nowIso })
    await clearLegacyLinkUploadPlan(deps.db)
    const next = await save(deps, journal, {
      phase: 'uploading',
      upload: { total: effectiveTotal, uploaded: 0, enqueuedAt: nowIso },
      errorCode: undefined,
      failedFrom: undefined,
    })
    deps.triggerUpload?.(deps.accountId)
    if (effectiveTotal === 0) {
      return { journal: next, settled: false }
    }
    return { journal: next, settled: true }
  }

  const progress = await readBootstrapProgress(deps.db)
  const counts = await countBootstrapOutbox(deps.db)
  const total = progress?.total ?? journal.upload?.total ?? 0
  const uploaded = progress?.uploaded ?? 0
  if (uploaded >= total) {
    if (progress && progress.doneAt === undefined) {
      await writeBootstrapProgress(deps.db, { ...progress, doneAt: nowIso, failed: 0 })
    }
    const next = await save(deps, journal, {
      phase: 'done',
      upload: {
        total,
        uploaded: Math.max(uploaded, total),
        enqueuedAt: journal.upload?.enqueuedAt ?? progress?.enqueuedAt ?? nowIso,
        doneAt: nowIso,
      },
    })
    return { journal: next, settled: true }
  }
  if (
    progress &&
    (progress.total !== total || progress.uploaded !== uploaded || (progress.failed ?? 0) !== counts.failed)
  ) {
    await writeBootstrapProgress(deps.db, {
      ...progress,
      total,
      uploaded,
      failed: counts.failed,
    })
  }
  let next = journal
  if (
    journal.upload?.uploaded !== uploaded ||
    journal.upload?.total !== total ||
    journal.upload?.enqueuedAt === undefined
  ) {
    next = await save(deps, journal, {
      upload: {
        total,
        uploaded,
        enqueuedAt: journal.upload?.enqueuedAt ?? progress?.enqueuedAt ?? nowIso,
      },
    })
  }
  deps.triggerUpload?.(deps.accountId)
  return { journal: next, settled: true }
}

export const runLegacyLinkStep = async (
  deps: LegacyLinkEngineDeps,
): Promise<LegacyLinkStepResult | null> => {
  let journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal) return null

  if (journal.phase === 'done') return { journal, settled: true }
  if (journal.phase === 'cancelled') return { journal, settled: true }

  if (journal.phase === 'failed') {
    // Un fallo espera reintento explícito; no avanza solo.
    return { journal, settled: true }
  }

  if (journal.phase === 'undecided') {
    const next = await save(deps, journal, {
      phase: 'probing',
      probe: undefined,
      errorCode: undefined,
      failedFrom: undefined,
    })
    return { journal: next, settled: false }
  }

  if (journal.phase === 'probing') {
    if (!journal.probe || journal.probe.status !== 'ok') {
      let probe: LegacyLinkProbeResult
      try {
        probe = await probeServerAccount({
          expectedUserId: deps.accountId,
          ...(deps.probeTransport ? { transport: deps.probeTransport } : {}),
          now: deps.now,
          ...(deps.isOnline ? { isOnline: deps.isOnline } : {}),
        })
      } catch {
        probe = { status: 'server', errorCode: 'probe_failed', probedAt: isoOf(deps) }
      }
      if (probe.status !== 'ok') {
        const failed = await save(deps, journal, {
          phase: 'failed',
          failedFrom: 'probing',
          errorCode: probeFailureCode(probe),
          probe,
          attempts: (journal.attempts ?? 0) + 1,
        })
        return { journal: failed, settled: true }
      }
      const next = await save(deps, journal, {
        probe,
        phase: 'probing',
        errorCode: undefined,
        failedFrom: undefined,
      })
      return { journal: next, settled: true }
    }
    if (!journal.decision) {
      return { journal, settled: true }
    }
    if (
      (journal.decision === 'save' && hasServerData(journal)) ||
      (journal.decision !== 'save' && !hasServerData(journal))
    ) {
      const failed = await fail(deps, journal, 'probing', 'merge_failed')
      return { journal: failed, settled: true }
    }
    const next = await save(deps, journal, { phase: 'copying', errorCode: undefined, failedFrom: undefined })
    return { journal: next, settled: false }
  }

  if (journal.phase === 'copying') {
    if (!journal.decision) {
      const next = await save(deps, journal, { phase: 'probing' })
      return { journal: next, settled: false }
    }
    try {
      const copy = await saveVerifiedSafetyCopy({
        accountId: deps.accountId,
        now: nowOf(deps),
        ...(deps.storage ? { storage: deps.storage } : {}),
        ...(deps.schemaVersion !== undefined ? { schemaVersion: deps.schemaVersion } : {}),
        ...(deps.anonDbName ? { anonDbName: deps.anonDbName } : {}),
      })
      const withCopy: LegacyLinkJournal = {
        ...journal,
        safetyCopy: {
          verifiedAt: copy.verifiedAt,
          tables: copy.tables,
          browserStorageKeys: copy.browserStorageKeys,
        },
      }
      const nextPhase = nextPhaseAfterCopy(withCopy)
      if (nextPhase === 'merging') {
        await releaseInitialPullHold(deps.db, 'empty_account', isoOf(deps))
      } else if (nextPhase === 'downloading') {
        await forceInitialPullHold(deps.db, isoOf(deps), 'link_download')
      }
      const next = await save(deps, withCopy, {
        phase: nextPhase,
        errorCode: undefined,
        failedFrom: undefined,
      })
      return { journal: next, settled: false }
    } catch {
      const failed = await fail(deps, journal, 'copying', 'copy_failed')
      return { journal: failed, settled: true }
    }
  }

  if (journal.phase === 'downloading') {
    if (!hasServerData(journal)) {
      const next = await save(deps, journal, { phase: 'merging' })
      return { journal: next, settled: false }
    }
    return downloadingStep(deps, journal)
  }

  if (journal.phase === 'merging') {
    return mergeStep(deps, journal)
  }

  if (journal.phase === 'verifying') {
    const nowIso = isoOf(deps)
    let ok = true
    const counts: Record<string, number> = {}
    try {
      const plan = await readLegacyLinkUploadPlan(deps.db)
      if (plan) {
        for (const [table, expected] of Object.entries(plan.expectedCounts)) {
          if (!deps.db.tables.some((t) => t.name === table)) continue
          const actual = await deps.db.table(table).count()
          counts[table] = actual
          if (actual !== expected) ok = false
        }
      } else if (journal.decision !== 'accountOnly') {
        ok = false
      }
      if (ok) ok = await verifyRelations(deps.db)
    } catch {
      ok = false
    }
    if (!ok) {
      const failed = await fail(deps, journal, 'verifying', 'verify_failed', {
        verify: { ok: false, checkedAt: nowIso, counts },
      })
      return { journal: failed, settled: true }
    }
    await releaseInitialPullHold(
      deps.db,
      journal.decision === 'save' ? 'adopted_empty_account' : 'verification_done',
      nowIso,
    )
    const next = await save(deps, journal, {
      phase: 'linked',
      verify: { ok: true, checkedAt: nowIso, counts },
      errorCode: undefined,
      failedFrom: undefined,
    })
    return { journal: next, settled: false }
  }

  if (journal.phase === 'linked') {
    const storage = deps.storage ?? localStorageOrNull()
    if (!readLegacyLinked(storage)) {
      setMarker(storage)
      if (!readLegacyLinked(storage)) {
        const failed = await fail(deps, journal, 'linked', 'server')
        return { journal: failed, settled: true }
      }
    }
    const next = await save(deps, journal, {
      phase: 'emptied',
      linkedAt: journal.linkedAt ?? isoOf(deps),
    })
    return { journal: next, settled: false }
  }

  if (journal.phase === 'emptied') {
    try {
      await archiveBrowserStorageToAccount(deps.db, deps.storage)
      await clearAnonDatabase(deps.anonDbName ?? ANON_DB_NAME)
      const next = await save(deps, journal, {
        phase: 'uploading',
        emptiedAt: isoOf(deps),
        errorCode: undefined,
        failedFrom: undefined,
      })
      return { journal: next, settled: false }
    } catch {
      const failed = await fail(deps, journal, 'emptied', 'server')
      return { journal: failed, settled: true }
    }
  }

  if (journal.phase === 'uploading') {
    return uploadingStep(deps, journal)
  }

  return { journal, settled: true }
}

// Corre pasos hasta quedar esperando (decisión o subida en curso), terminado o fallido.
export const runLegacyLinkUntilSettled = async (
  deps: LegacyLinkEngineDeps,
  maxSteps = 32,
): Promise<LegacyLinkJournal | null> => {
  let journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal) return null
  for (let i = 0; i < maxSteps; i += 1) {
    const result = await runLegacyLinkStep(deps)
    if (!result) return null
    journal = result.journal
    if (result.settled) return journal
  }
  return journal
}

export const ensureLegacyLinkJournal = async (
  accountId: string,
  now: Date = new Date(),
): Promise<LegacyLinkJournal> => {
  const existing = await readLegacyLinkJournal(accountId)
  const nowIso = now.toISOString()
  if (!existing) {
    const journal = newLegacyLinkJournal(accountId, nowIso)
    await writeLegacyLinkJournal(journal)
    return journal
  }
  if (existing.phase === 'cancelled') {
    const reset: LegacyLinkJournal = {
      ...existing,
      phase: 'undecided',
      createdAt: existing.createdAt,
      updatedAt: nowIso,
    }
    delete reset.decision
    delete reset.probe
    delete reset.safetyCopy
    delete reset.download
    delete reset.merge
    delete reset.verify
    delete reset.linkedAt
    delete reset.emptiedAt
    delete reset.upload
    delete reset.failedFrom
    delete reset.errorCode
    delete reset.attempts
    await writeLegacyLinkJournal(reset)
    return reset
  }
  return existing
}

export interface ChooseLegacyLinkResult {
  ok: boolean
  journal: LegacyLinkJournal | null
  errorCode?: LegacyLinkErrorCode
}

// Decide entre unir, guardar (cuenta vacía) o usar solo la cuenta. Sin conexión no
// empieza y todo sigue como antes (S12).
export const chooseLegacyLink = async (
  deps: LegacyLinkEngineDeps,
  decision: LegacyLinkDecision,
): Promise<ChooseLegacyLinkResult> => {
  const journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal || journal.phase !== 'probing' || journal.probe?.status !== 'ok') {
    return { ok: false, journal, errorCode: 'server' }
  }
  const online =
    deps.isOnline ??
    (() => {
      try {
        return typeof navigator === 'undefined' || navigator.onLine !== false
      } catch {
        return true
      }
    })
  if (!online()) return { ok: false, journal, errorCode: 'offline_decision' }
  if (
    (decision === 'save' && journal.probe.hasData) ||
    (decision !== 'save' && !journal.probe.hasData)
  ) {
    return { ok: false, journal, errorCode: 'server' }
  }
  const next = await save(deps, journal, {
    decision,
    phase: 'copying',
    errorCode: undefined,
    failedFrom: undefined,
    attempts: 0,
  })
  return { ok: true, journal: next }
}

// Reintenta un fallo desde la fase que falló (o vuelve a sondear si fue antes de decidir).
export const retryLegacyLink = async (
  deps: LegacyLinkEngineDeps,
): Promise<LegacyLinkJournal | null> => {
  const journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal) return null
  if (journal.phase !== 'failed') return journal
  const from: LegacyLinkPhase = journal.failedFrom ?? (journal.decision ? 'copying' : 'probing')
  const phase: LegacyLinkPhase =
    from === 'probing' && journal.decision ? 'copying' : from === 'linked' ? 'linked' : from
  const next = await save(deps, journal, {
    phase,
    ...(phase === 'probing' ? { probe: undefined } : {}),
    errorCode: undefined,
    failedFrom: undefined,
  })
  return next
}

// «Ahora no»: cancela el inicio de sesión y deja los datos del teléfono intactos.
export const cancelLegacyLink = async (
  deps: LegacyLinkEngineDeps,
): Promise<LegacyLinkJournal | null> => {
  const journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal) return null
  const next = await save(deps, journal, {
    phase: 'cancelled',
    errorCode: undefined,
    failedFrom: undefined,
  })
  try {
    if (deps.signOut) await deps.signOut()
    else await signOutAndClearSession()
  } catch {
    // Sin sesión remota: el cierre local ya se intentó.
  }
  return next
}

export const isLegacyLinkPendingPhase = (phase: LegacyLinkPhase): boolean =>
  isLinkActivePhase(phase) || phase === 'failed'
