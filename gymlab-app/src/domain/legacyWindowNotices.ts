// F148.7 (Q3/Q11): ventanas emergentes aprobadas de la ventana legacy. La cadencia es
// pura: días 1, 60, 80, 87 y 90 mientras está abierta, y el día 91 una sola vez al
// entrar en solo lectura. El registro de vistas es local y se guarda like-lista.
import type { LegacyWindowState } from './legacyWindow'

export const LEGACY_POPUP_DAYS = [1, 60, 80, 87, 90] as const

export type LegacyPopupId =
  | 'day1'
  | 'day60'
  | 'day80'
  | 'day87'
  | 'day90'
  | 'readOnlyDay91'

const BY_DAY: Readonly<Record<number, LegacyPopupId>> = {
  1: 'day1',
  60: 'day60',
  80: 'day80',
  87: 'day87',
  90: 'day90',
}

const POPUP_IDS: readonly LegacyPopupId[] = [
  'day1',
  'day60',
  'day80',
  'day87',
  'day90',
  'readOnlyDay91',
]

export const legacyPopupForWindow = (state: LegacyWindowState): LegacyPopupId | null => {
  if (state.phase === 'readOnly') return state.day === 91 ? 'readOnlyDay91' : null
  if (state.phase !== 'open' || state.day === null) return null
  return BY_DAY[state.day] ?? null
}

const isPopupId = (value: unknown): value is LegacyPopupId =>
  typeof value === 'string' && (POPUP_IDS as readonly string[]).includes(value)

export const parseSeenLegacyPopups = (raw: string | null): LegacyPopupId[] => {
  if (raw === null) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const seen: LegacyPopupId[] = []
    for (const item of parsed) {
      if (isPopupId(item) && !seen.includes(item)) seen.push(item)
    }
    return seen
  } catch {
    return []
  }
}

export const markLegacyPopupSeen = (
  seen: readonly LegacyPopupId[],
  id: LegacyPopupId,
): LegacyPopupId[] => (seen.includes(id) ? [...seen] : [...seen, id])
