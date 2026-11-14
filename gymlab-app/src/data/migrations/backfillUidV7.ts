// F147 — uid ordenable por creación: reasigna los uid v4 (pre-v21) y rellena los
// que falten. Idempotente: solo toca lo que no es v7, así que una segunda pasada
// no cambia valores ya asignados. Todavía no hay sync: ningún uid viajó a otro lado
// y ningún consumidor lo lee, así que reasignarlo no rompe referencias.
import type { Transaction } from 'dexie'
import { SYNC_TABLES } from '@/data/repositories/dexie/schema'
import { isUidV7, newUid } from '@/data/repositories/dexie/uid'

export const backfillUidV7 = async (tx: Transaction): Promise<void> => {
  for (const name of SYNC_TABLES) {
    await tx
      .table(name)
      .toCollection()
      .modify((row: Record<string, unknown>) => {
        if (typeof row.uid !== 'string' || !isUidV7(row.uid)) row.uid = newUid()
      })
  }
}
