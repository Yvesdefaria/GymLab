// Propósito: Las allowlists locales (tablas + tipo de identidad y claves de meta sincronizadas) coinciden exactamente con las del servidor en supabase/migrations/*_sync_records.sql.
// Cubre: F150 U1/U2, diseño §7.3 · Ejecutar: npx vitest run tests/unit/data/cuenta/syncAllowlistParity.test.ts
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SYNCED_META_KEYS } from '@/domain/metaKeys'
import { SYNC_TABLE_IDENTITIES } from '@/domain/recordIdentity'

const MIGRATIONS_DIR = path.resolve(process.cwd(), '..', 'supabase', 'migrations')

const syncSql = (): string => {
  const files = readdirSync(MIGRATIONS_DIR).filter((name) => /_sync_records\.sql$/.test(name))
  if (files.length === 0) throw new Error(`No hay migración *_sync_records.sql en ${MIGRATIONS_DIR}`)
  return files.map((name) => readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8')).join('\n')
}

const serverTables = (sql: string): Array<{ table: string; kind: string }> => {
  const block = sql.match(
    /insert\s+into\s+public\.sync_tables\s*\(\s*name\s*,\s*identity_kind\s*\)\s*values([\s\S]*?);/i,
  )?.[1]
  if (!block) throw new Error('No se encontró el insert de public.sync_tables')
  return [...block.matchAll(/\(\s*'([^']+)'\s*,\s*'([^']+)'\s*\)/g)].map((match) => ({
    table: match[1],
    kind: match[2],
  }))
}

const serverMetaKeys = (sql: string): string[] => {
  const block = sql.match(
    /insert\s+into\s+public\.sync_meta_keys\s*\(\s*key\s*\)\s*values([\s\S]*?);/i,
  )?.[1]
  if (!block) throw new Error('No se encontró el insert de public.sync_meta_keys')
  return [...block.matchAll(/\(\s*'([^']+)'\s*\)/g)].map((match) => match[1])
}

describe('paridad de allowlists con el servidor', () => {
  it('sync_tables coincide exactamente con las tablas e identidades del dominio', () => {
    const sql = syncSql()
    const expected = SYNC_TABLE_IDENTITIES.map(({ table, kind }) => ({ table, kind })).sort((a, b) =>
      a.table.localeCompare(b.table),
    )
    expect(serverTables(sql).sort((a, b) => a.table.localeCompare(b.table))).toEqual(expected)
  })

  it('sync_meta_keys coincide exactamente con SYNCED_META_KEYS', () => {
    expect(serverMetaKeys(syncSql()).sort()).toEqual([...SYNCED_META_KEYS].sort())
  })
})
