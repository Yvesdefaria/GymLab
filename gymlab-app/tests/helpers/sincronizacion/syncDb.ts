// Base de cuenta real (v26) con hooks de sync instalados, para pruebas de F150 U3.
import { randomUUID } from 'node:crypto'
import Dexie from 'dexie'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { ANON_DB_NAME, dbNameFor } from '@/domain/accountDb'

const opened: GymLabDB[] = []

export const openDbWithHooks = async (name: string): Promise<GymLabDB> => {
  const database = createDb(name)
  applyMigrations(database)
  installSyncHooks(database)
  await database.open()
  opened.push(database)
  return database
}

export const openAccountDb = (): Promise<GymLabDB> =>
  openDbWithHooks(dbNameFor(randomUUID()))

export const openAnonDb = (): Promise<GymLabDB> => openDbWithHooks(ANON_DB_NAME)

export const closeOpened = async (): Promise<void> => {
  for (const database of opened.splice(0)) {
    if (database.isOpen()) database.close()
    await Dexie.delete(database.name)
  }
}

export const clearSyncState = async (database: GymLabDB): Promise<void> => {
  await database.table('syncOutbox').clear()
  await database.table('syncTombstones').clear()
}
