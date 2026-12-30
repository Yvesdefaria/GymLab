// F150 U6 (S5): «Reintentar» devuelve a la cola TODAS las filas failed, incluidas
// las que fallaron por su padre (`parent_failed`). Conserva la regla de `sendId`
// de push.ts: el reintento mantiene el envío lógico; si falta (bases existentes),
// se crea y persiste ahora.
import type { GymLabDB } from '@/data/repositories/dexie/schema'
import { newSyncSendId, type SyncOutboxRow } from '@/domain/sync'

export const requeueFailedSyncRows = async (
  db: GymLabDB,
  now: Date = new Date(),
): Promise<number> => {
  const outbox = db.table('syncOutbox')
  return db.transaction('rw', outbox, async () => {
    const failed = (await outbox.where('status').equals('failed').toArray()) as SyncOutboxRow[]
    if (failed.length === 0) return 0
    const changedAt = now.toISOString()
    for (const entry of failed) {
      const next: SyncOutboxRow = {
        ...entry,
        status: 'pending',
        attempts: 0,
        sendId:
          typeof entry.sendId === 'string' && entry.sendId !== ''
            ? entry.sendId
            : newSyncSendId(),
        createdAt: entry.createdAt || changedAt,
      }
      delete next.nextAttemptAt
      delete next.lastError
      await outbox.put(next)
    }
    return failed.length
  })
}
