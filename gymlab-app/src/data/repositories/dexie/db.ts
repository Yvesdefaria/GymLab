// Composición de la base IndexedDB (F144.7): schema + migraciones + hooks de sync.
// Los consumidores siguen importando `db` y `SEED_VERSION` desde acá.
import { createDb, SEED_VERSION } from './schema'
import { applyMigrations } from './migrations'
import { installSyncHooks } from './syncHooks'
import { readActiveAccountId } from '@/data/activeAccount'
import { dbNameFor } from '@/domain/accountDb'

// F148.4 (C1): una base por cuenta, decidida una sola vez al arrancar. Sin cuenta activa
// es 'GymLabDB', como siempre. Cambiar de cuenta recarga la app (nunca en caliente).
const db = createDb(dbNameFor(readActiveAccountId()))
applyMigrations(db)
installSyncHooks(db)

export { db, SEED_VERSION }
