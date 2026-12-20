// F148.5 (b): tablas que van a sincronizar con la cuenta (F150). Cada una lleva `uid` v7
// y `updatedAt` mantenidos por los hooks de sync. Fuera, por decisión: `progressPhotos`
// (el usuario: «Todo menos las fotos, por ahora»), las filas únicas por clave natural
// (`activeProgram`, `exerciseNotes`, `meta`; C3), el catálogo sembrado (C2), `prs` (se
// reconstruye) y lo social (función no activa).
// Fase 160 T5: las listas se derivan del registro único en domain/tableRegistry.
import {
  NEW_SYNCABLE_TABLES,
  ORIGINAL_SYNC_TABLES,
  SYNCABLE_TABLES,
  type SyncableTable,
} from './tableRegistry'

export { NEW_SYNCABLE_TABLES, ORIGINAL_SYNC_TABLES, SYNCABLE_TABLES, type SyncableTable }
