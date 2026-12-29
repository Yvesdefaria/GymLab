// F150 U3: marcas de transacción para suprimir la captura de sync y el re-sellado de
// `updatedAt` (migración, restauración, aplicación remota). Módulo liviano compartido
// por los hooks y el middleware de captura lazy.

const isMigration = (tx: unknown): boolean => {
  const candidate = tx as { mode?: IDBTransactionMode; idbtrans?: IDBTransaction } | undefined
  return (candidate?.idbtrans?.mode ?? candidate?.mode) === 'versionchange'
}

// F148.5 (e): una restauración de backup (C5) conserva el `updatedAt` de cada fila; si
// no, un backup viejo le ganaría a ediciones reales con «gana lo más reciente» (C7).
const restoreTransactions = new WeakSet<object>()
const remoteApplyTransactions = new WeakSet<object>()

const markTransaction = (marks: WeakSet<object>, tx: object): void => {
  marks.add(tx)
  const idb = (tx as { idbtrans?: unknown }).idbtrans
  if (idb && typeof idb === 'object') marks.add(idb)
}

export const markRestoreTransaction = (tx: object): void => {
  markTransaction(restoreTransactions, tx)
}

// F150 U3: aplicar cambios remotos no encola outbox ni re-estampa `updatedAt`.
export const markRemoteApplyTransaction = (tx: object): void => {
  markTransaction(remoteApplyTransactions, tx)
}

// Recorre toda la cadena de transacciones padre: una escritura anidada a cualquier
// profundidad dentro de la transacción marcada conserva el permiso/supresión.
const isMarked = (marks: WeakSet<object>, tx: unknown): boolean => {
  let current: unknown = tx
  while (current && typeof current === 'object') {
    if (marks.has(current)) return true
    current = (current as { parent?: object }).parent
  }
  return false
}

export const isRestore = (tx: unknown): boolean => isMarked(restoreTransactions, tx)
export const isRemoteApply = (tx: unknown): boolean => isMarked(remoteApplyTransactions, tx)
export const isSyncSuppressed = (tx: unknown): boolean =>
  isMigration(tx) || isRestore(tx) || isRemoteApply(tx)

// F150 U5: la época de aplicación remota vive en data/sync/activity (sin Dexie)
// para que los hooks no importen repositories/dexie; se re-exporta acá por compatibilidad.
export {
  beginRemoteApplyActivity,
  bumpRemoteApplyEpoch,
  endRemoteApplyActivity,
  getRemoteApplyEpoch,
  isRemoteApplyActive,
} from '@/data/sync/activity'

// F150 U4: una restauración en curso no debe cruzarse con un ciclo de subida.
let restoreActivities = 0
export const beginRestoreActivity = (): void => {
  restoreActivities += 1
}
export const endRestoreActivity = (): void => {
  restoreActivities = Math.max(0, restoreActivities - 1)
}
export const isRestoreInProgress = (): boolean => restoreActivities > 0
