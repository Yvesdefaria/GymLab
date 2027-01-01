// F150 U7 (F148.6): llevar a la cuenta los datos que ya están en el teléfono.
// Dominio puro: máquina de estados con diario durable, política de qué tabla/clave
// mueve o queda, horas de subida (sin updatedAt / futuro) y resumen de recuentos.
// Sin React, Dexie ni red.
import { META_KEYS, META_KEY_POLICY, type MetaKey } from './metaKeys'
import type { StorageKey } from '@/contracts/storage'
import { TABLE_POLICY, type TableName } from './tableRegistry'

const SYNC_STATE_TABLES = ['syncOutbox', 'syncTombstones', 'syncCursors', 'syncState'] as const
import { SYNCABLE_TABLES } from './syncableTables'
import { MERGED_TABLES } from './identityMerge'

// F150 U7 T4b (S14): un solo punto sin retorno. La comprobación (recuentos,
// identidades y relaciones) y el plan de subida van en la misma transacción que la
// unión, así que `verifying` desaparece. Antes de `linked` nada se liberó y un
// intento nuevo empieza de cero; desde `linked` ya está decidido y se completa solo.
export const LEGACY_LINK_PHASES = [
  'undecided',
  'probing',
  'copying',
  'downloading',
  'merging',
  'linked',
  'emptied',
  'uploading',
  'done',
  'cancelled',
  'failed',
] as const

// Fases de la versión anterior (T1–T4): solo se aceptan si nada se liberó todavía.
export const LEGACY_LINK_OLD_PHASES = ['verifying'] as const

export type LegacyLinkPhase = (typeof LEGACY_LINK_PHASES)[number]

export type LegacyLinkDecision = 'save' | 'merge' | 'accountOnly'

export type LegacyLinkErrorCode =
  | 'offline'
  | 'needs_reauth'
  | 'server'
  | 'copy_failed'
  | 'merge_failed'
  | 'verify_failed'
  | 'offline_decision'

export interface LegacyLinkProbeOk {
  status: 'ok'
  hasData: boolean
  totalCount: number
  liveCount: number
  tableCounts: Record<string, number>
  probedAt: string
}

export interface LegacyLinkProbeError {
  status: 'offline' | 'needs_reauth' | 'server'
  errorCode?: string
  probedAt: string
}

export type LegacyLinkProbeResult = LegacyLinkProbeOk | LegacyLinkProbeError

export interface LegacyLinkJournal {
  accountId: string
  phase: LegacyLinkPhase
  decision?: LegacyLinkDecision
  // S14: cada intento (decisión o reintento antes del punto sin retorno) lleva su
  // propio id; un plan de subida o una copia de otro intento nunca se reutilizan.
  attemptId?: string
  createdAt: string
  updatedAt: string
  probe?: LegacyLinkProbeResult
  safetyCopy?: {
    verifiedAt: string
    tables: Record<string, number>
    browserStorageKeys: string[]
  }
  download?: {
    completedAt?: string
    pages?: number
  }
  merge?: {
    written: number
    deleted: number
    expectedCounts: Record<string, number>
    detached?: number
  }
  verify?: {
    ok: boolean
    checkedAt: string
    counts?: Record<string, number>
  }
  linkedAt?: string
  emptiedAt?: string
  upload?: {
    total: number
    uploaded: number
    enqueuedAt?: string
    doneAt?: string
  }
  failedFrom?: LegacyLinkPhase
  errorCode?: LegacyLinkErrorCode
  attempts?: number
  // Errores después del punto sin retorno: no hay estado `failed` que espere a la
  // persona; el motor reintenta solo con espera creciente.
  retryAt?: string
  retryCount?: number
}

export const isAcceptedDecision = (decision: unknown): decision is LegacyLinkDecision =>
  decision === 'save' || decision === 'merge' || decision === 'accountOnly'

// Fases en las que la decisión ya está tomada y la app vive en la base de la cuenta.
export const LINK_ACTIVE_DECISION_PHASES: readonly LegacyLinkPhase[] = [
  'copying',
  'downloading',
  'merging',
  'linked',
  'emptied',
  'uploading',
  'done',
]

export const isLinkActivePhase = (phase: LegacyLinkPhase): boolean =>
  phase === 'probing' ||
  phase === 'copying' ||
  phase === 'downloading' ||
  phase === 'merging' ||
  phase === 'linked' ||
  phase === 'emptied' ||
  phase === 'uploading'

// S14: punto sin retorno. Desde `linked` (transacción de unión + comprobación + plan
// confirmada, o descarga completa en `accountOnly`) ya no hay «Ahora no», ni estado
// `failed`, ni vuelta atrás.
export const POST_POINT_OF_NO_RETURN_PHASES: readonly LegacyLinkPhase[] = [
  'linked',
  'emptied',
  'uploading',
  'done',
]

export const isPostPointOfNoReturnPhase = (phase: LegacyLinkPhase): boolean =>
  POST_POINT_OF_NO_RETURN_PHASES.includes(phase)

// S14: antes del punto sin retorno con decisión tomada (el programador de sync no
// puede tocar la base de la cuenta mientras tanto).
export const isBeforePointOfNoReturn = (journal: LegacyLinkJournal | null | undefined): boolean => {
  if (!journal || !journal.decision) return false
  if (journal.phase === 'failed') return isPreLinkedLinkPhase(journal.failedFrom)
  return (
    journal.phase === 'copying' ||
    journal.phase === 'downloading' ||
    journal.phase === 'merging'
  )
}

export const isLinkTerminalPhase = (phase: LegacyLinkPhase): boolean =>
  phase === 'done' || phase === 'cancelled'

// F150 U7 L6: fases con decisión tomada en las que la base de la cuenta todavía no
// es la base final de la persona (el vínculo no llegó a `linked`). La app se cubre
// con una pantalla neutra y un fallo acá devuelve la base activa a la anónima.
export const LINK_PRE_LINKED_PHASES: readonly LegacyLinkPhase[] = [
  'copying',
  'downloading',
  'merging',
]

export const isPreLinkedLinkPhase = (phase: LegacyLinkPhase | null | undefined): boolean =>
  phase !== null && phase !== undefined && LINK_PRE_LINKED_PHASES.includes(phase)

export const shouldCoverLegacyLinkApp = (journal: LegacyLinkJournal | null | undefined): boolean => {
  if (!journal || !journal.decision) return false
  if (journal.phase === 'failed') return isPreLinkedLinkPhase(journal.failedFrom)
  return isPreLinkedLinkPhase(journal.phase)
}

export const shouldReturnToAnonAfterLinkFailure = (
  journal: LegacyLinkJournal | null | undefined,
): boolean =>
  journal?.phase === 'failed' &&
  journal.decision !== undefined &&
  isPreLinkedLinkPhase(journal.failedFrom)

// Diario: una fila de tabla/k clave con su decisión. El test de cobertura falla si
// aparece una tabla, clave de meta o clave de storage sin decisión.
export type TableLinkPolicy = 'moved' | 'copied' | 'stays' | 'derived'
export type StorageLinkPolicy = 'moved' | 'copied' | 'stays' | 'derived'

const MERGED_SET = new Set<string>(MERGED_TABLES)
const SYNCABLE_SET = new Set<string>(SYNCABLE_TABLES)

// Tablas de la base local (las 33 de TABLE_POLICY + las 4 del motor de sync).
// - moved: datos del usuario que viajan al abrir la cuenta (unión/copia) o se suben.
// - derived: se recalcula en la base de la cuenta (prs desde workoutSets, catálogo por seed).
// - stays: no es dato del usuario (catálogo sembrado, stubs sociales, estado del motor).
export const TABLE_LINK_POLICY: Record<TableName | (typeof SYNC_STATE_TABLES)[number], TableLinkPolicy> = {
  ...(Object.fromEntries(
    (Object.keys(TABLE_POLICY) as TableName[]).map((table) => {
      if (table === 'prs') return [table, 'derived']
      if (table === 'exercises' || table === 'papers' || table === 'guides') return [table, 'derived']
      if (table === 'socialProfiles' || table === 'posts' || table === 'postMedia' || table === 'exerciseAlias') {
        return [table, 'stays']
      }
      // Todas las tablas con mergeOrder (incluye fotos, wearables, meta, perfil,
      // programa activo y notas) se mueven con el motor de identidad.
      if (MERGED_SET.has(table)) return [table, 'moved']
      // Las tablas syncable sin handler de merge no deberían existir; si aparecen,
      // se mueven igual para no perderlas.
      if (SYNCABLE_SET.has(table)) return [table, 'moved']
      return [table, 'stays']
    }),
  ) as Record<TableName, TableLinkPolicy>),
  syncOutbox: 'stays',
  syncTombstones: 'stays',
  syncCursors: 'stays',
  syncState: 'stays',
} as Record<TableName | (typeof SYNC_STATE_TABLES)[number], TableLinkPolicy>

// Claves de localStorage/sessionStorage del dispositivo. Las de datos del usuario
// (metas de e1rm, equipamiento, entreno activo, borradores) se mueven a la base de
// la cuenta y se quitan del storage global para que otra cuenta no las vea.
export const STORAGE_LINK_POLICY: Record<StorageKey, StorageLinkPolicy> = {
  activeWorkout: 'moved',
  goals: 'moved',
  equipment: 'moved',
  theme: 'stays',
  palette: 'stays',
  recentCalculators: 'stays',
  pendingPhotoAngle: 'moved',
  routineDraft: 'moved',
  plannerConfig: 'moved',
  preloadReload: 'stays',
  activeAccountId: 'stays',
  sessionClockHighest: 'stays',
  debug: 'stays',
  deviceMetaCarriedPrefix: 'stays',
  legacyPopupsSeen: 'stays',
  devAccountsUi: 'stays',
  legacyLinked: 'stays',
  sessionValidatedPrefix: 'stays',
  liveHeartRateCapture: 'moved',
  legacyGraceFirstFailure: 'stays',
} as Record<StorageKey, StorageLinkPolicy>

export const MOVED_STORAGE_KEYS: readonly StorageKey[] = (
  Object.keys(STORAGE_LINK_POLICY) as StorageKey[]
).filter((key) => STORAGE_LINK_POLICY[key] === 'moved')

// Claves de `meta` que no viajan pero son contenido del usuario (foto de avatar):
// se copian a la base de la cuenta junto con las preferencias del dispositivo.
export const COPIED_DEVICE_META_KEYS: readonly MetaKey[] = [META_KEYS.avatarUri]

export type MetaLinkPolicy = 'moved' | 'copied' | 'stays' | 'derived'

export const META_LINK_POLICY: Record<MetaKey, MetaLinkPolicy> = Object.fromEntries(
  (Object.keys(META_KEY_POLICY) as MetaKey[]).map((key) => {
    const policy = META_KEY_POLICY[key]
    if (policy.scope === 'synced') return [key, 'moved']
    if (policy.carried || COPIED_DEVICE_META_KEYS.includes(key)) return [key, 'copied']
    return [key, 'stays']
  }),
) as Record<MetaKey, MetaLinkPolicy>

export const BROWSER_STORAGE_POLICY_LABELS = ['sb-*-auth-token*'] as const

export interface LegacyLinkUploadChange {
  tableName: string
  recordKey: string
  uid?: string
  clientUpdatedAt?: string
  deleted?: boolean
  data?: Record<string, unknown>
}

export interface LegacyLinkUploadPlan {
  // S14: el plan pertenece al intento que lo escribió; otro id no se usa nunca.
  attemptId?: string
  changes: LegacyLinkUploadChange[]
  expectedCounts: Record<string, number>
  written: number
  deleted: number
  detached?: number
}

export interface SyncProbeRow {
  tableName: string
  deleted: boolean
}

export interface SyncProbeTransport {
  probe(expectedUserId?: string): Promise<SyncProbeRow[]>
}

// Clave de sesión de Supabase: nunca se copia ni se mueve a la copia de seguridad.
export const isAuthSessionStorageKey = (key: string): boolean => /^sb-.+-auth-token/.test(key)

// ---- Horas de subida ----
const ISO_FALLBACK = '1970-01-01T00:00:00.000Z'

const parseTime = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || value.trim() === '') return undefined
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return undefined
  return new Date(ms).toISOString()
}

export interface ClockRow {
  updatedAt?: unknown
  createdAt?: unknown
  testedAt?: unknown
  earnedLocalDate?: unknown
  localDate?: unknown
  startedAt?: unknown
}

// Hora original del registro para clientUpdatedAt (C7). Se conserva `updatedAt`
// aunque sea futura (el servidor la recorta); si falta o es inválida se cae a las
// fechas propias de la fila y, por último, a la época: nunca «ahora», que haría
// ganar al teléfono que vincula sobre ediciones reales de otro.
export const effectiveClientUpdatedAt = (row: ClockRow): string => {
  const direct =
    parseTime(row.updatedAt) ??
    parseTime(row.createdAt) ??
    parseTime(row.testedAt) ??
    parseTime(row.startedAt)
  if (direct !== undefined) return direct
  if (typeof row.localDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.localDate)) {
    return `${row.localDate}T00:00:00.000Z`
  }
  if (typeof row.earnedLocalDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.earnedLocalDate)) {
    return `${row.earnedLocalDate}T00:00:00.000Z`
  }
  return ISO_FALLBACK
}

// S14: espera creciente (1 s, 2 s, 4 s… hasta 30 s) para completar lo que queda tras
// el punto sin retorno; se reintenta solo al arrancar y con este temporizador.
export const nextLegacyLinkRetryDelayMs = (retryCount: number | undefined): number => {
  const n = Math.max(0, Math.min(10, Math.floor(retryCount ?? 0)))
  return Math.min(30_000, 1_000 * 2 ** n)
}

export const compareLinkClock = (a: string, b: string): number => {
  const am = Date.parse(a)
  const bm = Date.parse(b)
  if (Number.isFinite(am) && Number.isFinite(bm) && am !== bm) return am < bm ? -1 : 1
  if (a === b) return 0
  return a < b ? -1 : 1
}

// ---- Resumen de recuentos del teléfono (para S2/S3) ----
export interface LegacyLinkPhoneCounts {
  workouts: number
  customRoutines: number
  bodyWeightDays: number
  mealEntries: number
  photos: number
  totalUserRows: number
  hasData: boolean
}

export const emptyPhoneCounts = (): LegacyLinkPhoneCounts => ({
  workouts: 0,
  customRoutines: 0,
  bodyWeightDays: 0,
  mealEntries: 0,
  photos: 0,
  totalUserRows: 0,
  hasData: false,
})

// Mapea los recuentos del servidor por tabla a los totales que muestra la hoja.
export const summarizeServerCounts = (
  tableCounts: Record<string, number>,
): { workouts: number; customRoutines: number; bodyWeightDays: number; mealEntries: number; photos: number } => ({
  workouts: tableCounts.workouts ?? 0,
  customRoutines: tableCounts.routines ?? 0,
  bodyWeightDays: tableCounts.bodyWeight ?? 0,
  mealEntries: tableCounts.mealEntries ?? 0,
  photos: tableCounts.progressPhotos ?? 0,
})

export const buildServerProbe = (input: {
  tableCounts: Record<string, number>
  totalCount: number
  liveCount?: number
  nowIso: string
}): LegacyLinkProbeOk => {
  const tableCounts: Record<string, number> = {}
  let liveCount = 0
  for (const [table, count] of Object.entries(input.tableCounts)) {
    if (typeof count === 'number' && Number.isFinite(count) && count > 0) {
      tableCounts[table] = count
      liveCount += count
    }
  }
  const totalCount = Math.max(0, input.totalCount)
  return {
    status: 'ok',
    hasData: totalCount > 0,
    totalCount,
    liveCount: input.liveCount ?? liveCount,
    tableCounts,
    probedAt: input.nowIso,
  }
}

// Crea un diario nuevo en `undecided` (idempotente si ya hay uno activo).
export const newLegacyLinkJournal = (
  accountId: string,
  nowIso: string,
): LegacyLinkJournal => ({
  accountId: accountId.toLowerCase(),
  phase: 'undecided',
  createdAt: nowIso,
  updatedAt: nowIso,
})

export const nextPhaseAfterCopy = (
  journal: LegacyLinkJournal,
): LegacyLinkPhase => {
  const hasServerData = journal.probe?.status === 'ok' && journal.probe.hasData
  if (journal.decision === 'save' && !hasServerData) return 'merging'
  if (hasServerData) return 'downloading'
  return 'merging'
}

// Test de cobertura: comprueba que la política cubre todas las tablas conocidas.
export const checkTableDecisionsForTest = (): boolean =>
  [...Object.keys(TABLE_POLICY), ...SYNC_STATE_TABLES].every((table) =>
    Object.prototype.hasOwnProperty.call(TABLE_LINK_POLICY, table),
  )

const OLD_PRE_PON_FAILED_PHASES = ['copying', 'downloading', 'merging', 'verifying']

// S14: normaliza el diario. Los diarios de la versión anterior solo se aceptan si
// nada se liberó todavía (antes del punto sin retorno): se tratan como un intento
// nuevo sin plan, recuentos ni copia. Uno que ya pasó `linked` se rechaza.
export const validateJournalStructure = (value: unknown): LegacyLinkJournal | null => {
  if (!value || typeof value !== 'object') return null
  const rec = value as Partial<LegacyLinkJournal> & { phase?: string; verify?: unknown }
  if (typeof rec.accountId !== 'string' || rec.accountId === '') return null
  const rawPhase = String(rec.phase)
  const isOldPhase = (LEGACY_LINK_OLD_PHASES as readonly string[]).includes(rawPhase)
  if (!isOldPhase && !(LEGACY_LINK_PHASES as readonly string[]).includes(rawPhase)) return null
  if (typeof rec.createdAt !== 'string' || typeof rec.updatedAt !== 'string') return null
  if (rec.decision !== undefined && !isAcceptedDecision(rec.decision)) return null
  const hasAttempt = typeof rec.attemptId === 'string' && rec.attemptId !== ''

  if (!hasAttempt) {
    // `verifying`/`linked`/`emptied`/`uploading`/`done` de la versión anterior: algo
    // pudo liberarse (marca, vaciado, unión) → no se acepta.
    if (
      isOldPhase ||
      rawPhase === 'linked' ||
      rawPhase === 'emptied' ||
      rawPhase === 'uploading' ||
      rawPhase === 'done'
    ) {
      if (isOldPhase) {
        return {
          accountId: rec.accountId,
          phase: 'copying',
          ...(rec.decision ? { decision: rec.decision } : {}),
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
          ...(rec.probe ? { probe: rec.probe } : {}),
        }
      }
      return null
    }
    if (rawPhase === 'failed') {
      const from = rec.failedFrom
      if (from !== undefined && !OLD_PRE_PON_FAILED_PHASES.includes(from) && from !== 'probing') {
        // Fallo posterior al punto sin retorno de la versión anterior.
        if (from === 'linked' || from === 'emptied' || from === 'uploading') return null
      }
      if (rec.decision && from !== undefined && OLD_PRE_PON_FAILED_PHASES.includes(from)) {
        return {
          accountId: rec.accountId,
          phase: 'failed',
          decision: rec.decision,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
          ...(rec.probe ? { probe: rec.probe } : {}),
          failedFrom: (from as string) === 'verifying' ? 'merging' : (from as LegacyLinkPhase),
          ...(rec.errorCode ? { errorCode: rec.errorCode } : {}),
          ...(rec.attempts !== undefined ? { attempts: rec.attempts } : {}),
        }
      }
    }
    // Sin decisión o antes de decidir: trivial, se acepta tal cual (sin datos de intento).
    return {
      accountId: rec.accountId,
      phase: rawPhase as LegacyLinkPhase,
      ...(rec.decision ? { decision: rec.decision } : {}),
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
      ...(rec.probe ? { probe: rec.probe } : {}),
      ...(rec.failedFrom ? { failedFrom: rec.failedFrom } : {}),
      ...(rec.errorCode ? { errorCode: rec.errorCode } : {}),
      ...(rec.attempts !== undefined ? { attempts: rec.attempts } : {}),
    }
  }

  return {
    accountId: rec.accountId,
    phase: rawPhase as LegacyLinkPhase,
    ...(rec.decision ? { decision: rec.decision } : {}),
    attemptId: rec.attemptId,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    ...(rec.probe ? { probe: rec.probe } : {}),
    ...(rec.safetyCopy ? { safetyCopy: rec.safetyCopy } : {}),
    ...(rec.download ? { download: rec.download } : {}),
    ...(rec.merge ? { merge: rec.merge } : {}),
    ...(rec.verify ? { verify: rec.verify } : {}),
    ...(rec.linkedAt ? { linkedAt: rec.linkedAt } : {}),
    ...(rec.emptiedAt ? { emptiedAt: rec.emptiedAt } : {}),
    ...(rec.upload ? { upload: rec.upload } : {}),
    ...(rec.failedFrom ? { failedFrom: rec.failedFrom } : {}),
    ...(rec.errorCode ? { errorCode: rec.errorCode } : {}),
    ...(rec.attempts !== undefined ? { attempts: rec.attempts } : {}),
    ...(rec.retryAt ? { retryAt: rec.retryAt } : {}),
    ...(rec.retryCount !== undefined ? { retryCount: rec.retryCount } : {}),
  }
}
