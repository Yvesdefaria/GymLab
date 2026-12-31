// F150 U4/U5: un ciclo de sincronización = push de la outbox y después pull.
// Módulo de composición para los disparadores (U6); los motores conservan sus
// propias guardas y lock compartido (runtime.ts).
import type { SyncPushCycleResult, SyncPushTransport, SyncStateRow } from '@/domain/sync'
import type { SyncPullCycleResult, SyncPullTransport } from '@/domain/syncPull'
import { createPushEngine, type PushEngineDeps } from './push'
import { createPullEngine, type PullEngineDeps } from './pull'

export type SyncCycleDeps = Omit<PushEngineDeps, 'transport'> &
  Omit<PullEngineDeps, 'transport'> & {
    pushTransport?: SyncPushTransport
    pullTransport?: SyncPullTransport
  }

export interface SyncCycleResult {
  push: SyncPushCycleResult
  pull?: SyncPullCycleResult
}

const readLastSyncAt = async (db: SyncCycleDeps['db']): Promise<string | undefined> => {
  try {
    const state = (await db.table('syncState').get('state')) as SyncStateRow | undefined
    return state?.lastSyncAt
  } catch {
    return undefined
  }
}

// El pull exitoso guarda estado `idle` y mueve lastSyncAt; cuando la subida falló
// con respuesta del servidor (5xx, cuota llena) ese estado de error y la «última
// vez» de la subida deben sobrevivir al pull (S5/S7): se restauran sin tocar
// cursores ni el resto del estado.
const restorePushErrorAfterPull = async (
  db: SyncCycleDeps['db'],
  pushResult: SyncPushCycleResult,
  lastSyncAt: string | undefined,
): Promise<void> => {
  try {
    const table = db.table('syncState')
    await db.transaction('rw', table, async () => {
      const current = (await table.get('state')) as SyncStateRow | undefined
      const next: SyncStateRow = {
        ...(current ?? { key: 'state' }),
        key: 'state',
        status: pushResult.status,
        lastError: pushResult.errorCode ?? pushResult.status,
      }
      if (lastSyncAt !== undefined) next.lastSyncAt = lastSyncAt
      else delete next.lastSyncAt
      await table.put(next)
    })
  } catch {
    // Estado best-effort, igual que saveSyncState: no cambia lo ya aplicado.
  }
}

export const runSyncCycle = async (deps: SyncCycleDeps): Promise<SyncCycleResult> => {
  const { pushTransport, pullTransport, ...base } = deps
  const push = createPushEngine({
    ...base,
    ...(pushTransport ? { transport: pushTransport } : {}),
  })
  const pushResult = await push.push()
  // Sin red, sesión vencida, ciclo diferido o lock de otra pestaña: no hay pull.
  // El error de subida que el servidor respondió (5xx, cuota llena, 429…) sí deja
  // bajar cambios de otros teléfonos: una subida rechazada por cuota no puede
  // condenar el teléfono a no recibir nunca más (S7); el error y la última vez de
  // la subida se conservan tras un pull exitoso.
  if (
    pushResult.status === 'deferred' ||
    pushResult.status === 'in_progress' ||
    pushResult.status === 'needs_reauth' ||
    pushResult.status === 'offline'
  ) {
    return { push: pushResult }
  }
  const previousLastSync =
    pushResult.status === 'retry' ? await readLastSyncAt(base.db) : undefined
  const pull = createPullEngine({
    ...base,
    ...(pullTransport ? { transport: pullTransport } : {}),
  })
  const pullResult = await pull.pull()
  if (pushResult.status === 'retry' && pullResult.status === 'done') {
    await restorePushErrorAfterPull(base.db, pushResult, previousLastSync)
  }
  return { push: pushResult, pull: pullResult }
}
