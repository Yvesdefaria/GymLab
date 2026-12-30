// F150 T4b (S9 D1/D2, L8): regla única padre→hijo de la bajada y de las
// cascadas. Un hijo editado/creado después del borrado del padre cuenta como
// editar el padre; un hijo borrado por separado sigue borrado; un borrado
// posterior gana y el empate lo gana el borrado (C7). Pura, sin Dexie ni red.
import { compareSyncTimestamps } from './syncPull'

export type SyncParentChildEvent =
  | 'parent_delete'
  | 'parent_alive'
  | 'child_alive'
  | 'child_delete'

export type SyncParentChildAction =
  | 'apply_remote'
  | 'keep_local'
  | 'apply_delete_cascade'
  | 'keep_parent_and_revive'
  | 'restore_cascade_children'
  | 'remember_child_until_parent'
  | 'revive_parent_and_children'
  | 'revive_child_with_parent'
  | 'ignore_cascade_delete'
  | 'block_missing_parent'

export type SyncOriginStatus = 'pending' | 'sent' | 'remote' | 'none'

export interface SyncParentChildRecord {
  exists: boolean
  alive: boolean
  timestamp: string | null
  cascade?: boolean
  origin?: SyncOriginStatus
  contentAvailable?: boolean
}

export interface SyncParentChildInput {
  event: SyncParentChildEvent
  incomingTimestamp: string
  incomingCascade?: boolean
  local?: SyncParentChildRecord | null
  parent?: SyncParentChildRecord | null
  // Para parent_delete: mayor timestamp de hijo vivo editado después del borrado.
  childCorrectionTimestamp?: string | null
  // Para hijo con padre borrado: si este teléfono todavía conserva el contenido del padre.
  parentContentAvailable?: boolean
}

const newer = (left: string | null | undefined, right: string | null | undefined): boolean =>
  typeof left === 'string' && typeof right === 'string' && compareSyncTimestamps(left, right) > 0

const atLeast = (left: string | null | undefined, right: string | null | undefined): boolean =>
  typeof left === 'string' && typeof right === 'string' && compareSyncTimestamps(left, right) >= 0

const decideSameRecord = (
  local: SyncParentChildRecord | null | undefined,
  incomingTimestamp: string,
  incomingDeleted: boolean,
): 'apply' | 'keep_local' => {
  if (!local || !local.exists) return 'apply'
  // `sent` ya fue aceptado por el servidor: no cuenta como cambio local vivo.
  const live = local.origin === 'pending'
  if (!live) return 'apply'
  if (!local.timestamp) return 'apply'
  const cmp = compareSyncTimestamps(local.timestamp, incomingTimestamp)
  if (cmp > 0) return 'keep_local'
  if (cmp < 0) return 'apply'
  // Empate: gana el borrado; si no decide el borrado, gana el remoto.
  if (local.alive && !incomingDeleted) return 'apply'
  if (!local.alive && incomingDeleted) return 'apply'
  return 'apply'
}

// Tabla de decisión completa (ver diseño §4.4, «Regla padre→hijo»):
// 1. Evento sobre el padre borrado:
//    - outbox local vivo más nuevo -> keep_local.
//    - algún hijo vivo con timestamp estrictamente mayor -> keep_parent_and_revive
//      (si hay contenido local) o remember_child_until_parent si no.
//    - resto -> apply_delete_cascade (recuerda hijos caídos).
// 2. Evento sobre el padre vivo: si gana el remoto según outbox viva, restaura
//    los hijos caídos en cascada cuyo borrado sea estrictamente anterior; los
//    borrados por separado no vuelven.
// 3. Hijo vivo:
//    - padre ausente -> block_missing_parent.
//    - padre vivo -> apply_remote.
//    - padre borrado y el hijo es estrictamente más nuevo -> revive al padre y
//      a los hijos que cayeron con él si hay contenido del padre; si no, lo
//      recuerda hasta que el padre vuelva (nunca inventa un padre vacío).
//    - padre borrado y el hijo es igual o más viejo -> remember_child_until_parent
//      (cayó con el padre y vuelve si el padre vuelve).
// 4. Hijo borrado:
//    - borrado en cascada con padre vivo estrictamente más nuevo -> ignore_cascade_delete
//      (el hijo sigue vivo y se revive con el padre).
//    - cascada con padre ausente/borrado o más viejo -> apply_delete_cascade.
//    - borrado explícito -> apply_remote si gana contra la outbox viva; si no, keep_local.
export const decideParentChild = (input: SyncParentChildInput): SyncParentChildAction => {
  const { event, incomingTimestamp, local, parent } = input
  const localAlive = Boolean(local?.exists && local.alive)
  const parentAlive = Boolean(parent?.exists && parent.alive)
  const parentDeleted = Boolean(parent?.exists && !parent.alive)

  if (event === 'parent_delete') {
    if (decideSameRecord(local, incomingTimestamp, true) === 'keep_local') return 'keep_local'
    if (newer(input.childCorrectionTimestamp, incomingTimestamp)) {
      if (localAlive && local?.contentAvailable !== false) return 'keep_parent_and_revive'
      return 'remember_child_until_parent'
    }
    return 'apply_delete_cascade'
  }

  if (event === 'parent_alive') {
    if (decideSameRecord(local, incomingTimestamp, false) === 'keep_local') return 'keep_local'
    if (local && !local.alive && local.exists && local.cascade === false) {
      // Un padre borrado por el usuario revive por una edición remota más nueva.
      return newer(incomingTimestamp, local.timestamp) ? 'apply_remote' : 'keep_local'
    }
    return 'apply_remote'
  }

  if (event === 'child_alive') {
    if (decideSameRecord(local, incomingTimestamp, false) === 'keep_local') return 'keep_local'
    if (!parent || !parent.exists) return 'block_missing_parent'
    if (parentAlive) {
      if (!newer(incomingTimestamp, parent.timestamp)) return 'apply_remote'
      return 'apply_remote'
    }
    if (parentDeleted) {
      if (!newer(incomingTimestamp, parent.timestamp)) return 'remember_child_until_parent'
      if (input.parentContentAvailable ?? parent.contentAvailable) {
        return 'revive_parent_and_children'
      }
      return 'remember_child_until_parent'
    }
    return 'block_missing_parent'
  }

  // child_delete
  if (decideSameRecord(local, incomingTimestamp, true) === 'keep_local') return 'keep_local'
  if (input.incomingCascade) {
    // La cascada es derivada del borrado del padre: si el padre está vivo, no
    // borra al hijo; el borrado posterior del padre trae su propio tombstone.
    if (parentAlive) {
      return localAlive ? 'revive_child_with_parent' : 'ignore_cascade_delete'
    }
    return 'apply_delete_cascade'
  }
  if (parentAlive || parentDeleted || !parent) return 'apply_remote'
  return 'apply_remote'
}

// Utilidad de la tabla: un borrado en cascada nunca se aplica si el padre está
// vivo con una marca estrictamente posterior (empate: gana el borrado).
export const shouldIgnoreCascadeDelete = (
  parent: SyncParentChildRecord | null | undefined,
  tombstoneTimestamp: string,
): boolean =>
  Boolean(parent?.exists && parent.alive && newer(parent.timestamp, tombstoneTimestamp))

export const childEditCountsAsParentEdit = (
  parent: SyncParentChildRecord | null | undefined,
  childTimestamp: string,
): boolean =>
  Boolean(
    parent?.exists &&
      !parent.alive &&
      parent.timestamp &&
      newer(childTimestamp, parent.timestamp),
  )

export const explicitChildDeleteSurvivesParentRevival = (
  child: SyncParentChildRecord | null | undefined,
): boolean => Boolean(child?.exists && !child.alive && child.cascade === false)

export const timestampsTie = (a: string | null | undefined, b: string | null | undefined): boolean =>
  typeof a === 'string' && typeof b === 'string' && atLeast(a, b) && atLeast(b, a)
