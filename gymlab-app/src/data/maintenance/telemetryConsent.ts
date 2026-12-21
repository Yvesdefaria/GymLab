// El consentimiento de telemetría es una decisión actual del usuario, no un dato
// portable: un backup no debe otorgarlo (ni revocarlo). Se lee el valor vigente
// antes de que el archivo reemplace `meta` y se vuelve a fijar en las filas.
import { SETTINGS_META_KEY } from '@/domain/settings'

type MetaRow = { key?: unknown; value?: unknown }

export const parseTelemetryConsent = (row: MetaRow | undefined): boolean => {
  if (!row || typeof row.value !== 'string') return false
  try {
    const parsed: unknown = JSON.parse(row.value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false
    return (parsed as { telemetry?: unknown }).telemetry === true
  } catch {
    return false
  }
}

export const pinTelemetryConsent = (rows: unknown[], consent: boolean): unknown[] =>
  rows.map((row) => {
    if (!row || typeof row !== 'object') return row
    const record = row as Record<string, unknown>
    if (record.key !== SETTINGS_META_KEY || typeof record.value !== 'string') return row
    let stored: unknown
    try {
      stored = JSON.parse(record.value)
    } catch {
      return row
    }
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return row
    return {
      ...record,
      value: JSON.stringify({ ...(stored as Record<string, unknown>), telemetry: consent }),
    }
  })
