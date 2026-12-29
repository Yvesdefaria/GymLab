// F150 U4/U5: un ciclo de sincronización = push de la outbox y después pull.
// Módulo de composición para los disparadores (U6); los motores conservan sus
// propias guardas y lock compartido (runtime.ts).
import type { SyncPushCycleResult, SyncPushTransport } from '@/domain/sync'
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

export const runSyncCycle = async (deps: SyncCycleDeps): Promise<SyncCycleResult> => {
  const { pushTransport, pullTransport, ...base } = deps
  const push = createPushEngine({
    ...base,
    ...(pushTransport ? { transport: pushTransport } : {}),
  })
  const pushResult = await push.push()
  if (
    pushResult.status === 'deferred' ||
    pushResult.status === 'in_progress' ||
    pushResult.status === 'needs_reauth'
  ) {
    return { push: pushResult }
  }
  const pull = createPullEngine({
    ...base,
    ...(pullTransport ? { transport: pullTransport } : {}),
  })
  return { push: pushResult, pull: await pull.pull() }
}
