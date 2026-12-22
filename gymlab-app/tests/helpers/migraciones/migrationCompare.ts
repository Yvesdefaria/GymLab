// Utilidades de comparación para tests de migraciones: normalizan Blob (contenido real)
// y ordenan filas por clave primaria para comparar sin depender del orden de lectura.
import type Dexie from 'dexie'

export type Row = Record<string, unknown>

export const normalizeValue = async (value: unknown): Promise<unknown> => {
  if (value instanceof Blob) {
    const bytes = Array.from(new Uint8Array(await value.arrayBuffer()))
    return { __blob: { type: value.type, size: value.size, bytes } }
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => normalizeValue(item)))
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = await normalizeValue(item)
    }
    return out
  }
  return value
}

export const normalizeRow = async (row: Row): Promise<Row> => (await normalizeValue(row)) as Row

export const normalizeRows = async (rows: readonly Row[]): Promise<Row[]> =>
  Promise.all(rows.map((row) => normalizeRow(row)))

export const primaryKeyOf = (table: string, row: Row): string | number => {
  if (table === 'meta') return row.key as string
  if (table === 'exerciseAlias') return row.from as number
  if (table === 'exerciseNotes') return row.exerciseId as number
  return (row.id ?? row.exerciseId ?? row.key ?? row.from) as string | number
}

const compareKeys = (a: string | number, b: string | number): number => {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b))
}

export const canonicalRows = async (table: string, rows: readonly Row[]): Promise<Row[]> => {
  const normalized = await normalizeRows(rows)
  return normalized.sort((a, b) =>
    compareKeys(primaryKeyOf(table, a), primaryKeyOf(table, b)),
  )
}

export const readAllTables = async (database: Dexie): Promise<Record<string, Row[]>> => {
  const out: Record<string, Row[]> = {}
  for (const table of database.tables) {
    out[table.name] = (await table.toArray()) as Row[]
  }
  return out
}

export const canonicalTableMap = async (
  tables: Record<string, Row[]>,
): Promise<Record<string, Row[]>> => {
  const out: Record<string, Row[]> = {}
  for (const table of Object.keys(tables).sort()) {
    out[table] = await canonicalRows(table, tables[table] ?? [])
  }
  return out
}

export const canonicalDatabase = async (
  database: Dexie,
): Promise<Record<string, Row[]>> => canonicalTableMap(await readAllTables(database))

export const keyedRows = (table: string, rows: readonly Row[]): Map<string | number, Row> => {
  const map = new Map<string | number, Row>()
  for (const row of rows) {
    const key = primaryKeyOf(table, row)
    if (map.has(key)) throw new Error(`clave duplicada en fixture ${table}: ${String(key)}`)
    map.set(key, row)
  }
  return map
}
