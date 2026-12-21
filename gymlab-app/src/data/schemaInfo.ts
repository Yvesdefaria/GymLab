// Versión de esquema y del seed para la capa de aplicación: app/ no importa
// la implementación Dexie directamente (07c H5).
import { db, SEED_VERSION } from '@/data/repositories/dexie/db'

export { SEED_VERSION }
export const SCHEMA_VERSION = db.verno
