// F150 U7: vista tipada del vínculo para la UI (hoja, línea de progreso) sin
// acoplar la UI al diario ni a IndexedDB. La usan el hook/contexto y las pruebas.
import type { LegacyLinkJournal, LegacyLinkProbeOk, LegacyLinkErrorCode } from '@/domain/legacyLink'
import { summarizeServerCounts } from '@/domain/legacyLink'
import type { LegacyLinkPhase } from '@/domain/legacyLink'
import { readAnonCounts, type RawUserCounts } from './anonDb'
import { readLegacyLinkJournal } from './journal'
import { readBootstrapProgress, countBootstrapOutbox } from './firstUpload'
import { readInitialPullHold } from '@/data/sync/initialPullHold'
import { readLegacyLinked } from '@/data/bootGateLinked'
import { SEED_VERSION } from '@/data/schemaInfo'
import { META_KEYS } from '@/domain/metaKeys'
import type { GymLabDB } from '@/data/repositories/dexie/schema'

export type LegacyLinkViewStatus =
  | 'idle'
  | 'undecided'
  | 'probing'
  | 'needs_decision'
  | 'working'
  | 'downloading'
  | 'uploading'
  | 'linked'
  | 'done'
  | 'cancelled'
  | 'failed'

export interface LegacyLinkProgressView {
  total: number
  uploaded: number
  active: boolean
  done: boolean
  failed: number
}

export interface LegacyLinkView {
  status: LegacyLinkViewStatus
  phase: LegacyLinkPhase | null
  accountId: string | null
  journal: LegacyLinkJournal | null
  server: LegacyLinkProbeOk | null
  serverCounts: {
    workouts: number
    customRoutines: number
    bodyWeightDays: number
    mealEntries: number
    photos: number
  } | null
  phone: RawUserCounts
  safetyCopy: {
    verified: boolean
    verifiedAt: string | null
    tables: Record<string, number>
    browserStorageKeys: string[]
  } | null
  progress: LegacyLinkProgressView | null
  downloading: boolean
  initialPullActive: boolean
  error: {
    code: LegacyLinkErrorCode
    failedFrom: LegacyLinkPhase | null
    retryable: boolean
  } | null
  legacyLinked: boolean
  canDecide: boolean
  decisions: Array<'save' | 'merge' | 'accountOnly'>
}

export const EMPTY_LEGACY_LINK_VIEW: LegacyLinkView = {
  status: 'idle',
  phase: null,
  accountId: null,
  journal: null,
  server: null,
  serverCounts: null,
  phone: {
    workouts: 0,
    customRoutines: 0,
    bodyWeightDays: 0,
    mealEntries: 0,
    photos: 0,
    totalUserRows: 0,
    hasData: false,
  },
  safetyCopy: null,
  progress: null,
  downloading: false,
  initialPullActive: false,
  error: null,
  legacyLinked: false,
  canDecide: false,
  decisions: [],
}

export interface LegacyLinkLiveState {
  progress: LegacyLinkProgressView | null
  initialPullActive: boolean
  bootstrapLive: number
  bootstrapFailed: number
  // El seed de la base de la cuenta terminó: el motor no une/verifica antes (el seed
  // escribe catálogo y filas por defecto y descuadraría los recuentos).
  seedingReady: boolean
}

export const readLegacyLinkLiveState = async (
  db: GymLabDB,
): Promise<LegacyLinkLiveState> => {
  const progress = await readBootstrapProgress(db)
  const counts = await countBootstrapOutbox(db)
  const hold = await readInitialPullHold(db)
  const total = progress?.total ?? 0
  const uploaded = progress?.uploaded ?? 0
  let seedingReady = true
  try {
    const seed = (await db.table('meta').get(META_KEYS.seedVersion)) as { value?: unknown } | undefined
    seedingReady = seed?.value === SEED_VERSION
  } catch {
    seedingReady = false
  }
  return {
    seedingReady,
    progress: progress
      ? {
          total,
          uploaded,
          active: uploaded < total,
          done: total > 0 && uploaded >= total,
          failed: counts.failed,
        }
      : null,
    initialPullActive: hold?.pending === true,
    bootstrapLive: counts.live,
    bootstrapFailed: counts.failed,
  }
}

const statusOf = (journal: LegacyLinkJournal | null, live: LegacyLinkLiveState): LegacyLinkViewStatus => {
  if (!journal) return 'idle'
  switch (journal.phase) {
    case 'undecided':
      return 'undecided'
    case 'probing':
      if (journal.probe?.status === 'ok') return 'needs_decision'
      return 'probing'
    case 'copying':
    case 'merging':
      return 'working'
    case 'linked':
    case 'emptied':
      // Punto sin retorno: la hoja se cierra y la app ya muestra los datos de la cuenta.
      return 'linked'
    case 'downloading':
      return 'downloading'
    case 'uploading':
      if (live.progress && live.progress.done) return 'done'
      return 'uploading'
    case 'done':
      return 'done'
    case 'cancelled':
      return 'cancelled'
    case 'failed':
      return 'failed'
    default:
      return 'idle'
  }
}

export const buildLegacyLinkView = async (
  accountId: string | null,
  live: LegacyLinkLiveState = { progress: null, initialPullActive: false, bootstrapLive: 0, bootstrapFailed: 0, seedingReady: true },
  phoneOverride?: RawUserCounts,
): Promise<LegacyLinkView> => {
  const journal = accountId ? await readLegacyLinkJournal(accountId) : null
  const legacyLinked = readLegacyLinked()
  const probeOk = journal?.probe?.status === 'ok' ? journal.probe : null
  const counts = phoneOverride ?? (await readAnonCounts())
  const status = statusOf(journal, live)
  const progress =
    live.progress ??
    (journal?.upload
      ? {
          total: journal.upload.total,
          uploaded: journal.upload.uploaded,
          active: journal.phase === 'uploading' && journal.upload.uploaded < journal.upload.total,
          done: journal.upload.doneAt !== undefined || journal.upload.uploaded >= journal.upload.total,
          failed: live.bootstrapFailed,
        }
      : null)
  const downloading = journal?.phase === 'downloading' || live.initialPullActive
  const decisions: Array<'save' | 'merge' | 'accountOnly'> = probeOk
    ? probeOk.hasData
      ? ['merge', 'accountOnly']
      : ['save']
    : []
  const canDecide =
    journal?.phase === 'probing' &&
    probeOk !== null &&
    !journal.decision
  return {
    status,
    phase: journal?.phase ?? null,
    accountId,
    journal,
    server: probeOk,
    serverCounts: probeOk ? summarizeServerCounts(probeOk.tableCounts) : null,
    phone: counts,
    safetyCopy: journal?.safetyCopy
      ? {
          verified: true,
          verifiedAt: journal.safetyCopy.verifiedAt,
          tables: journal.safetyCopy.tables,
          browserStorageKeys: journal.safetyCopy.browserStorageKeys,
        }
      : null,
    progress,
    downloading,
    initialPullActive: live.initialPullActive,
    error:
      journal?.phase === 'failed' && journal.errorCode
        ? {
            code: journal.errorCode,
            failedFrom: journal.failedFrom ?? null,
            retryable: true,
          }
        : null,
    legacyLinked,
    canDecide,
    decisions,
  }
}
