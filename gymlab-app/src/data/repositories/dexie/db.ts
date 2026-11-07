// Composición de la base IndexedDB (F144.7): schema + migraciones + hooks de sync.
// Los consumidores siguen importando `db` y `SEED_VERSION` desde acá.
import { createDb, SEED_VERSION } from './schema'
import { applyMigrations } from './migrations'
import { installSyncHooks } from './syncHooks'

const db = createDb()
applyMigrations(db)
installSyncHooks(db)

export { db, SEED_VERSION }
