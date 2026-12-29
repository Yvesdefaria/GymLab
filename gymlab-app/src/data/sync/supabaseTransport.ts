// F150 U4: adaptador fino del puerto de subida sobre el RPC sync_push. Reutiliza el
// cliente perezoso y la sesion de authRepo (nunca crea un segundo cliente ni carga el
// SDK al importar este modulo: todo import de authRepo es diferido).
import {
  SyncPushTransportError,
  type SyncPushResponse,
  type SyncPushRow,
  type SyncPushTransport,
} from '@/domain/sync'

export interface SyncPushAuthLike {
  pushSyncRows?(rows: SyncPushRow[], expectedUserId?: string): Promise<SyncPushResponse>
}

export const createAuthRepoSyncTransport = (repo: SyncPushAuthLike): SyncPushTransport => ({
  async push(rows, options) {
    if (!repo.pushSyncRows) {
      throw new SyncPushTransportError('server', 'sync_not_configured')
    }
    return repo.pushSyncRows(rows, options.userId)
  },
})

export const pushSyncRowsWithAuthRepo = async (
  rows: SyncPushRow[],
  options: { userId: string },
): Promise<SyncPushResponse> => {
  const { authRepo } = await import('@/data/repositories/authRepo')
  if (!authRepo.pushSyncRows) {
    throw new SyncPushTransportError('server', 'sync_not_configured')
  }
  return authRepo.pushSyncRows(rows, options.userId)
}
