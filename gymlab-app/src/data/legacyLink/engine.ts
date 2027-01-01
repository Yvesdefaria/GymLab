// F150 U7 (T4b, S14, L9): motor del vínculo de datos del teléfono con la cuenta.
// Un solo punto sin retorno: unión + comprobación de recuentos/identidades/relaciones
// + plan de subida en UNA transacción de la base de la cuenta. Si algo no cuadra, se
// deshace entera y queda `failed` antes del punto sin retorno (la persona puede
// reintentar, elegir otra opción o «Ahora no»).
// Antes del punto sin retorno cada intento lleva su propio `attemptId` y empieza de
// cero: nunca reutiliza plan, recuentos ni copia de un intento anterior.
// Desde `linked` (punto sin retorno) ya está decidido: no hay «Ahora no» ni estado
// que espere a la persona; lo que queda (marca, claves, vaciado, subida) se completa
// solo al arrancar y con un temporizador con espera creciente.
// undecided -> probing -> copying -> (downloading) -> merging -> linked -> emptied
// -> uploading -> done, más cancelled y failed (solo antes de `linked`).
import { ANON_DB_NAME } from '@/domain/accountDb'
import { recordIdentity } from '@/domain/recordIdentity'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { META_LINK_POLICY } from '@/domain/legacyLink'
import type { MetaKey } from '@/domain/metaKeys'
import type { AuthSession } from '@/domain/auth'
import { MERGED_TABLES, type TableRows } from '@/domain/identityMerge'
import {
  isBeforePointOfNoReturn,
  isLinkActivePhase,
  isPostPointOfNoReturnPhase,
  newLegacyLinkJournal,
  nextLegacyLinkRetryDelayMs,
  nextPhaseAfterCopy,
  type LegacyLinkDecision,
  type LegacyLinkErrorCode,
  type LegacyLinkJournal,
  type LegacyLinkPhase,
  type LegacyLinkProbeResult,
  type SyncProbeTransport,
} from '@/domain/legacyLink'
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
import {
  clearAnonConfirmedRows,
  readAnonDatabase,
  readAnonDatabaseWithKeys,
  type RawAnonEntry,
} from './anonDb'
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
import { forceInitialPullHold, releaseInitialPullHold } from '@/data/sync/initialPullHold'
import { localStorageOrNull, type SafeStorage } from '@/data/browserStorage'
import { LEGACY_LINKED_STORAGE_KEY } from '@/data/bootGateLinked'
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
  // true: espera decisión, subida en curso, espera de reintento tras el punto sin
  // retorno, fallo previo al punto sin retorno, cancelado o terminado.
  settled: boolean
}

const nowOf = (deps: LegacyLinkEngineDeps): Date => (deps.now ?? (() => new Date()))()
const isoOf = (deps: LegacyLinkEngineDeps): string => nowOf(deps).toISOString()

const newAttemptId = (): string => {
  try {
    const cryptoObj = globalThis.crypto as { randomUUID?: () => string } | undefined
    if (cryptoObj?.randomUUID) return cryptoObj.randomUUID()
  } catch {
    // Sin crypto: se cae al id por tiempo y azar.
  }
  return `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

// La marca es best-effort: si localStorage no se puede escribir (cuota), el diario
// en IndexedDB es la autoridad para la puerta de arranque (S9).
const setMarkerBestEffort = (storage: SafeStorage | undefined): void => {
  const target = storage ?? localStorageOrNull()
  if (!target) return
  try {
    target.setItem(LEGACY_LINKED_STORAGE_KEY, '1')
  } catch {
    // Storage bloqueado o lleno: el diario durable conserva el paso.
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

// Fallo antes del punto sin retorno: la persona puede reintentar, elegir otra opción
// o «Ahora no».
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

// Error después del punto sin retorno: nunca `failed`; se reintenta solo con espera
// creciente (al arrancar y con el temporizador del proveedor).
const postPonRetry = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
  errorCode: LegacyLinkErrorCode,
  patch: Partial<LegacyLinkJournal> = {},
): Promise<LegacyLinkStepResult> => {
  const retryCount = (journal.retryCount ?? 0) + 1
  const retryAt = new Date(
    nowOf(deps).getTime() + nextLegacyLinkRetryDelayMs(journal.retryCount),
  ).toISOString()
  const next = await save(deps, journal, {
    ...patch,
    phase: journal.phase,
    errorCode,
    retryAt,
    retryCount,
    failedFrom: undefined,
  })
  return { journal: next, settled: true }
}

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

// S14: ¿falta en la cuenta alguna fila de la fuente que la unión deba llevar? Si no
// falta ninguna, el vaciado no repite la unión (solo comprueba y vacía).
const hasMissingSourceRows = async (
  db: GymLabDB,
  source: TableRows,
): Promise<boolean> => {
  const seedRoutineIds = new Set(
    (source.routines ?? [])
      .filter((r) => !r.isCustom && (typeof r.id === 'number' ? r.id : 0) < CUSTOM_ID_BASE)
      .map((r) => r.id),
  )
  const seedDayIds = new Set(
    (source.routineDays ?? [])
      .filter((d) => seedRoutineIds.has(d.routineId))
      .map((d) => d.id),
  )
  for (const [name, rows] of Object.entries(source)) {
    if (!rows || rows.length === 0) continue
    if (!db.tables.some((table) => table.name === name)) continue
    const target = (await db.table(name).toArray()) as Array<Record<string, unknown>>
    const ids = new Set<string>()
    for (const row of target) {
      const id = recordIdentity(name, row)
      if (id) ids.add(id)
    }
    for (const row of rows) {
      if (name === 'routines' && seedRoutineIds.has(row.id)) continue
      if (name === 'routineDays' && seedDayIds.has(row.id)) continue
      if (name === 'routineItems' && seedDayIds.has(row.routineDayId)) continue
      if (name === 'meta' && META_LINK_POLICY[String(row.key) as MetaKey] !== 'moved') continue
      const id = recordIdentity(name, row)
      if (!id) continue
      if (!ids.has(id)) return true
    }
  }
  return false
}

const clearStalePlanRow = async (deps: LegacyLinkEngineDeps): Promise<void> => {
  try {
    await clearLegacyLinkUploadPlan(deps.db)
  } catch {
    // Best-effort: el plan lleva attemptId y uno viejo nunca se usa.
  }
}

// S14: un intento nuevo empieza de cero: id propio y sin copia, descarga, unión,
// recuentos ni plan de un intento anterior.
const startAttempt = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
  phase: LegacyLinkPhase,
  keep: Partial<LegacyLinkJournal> = {},
): Promise<LegacyLinkJournal> => {
  const next: LegacyLinkJournal = {
    accountId: journal.accountId,
    phase,
    ...(journal.decision ? { decision: journal.decision } : {}),
    attemptId: newAttemptId(),
    createdAt: journal.createdAt,
    updatedAt: isoOf(deps),
    ...(journal.probe ? { probe: journal.probe } : {}),
    ...keep,
  }
  await writeLegacyLinkJournal(next)
  // Best-effort y sin esperar: el plan viejo nunca se usa (lleva otro attemptId) y
  // retrasar la decisión alargaría la hoja «Guardando» antes de cambiar de base.
  void clearStalePlanRow(deps).catch(() => undefined)
  return next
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
    // La descarga del motor usa el lock de la cuenta: el programador normal está
    // bloqueado antes del punto sin retorno (S14), pero esta descarga sí corre.
    legacyLinkOwnDownload: true,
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
  const accountOnly = journal.decision === 'accountOnly'
  const next = await save(deps, journal, {
    phase: accountOnly ? 'linked' : 'merging',
    ...(accountOnly ? { linkedAt: journal.linkedAt ?? nowIso } : {}),
    download: {
      completedAt: nowIso,
      pages: result.pages,
    },
    errorCode: undefined,
    failedFrom: undefined,
  })
  return { journal: next, settled: false }
}

// S14: transacción única de la base de la cuenta — unión + copia de meta de
// dispositivo + comprobación de identidades/recuentos/relaciones + plan de subida.
// Si algo no cuadra se deshace entera y el diario queda `failed` (pre-PON).
const mergingStep = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
): Promise<LegacyLinkStepResult> => {
  const nowIso = isoOf(deps)
  if (journal.decision === 'accountOnly') {
    const next = await save(deps, journal, {
      phase: 'linked',
      linkedAt: journal.linkedAt ?? nowIso,
      errorCode: undefined,
      failedFrom: undefined,
    })
    return { journal: next, settled: false }
  }
  const attemptId = journal.attemptId
  if (!attemptId) {
    const failed = await fail(deps, journal, 'merging', 'merge_failed')
    return { journal: failed, settled: true }
  }
  let source: TableRows | null = null
  try {
    source = await readSourceRows(deps)
  } catch {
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
      legacyLinkBarrier: { attemptId, copyDeviceMeta: true },
      ...(journal.decision === 'save' ? { treatTargetEmpty: ['profile'] } : {}),
    })
    if (outcome.status === 'blocked') {
      const failed = await fail(deps, journal, 'merging', 'merge_failed')
      return { journal: failed, settled: true }
    }
    const plan = await readLegacyLinkUploadPlan(deps.db)
    if (!plan || plan.attemptId !== attemptId) {
      const failed = await fail(deps, journal, 'merging', 'merge_failed')
      return { journal: failed, settled: true }
    }
    const next = await save(deps, journal, {
      phase: 'linked',
      linkedAt: nowIso,
      merge: {
        written: plan.written,
        deleted: plan.deleted,
        expectedCounts: plan.expectedCounts,
        ...(plan.detached !== undefined ? { detached: plan.detached } : {}),
      },
      errorCode: undefined,
      failedFrom: undefined,
      retryAt: undefined,
      retryCount: undefined,
    })
    return { journal: next, settled: false }
  } catch (error) {
    console.error('DEBUG merge error', error)
    // La transacción entera se deshizo: nada cambió en la base de la cuenta.
    const failed = await fail(deps, journal, 'merging', 'merge_failed')
    return { journal: failed, settled: true }
  }
}

// Punto sin retorno: marca (best-effort) y suelta la espera de logros. Nunca falla
// hacia la persona: si algo se rompe, se reintenta solo.
const linkedStep = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
): Promise<LegacyLinkStepResult> => {
  const nowIso = isoOf(deps)
  try {
    setMarkerBestEffort(deps.storage ?? undefined)
    try {
      const reason =
        journal.decision === 'save'
          ? 'adopted_empty_account'
          : journal.decision === 'accountOnly'
            ? 'verification_done'
            : 'verification_done'
      await releaseInitialPullHold(deps.db, reason, nowIso)
    } catch {
      // Best-effort: la espera tiene tope propio.
    }
    const next = await save(deps, journal, {
      phase: 'emptied',
      linkedAt: journal.linkedAt ?? nowIso,
      errorCode: undefined,
      failedFrom: undefined,
      retryAt: undefined,
      retryCount: undefined,
    })
    return { journal: next, settled: false }
  } catch {
    return postPonRetry(deps, journal, 'server')
  }
}

const emptiedStep = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
): Promise<LegacyLinkStepResult> => {
  const nowIso = isoOf(deps)
  const anonName = deps.anonDbName ?? ANON_DB_NAME
  const attemptId = journal.attemptId ?? ''
  try {
    let safetyCopy = journal.safetyCopy
    const raw = await readAnonDatabaseWithKeys(anonName)
    if (raw) {
      const hasAnyRows = Object.values(raw.entries).some((list) => list.length > 0)
      if (journal.decision === 'accountOnly') {
        // «Usar solo los de la cuenta»: nunca se vacía sin copia comprobada de lo
        // que hay ahora en el teléfono (si apareció algo, se copia y se comprueba).
        if (hasAnyRows) {
          const copy = await saveVerifiedSafetyCopy({
            accountId: deps.accountId,
            now: nowOf(deps),
            ...(deps.storage ? { storage: deps.storage } : {}),
            ...(deps.schemaVersion !== undefined ? { schemaVersion: deps.schemaVersion } : {}),
            ...(deps.anonDbName ? { anonDbName: deps.anonDbName } : {}),
          })
          safetyCopy = {
            verifiedAt: copy.verifiedAt,
            tables: copy.tables,
            browserStorageKeys: copy.browserStorageKeys,
          }
        }
      } else if (hasAnyRows) {
        // S14: antes de vaciar se comprueba de nuevo que cada registro del teléfono
        // está en la cuenta; lo que falte (otra pestaña, segundo plano) se une antes,
        // en la misma transacción con su comprobación, ampliando el plan de subida.
        const source: TableRows = {}
        for (const table of MERGED_TABLES) {
          const list = raw.entries[table]
          if (list && list.length > 0) source[table] = list.map((entry) => entry.row)
        }
        if (Object.keys(source).length > 0 && (await hasMissingSourceRows(deps.db, source))) {
          const port = createDexieMaintenance(deps.db)
          const outcome = await applyIdentityMerge(port, source, {
            skipSyncEnqueue: true,
            collectSyncChanges: true,
            normalizeMissingUpdatedAt: true,
            persistSyncPlanKey: LEGACY_LINK_PLAN_ROW,
            legacyLinkBarrier: { attemptId, appendPlan: true, copyDeviceMeta: true },
            ...(journal.decision === 'save' ? { treatTargetEmpty: ['profile'] } : {}),
          })
          if (outcome.status === 'blocked') throw new Error('legacy-link-emptied-blocked')
        }
      }
      await archiveBrowserStorageToAccount(deps.db, deps.storage)
      // Última comprobación dentro de la MISMA transacción rw que borra: solo se
      // borra lo idéntico a lo ya unido/copiado; otra fila queda para la ronda siguiente.
      const confirmed: Record<string, RawAnonEntry[]> = {}
      for (const store of raw.stores) confirmed[store] = raw.entries[store] ?? []
      const cleared = await clearAnonConfirmedRows(anonName, confirmed)
      if (cleared.remaining > 0) {
        const next = await save(deps, journal, {
          phase: 'emptied',
          ...(safetyCopy ? { safetyCopy } : {}),
          errorCode: undefined,
          retryAt: undefined,
          retryCount: 0,
        })
        return { journal: next, settled: false }
      }
    } else {
      await archiveBrowserStorageToAccount(deps.db, deps.storage)
    }
    const next = await save(deps, journal, {
      phase: 'uploading',
      ...(safetyCopy ? { safetyCopy } : {}),
      emptiedAt: journal.emptiedAt ?? nowIso,
      errorCode: undefined,
      failedFrom: undefined,
      retryAt: undefined,
      retryCount: undefined,
    })
    return { journal: next, settled: false }
  } catch {
    return postPonRetry(deps, journal, 'server')
  }
}

const uploadingStep = async (
  deps: LegacyLinkEngineDeps,
  journal: LegacyLinkJournal,
): Promise<LegacyLinkStepResult> => {
  const nowIso = isoOf(deps)
  if (journal.decision === 'accountOnly') {
    try {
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
        errorCode: undefined,
        retryAt: undefined,
        retryCount: undefined,
      })
      return { journal: next, settled: true }
    } catch {
      return postPonRetry(deps, journal, 'server')
    }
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
      await writeBootstrapProgress(deps.db, { total, uploaded: 0, source })
    }
    let total = 0
    try {
      if (journal.decision === 'merge') {
        const plan = await readLegacyLinkUploadPlan(deps.db)
        if (!plan || plan.attemptId !== journal.attemptId) {
          return postPonRetry(deps, journal, 'server')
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
      // Después del punto sin retorno no hay estado que espere a la persona: se
      // reintenta solo con espera creciente.
      return postPonRetry(deps, journal, 'server')
    }
    try {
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
        retryAt: undefined,
        retryCount: undefined,
      })
      deps.triggerUpload?.(deps.accountId)
      if (effectiveTotal === 0) {
        return { journal: next, settled: false }
      }
      return { journal: next, settled: true }
    } catch {
      return postPonRetry(deps, journal, 'server')
    }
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
      errorCode: undefined,
      retryAt: undefined,
      retryCount: undefined,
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

// Espera de reintento tras el punto sin retorno: no se intenta antes de `retryAt`.
const waitingForRetry = (deps: LegacyLinkEngineDeps, journal: LegacyLinkJournal): boolean => {
  if (!journal.retryAt) return false
  const at = Date.parse(journal.retryAt)
  if (!Number.isFinite(at)) return false
  return at > nowOf(deps).getTime()
}

export const runLegacyLinkStep = async (
  deps: LegacyLinkEngineDeps,
): Promise<LegacyLinkStepResult | null> => {
  let journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal) return null

  if (journal.phase === 'done') return { journal, settled: true }
  if (journal.phase === 'cancelled') return { journal, settled: true }

  if (journal.phase === 'failed') {
    // Un fallo (siempre antes del punto sin retorno) espera reintento explícito.
    return { journal, settled: true }
  }

  if (isPostPointOfNoReturnPhase(journal.phase) && waitingForRetry(deps, journal)) {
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
    const started = journal.attemptId
      ? await save(deps, journal, { phase: 'copying', errorCode: undefined, failedFrom: undefined })
      : await startAttempt(deps, journal, 'copying')
    return { journal: started, settled: false }
  }

  if (journal.phase === 'copying') {
    if (!journal.decision) {
      const next = await save(deps, journal, { phase: 'probing' })
      return { journal: next, settled: false }
    }
    // Diario viejo (o esqueleto de prueba) sin intento: un intento nuevo empieza de cero.
    if (!journal.attemptId) {
      const started = await startAttempt(deps, journal, 'copying')
      return { journal: started, settled: false }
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
    return mergingStep(deps, journal)
  }

  if (journal.phase === 'linked') {
    return linkedStep(deps, journal)
  }

  if (journal.phase === 'emptied') {
    return emptiedStep(deps, journal)
  }

  if (journal.phase === 'uploading') {
    return uploadingStep(deps, journal)
  }

  return { journal, settled: true }
}

// Corre pasos hasta quedar esperando (decisión, reintento o subida en curso),
// terminado o fallido.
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
      accountId: existing.accountId,
      phase: 'undecided',
      createdAt: existing.createdAt,
      updatedAt: nowIso,
    }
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
// empieza y todo sigue como antes (S12). Un intento nuevo empieza de cero (S14).
export const chooseLegacyLink = async (
  deps: LegacyLinkEngineDeps,
  decision: LegacyLinkDecision,
): Promise<ChooseLegacyLinkResult> => {
  const journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal || journal.phase !== 'probing' || journal.probe?.status !== 'ok') {
    return { ok: false, journal, errorCode: 'server' }
  }
  if (journal.decision || isBeforePointOfNoReturn(journal)) {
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
  const withDecision: LegacyLinkJournal = { ...journal, decision }
  const next = await startAttempt(deps, withDecision, 'copying')
  return { ok: true, journal: next }
}

// Reintenta un fallo (siempre antes del punto sin retorno). Con decisión, el intento
// nuevo empieza de cero: otro id, sin copia, recuentos ni plan del anterior (S14).
export const retryLegacyLink = async (
  deps: LegacyLinkEngineDeps,
): Promise<LegacyLinkJournal | null> => {
  const journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal) return null
  if (journal.phase !== 'failed') return journal
  const from: LegacyLinkPhase = journal.failedFrom ?? (journal.decision ? 'copying' : 'probing')
  if (!journal.decision || from === 'probing') {
    return save(deps, journal, {
      phase: 'probing',
      probe: undefined,
      errorCode: undefined,
      failedFrom: undefined,
      attempts: 0,
    })
  }
  return startAttempt(deps, journal, 'copying')
}

// «Ahora no»: cancela el inicio de sesión y deja los datos del teléfono intactos.
// Después del punto sin retorno ya no se ofrece: no hace nada (S14).
export const cancelLegacyLink = async (
  deps: LegacyLinkEngineDeps,
): Promise<LegacyLinkJournal | null> => {
  const journal = await readLegacyLinkJournal(deps.accountId)
  if (!journal) return null
  if (isPostPointOfNoReturnPhase(journal.phase)) return journal
  const next = await save(deps, journal, {
    phase: 'cancelled',
    errorCode: undefined,
    failedFrom: undefined,
    retryAt: undefined,
    retryCount: undefined,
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
