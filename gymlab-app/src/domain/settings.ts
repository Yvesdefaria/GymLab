// Tipos y valores por defecto de la configuración de la app, más utilidades de conversión de unidades (kg/lb).
import type { AppLanguage } from '@/contracts/language'
import { META_KEYS } from './metaKeys'
import type { PlateInventory } from './calculators/plates'
import type { TimeFormat } from '@/contracts/time'

export type Units = 'kg' | 'lb'

export type PreloadWeightMode = 'exact' | 'plus_kg' | 'plus_pct'

export interface AppSettings {
  language: AppLanguage
  units: Units
  measurementSystem: 'metric' | 'imperial'

  preloadLast: boolean
  preloadSetCount: number
  preloadWeightMode: PreloadWeightMode
  preloadWeightValue: number

  autoStartRest: boolean
  restSound: boolean
  restVibrate: boolean
  // Formato de todos los timers (F96, D1). Por defecto 'seconds' preserva la
  // salida histórica del descanso; 'mm:ss' la cambia en descanso, ronda y calentamiento.
  timerFormat: TimeFormat
  keepScreenAwake: boolean
  confirmLeaveSession: boolean

  showRpe: boolean
  showRir: boolean
  warmupSets: boolean
  warmupPercents: number[]

  showLoadSuggestion: boolean
  loadProgressionPct: number

  undoDurationSec: number
  showInstallPrompt: boolean
  homeShowTodayFocus: boolean
  showWeightHint: boolean
  showSectionTips: boolean

  // Notificaciones locales del sistema (recordatorios)
  notificationsEnabled: boolean
  trainingReminderHour: number
  trainingReminderMinute: number
  streakReminder: boolean
  inactivityReminder: boolean

  // Envío de datos pseudónimos de uso (Sentry + PostHog). Por defecto OFF; OFF silencia todo envío.
  telemetry: boolean

  // Inventario de discos (F155.6): pares por medida en kg. Ausente = sin inventario
  // (el faltante se muestra en la unidad activa). Presente (aunque sea {}) = modo discos.
  plateInventory?: PlateInventory
  // Inventario de discos en libras (F160/S1): independiente del de kg; ausente en
  // instalaciones y copias viejas (se restaura sin error y arranca sin inventario lb).
  plateInventoryLb?: PlateInventory
}

// Valores por defecto aplicados la primera vez que se abre la app.
// El default del producto es inglés: una instalación nueva arranca en EN y la
// preferencia guardada (onboarding/Ajustes) siempre gana sobre este valor.
export const DEFAULT_SETTINGS: AppSettings = {
  language: 'en',
  units: 'kg',
  measurementSystem: 'metric',

  preloadLast: true,
  preloadSetCount: 0,
  preloadWeightMode: 'exact',
  preloadWeightValue: 0,

  autoStartRest: true,
  restSound: true,
  restVibrate: false,
  timerFormat: 'seconds',
  keepScreenAwake: false,
  confirmLeaveSession: true,

  showRpe: false,
  showRir: false,
  warmupSets: false,
  warmupPercents: [50, 70, 90],

  showLoadSuggestion: true,
  loadProgressionPct: 2.5,

  undoDurationSec: 5,
  showInstallPrompt: true,
  homeShowTodayFocus: true,
  showWeightHint: false,
  showSectionTips: true,

  notificationsEnabled: false,
  trainingReminderHour: 18,
  trainingReminderMinute: 0,
  streakReminder: true,
  inactivityReminder: true,

  telemetry: false,
}

export const SETTINGS_META_KEY = META_KEYS.settings

// Convierte un peso interno en kg a la unidad mostrada al usuario.
export const applyUnits = (kg: number, units: Units): number =>
  units === 'lb' ? kg * 2.20462 : kg

export const formatUnits = (units: Units): string => (units === 'lb' ? 'lb' : 'kg')

// Formatea un peso para mostrarlo redondeado a 1 decimal con su unidad.
export const formatWeight = (kg: number, units: Units): string =>
  `${Math.round(applyUnits(kg, units) * 10) / 10} ${formatUnits(units)}`

// Convierte un valor introducido por el usuario (en su unidad) a kg internos.
export const parseWeightToKg = (value: number, units: Units): number =>
  units === 'lb' ? value / 2.20462 : value

// Número para un input de peso al rehidratar/mostrar un kg guardado: en kg no cambia
// (paridad S1) y en lb limpia el ruido binario del ida y vuelta (135 lb -> 135).
export const toDisplayWeight = (kg: number, units: Units): number => {
  if (units === 'kg' || !Number.isFinite(kg)) return kg
  return Number(applyUnits(kg, units).toPrecision(12))
}

// Cambia un valor de input al cambiar de unidad sin dejarlo con la etiqueta vieja;
// redondeo de 1 decimal como en onboarding para no arrastrar decimales de conversión.
export const convertWeightInput = (
  value: number | undefined,
  from: Units,
  to: Units,
): number | undefined => {
  if (value === undefined || from === to) return value
  const converted = toDisplayWeight(parseWeightToKg(value, from), to)
  return Math.round(converted * 10) / 10
}
