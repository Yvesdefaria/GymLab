// F150 U7 T4b (L9): horas de sync (microsegundos del servidor) — parseo, comparación
// numérica, igualdad por instante y forma canónica UTC con Z. Módulo liviano para que
// la UI/migraciones puedan ordenar sin arrastrar domain/sync.
const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/i

// Timestamp de Postgres (timestamptz, microsegundos) a microsegundos desde epoch.
// Devuelve null si no es una fecha ISO válida.
export const parseSyncTimestampMicros = (value: unknown): number | null => {
  if (typeof value !== 'string') return null
  const match = ISO_RE.exec(value.trim())
  if (!match) return null
  const [, y, mo, d, h, mi, s, frac = '', zone = 'Z'] = match
  const year = Number(y)
  const month = Number(mo)
  const day = Number(d)
  const hour = Number(h)
  const minute = Number(mi)
  const second = Number(s)
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 60) {
    return null
  }
  const baseMs = Date.UTC(year, month - 1, day, hour, minute, Math.min(second, 59))
  if (!Number.isFinite(baseMs)) return null
  const date = new Date(baseMs)
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  const micros = Number((frac + '000000').slice(0, 6)) || 0
  let offsetMinutes = 0
  if (zone !== 'Z' && zone !== 'z') {
    const sign = zone.startsWith('-') ? -1 : 1
    const digits = zone.slice(1).replace(':', '')
    const zh = Number(digits.slice(0, 2))
    const zm = digits.length > 2 ? Number(digits.slice(2, 4)) : 0
    if (zh > 23 || zm > 59) {
      return null
    }
    offsetMinutes = sign * (zh * 60 + zm)
  }
  return baseMs * 1000 + micros - offsetMinutes * 60 * 1_000_000
}

export const compareSyncTimestamps = (a: string, b: string): number => {
  const left = parseSyncTimestampMicros(a)
  const right = parseSyncTimestampMicros(b)
  if (left === null || right === null) return 0
  return left === right ? 0 : left < right ? -1 : 1
}

const padDigits = (value: number, width: number): string => String(value).padStart(width, '0')

// F150 U7 T4b (L9): una sola escritura canónica para una hora: UTC con `Z`, milisegundos
// cuando no hay más precisión (igual que `toISOString()` local) y hasta microsegundos
// significativos cuando el servidor los trae. Así el texto puede compararse y usarse
// como clave sin depender de si vino de Postgres (`+00:00`, micros) o del teléfono (`Z`).
export const normalizeSyncTimestamp = (value: string): string => {
  const micros = parseSyncTimestampMicros(value)
  if (micros === null) return value
  const wholeSec = Math.floor(micros / 1_000_000)
  const frac = micros - wholeSec * 1_000_000
  const base = new Date(wholeSec * 1000).toISOString()
  const six = padDigits(frac, 6).replace(/0+$/, '')
  const digits = six.length === 0 ? '000' : six.length < 3 ? six.padEnd(3, '0') : six
  return base.replace(/\.000Z$/, `.${digits}Z`)
}

// Igualdad por instante (no por texto): dos escrituras de la misma hora son iguales.
export const syncTimestampsEqual = (a: string, b: string): boolean => {
  const left = parseSyncTimestampMicros(a)
  const right = parseSyncTimestampMicros(b)
  if (left !== null && right !== null) return left === right
  return a === b
}

export const syncOptionalTimestampsEqual = (
  a: string | null | undefined,
  b: string | null | undefined,
): boolean => {
  if (a === null || a === undefined || b === null || b === undefined) {
    return (a ?? null) === (b ?? null)
  }
  return syncTimestampsEqual(a, b)
}

// Orden con horas ausentes/vacías: la ausente es la más antigua.
export const compareOptionalSyncTimestamps = (
  a: string | null | undefined,
  b: string | null | undefined,
): number => {
  const emptyA = a === null || a === undefined || a === ''
  const emptyB = b === null || b === undefined || b === ''
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? -1 : 1
  const left = parseSyncTimestampMicros(a)
  const right = parseSyncTimestampMicros(b)
  if (left === null || right === null) {
    // Fechas sin hora (p. ej. `YYYY-MM-DD` en datos viejos): orden textual.
    return (a as string) < (b as string) ? -1 : (a as string) > (b as string) ? 1 : 0
  }
  return left === right ? 0 : left < right ? -1 : 1
}

// Copia de `data` con `updatedAt` canónico (si trae una hora válida).
export const normalizeSyncPullData = (
  data: Record<string, unknown>,
): Record<string, unknown> => {
  const rawUpdatedAt = data.updatedAt
  if (typeof rawUpdatedAt !== 'string') return data
  const normalized = normalizeSyncTimestamp(rawUpdatedAt)
  return normalized === rawUpdatedAt ? data : { ...data, updatedAt: normalized }
}

