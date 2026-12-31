// F150 U7: sonda de la cuenta en el servidor. Usa el RLS select existente sobre
// sync_records a través de authRepo (nunca SQL nuevo ni service_role). Distingue
// sin conexión, sesión vencida y error del servidor sin exponer mensajes crudos.
import type {
  LegacyLinkProbeResult,
  SyncProbeRow,
  SyncProbeTransport,
} from '@/domain/legacyLink'
import { buildServerProbe } from '@/domain/legacyLink'
import { normalizeSyncTransportError } from '@/data/sync/transportError'

export const createAuthRepoProbeTransport = (repo: {
  probeSyncRows?: (expectedUserId?: string) => Promise<SyncProbeRow[]>
}): SyncProbeTransport => ({
  probe: async (expectedUserId?: string) => {
    if (!repo.probeSyncRows) throw new Error('probe_not_configured')
    return repo.probeSyncRows(expectedUserId)
  },
})

const defaultTransport = async (expectedUserId?: string): Promise<SyncProbeRow[]> => {
  const { authRepo } = await import('@/data/repositories/authRepo')
  return authRepo.probeSyncRows(expectedUserId)
}

export const aggregateProbeRows = (
  rows: SyncProbeRow[],
  nowIso: string,
): LegacyLinkProbeResult => {
  const tableCounts: Record<string, number> = {}
  let liveCount = 0
  for (const row of rows) {
    if (!row || typeof row.tableName !== 'string' || row.tableName === '') continue
    if (row.deleted) continue
    tableCounts[row.tableName] = (tableCounts[row.tableName] ?? 0) + 1
    liveCount += 1
  }
  return buildServerProbe({
    tableCounts,
    totalCount: Array.isArray(rows) ? rows.length : 0,
    liveCount,
    nowIso,
  })
}

export const probeServerAccount = async (options: {
  expectedUserId?: string
  transport?: SyncProbeTransport
  now?: () => Date
  isOnline?: () => boolean
} = {}): Promise<LegacyLinkProbeResult> => {
  const nowIso = (options.now ?? (() => new Date()))().toISOString()
  const online =
    options.isOnline ??
    (() => {
      try {
        return typeof navigator === 'undefined' || navigator.onLine !== false
      } catch {
        return true
      }
    })
  if (!online()) return { status: 'offline', errorCode: 'offline', probedAt: nowIso }
  try {
    const rows = options.transport
      ? await options.transport.probe(options.expectedUserId)
      : await defaultTransport(options.expectedUserId)
    return aggregateProbeRows(rows, nowIso)
  } catch (error) {
    const normalized = normalizeSyncTransportError(error)
    if (normalized.kind === 'offline' || normalized.kind === 'network') {
      return {
        status: 'offline',
        errorCode: normalized.code ?? normalized.kind,
        probedAt: nowIso,
      }
    }
    if (normalized.kind === 'unauthorized') {
      return {
        status: 'needs_reauth',
        errorCode: normalized.code ?? 'unauthorized',
        probedAt: nowIso,
      }
    }
    return { status: 'server', errorCode: normalized.code ?? 'server', probedAt: nowIso }
  }
}
