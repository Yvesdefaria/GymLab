// Formato local compartido por la UI de wearables (fechas, horas y duraciones).
import type { AppLanguage } from '@/contracts/language'
import { formatDate } from '@/lib/intl'

export const capitalizeFirst = (value: string): string =>
  value.length === 0 ? value : `${value.charAt(0).toLocaleUpperCase()}${value.slice(1)}`

export const formatWeekday = (localDate: string, lang: AppLanguage): string =>
  capitalizeFirst(formatDate(`${localDate}T12:00:00`, lang, { weekday: 'long' }))

export const formatClock = (ms: number, lang: AppLanguage): string =>
  formatDate(new Date(ms), lang, { hour: '2-digit', minute: '2-digit' })

export const sessionMinutes = (startMs: number, endMs: number): number =>
  Math.max(0, Math.round((endMs - startMs) / 60_000))

export const sleepRangeParts = (
  startMs: number | null,
  endMs: number | null,
  lang: AppLanguage,
): { start: string; end: string } | null => {
  if (startMs === null || endMs === null) return null
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null
  return { start: formatClock(startMs, lang), end: formatClock(endMs, lang) }
}
