// F150 U7 T3a (S13): los cuatro contadores de logros son datos de la cuenta.
// Regla de unión (pura): base nueva = total unido − max(avance del teléfono,
// avance de la cuenta), por logro acumulativo y por ejercicio en prBase; las
// fechas de activación, la más reciente; los valores inválidos no contaminan.
import { META_KEYS } from './metaKeys'
import { readMeasure, deriveAchievementStatsCore, deriveAchievementStatsSteps, type AchievementStats } from './achievementProgress'
import { REPEAT_POLICIES } from './achievementClaims'
import { peakWeightByExercise } from './achievementCycleStats'
import { calcStreak } from './streak'
import { localDateOf } from './dates'
import type {
  BodyWeightEntry,
  DailyStepsEntry,
  MealEntry,
  Workout,
  WorkoutSet,
} from './types'

export const ACHIEVEMENT_COUNTER_META_KEYS = [
  META_KEYS.achievementClaimsActivatedAt,
  META_KEYS.achievementCumulativeBase,
  META_KEYS.achievementPolicyActivation,
  META_KEYS.achievementPrBase,
] as const

export type AchievementCounterMetaKey = (typeof ACHIEVEMENT_COUNTER_META_KEYS)[number]

export const isAchievementCounterMetaKey = (key: string): key is AchievementCounterMetaKey =>
  (ACHIEVEMENT_COUNTER_META_KEYS as readonly string[]).includes(key)

export const isAchievementCounterMapKey = (key: string): boolean =>
  key === META_KEYS.achievementCumulativeBase ||
  key === META_KEYS.achievementPrBase ||
  key === META_KEYS.achievementPolicyActivation

export interface AchievementCounterValues {
  claimsActivatedAt?: unknown
  cumulativeBase?: unknown
  policyActivation?: unknown
  prBase?: unknown
}

export interface AchievementCounterMeasures {
  stats: AchievementStats
  peaks: Record<string, number>
}

export interface AchievementCounterMergeInput {
  phone: AchievementCounterValues
  account: AchievementCounterValues
  phoneMeasures: AchievementCounterMeasures
  accountMeasures: AchievementCounterMeasures
  unionMeasures: AchievementCounterMeasures
}

export interface AchievementCounterMergeResult {
  claimsActivatedAt?: string
  cumulativeBase?: Record<string, number>
  policyActivation?: Record<string, string>
  prBase?: Record<string, number>
}

type Row = Record<string, unknown>

export interface AchievementHistoryRows {
  workouts: Row[]
  workoutSets: Row[]
  dailySteps: Row[]
  mealEntries: Row[]
  bodyWeight: Row[]
  progressPhotos: Row[]
}

export type PartialAchievementHistory = Partial<AchievementHistoryRows>

export const emptyAchievementHistory = (): AchievementHistoryRows => ({
  workouts: [],
  workoutSets: [],
  dailySteps: [],
  mealEntries: [],
  bodyWeight: [],
  progressPhotos: [],
})

export const parseCounterValue = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return raw
  const trimmed = raw.trim()
  if (trimmed === '') return raw
  try {
    return JSON.parse(trimmed)
  } catch {
    return raw
  }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined

const stampOfRow = (row: Row): string =>
  str(row.updatedAt) ?? str(row.createdAt) ?? str(row.localDate) ?? str(row.startedAt) ?? ''

const rowKeyOf = (table: keyof AchievementHistoryRows, row: Row): string => {
  if (table === 'dailySteps' || table === 'bodyWeight') {
    return str(row.localDate) ?? `id:${String(row.id)}`
  }
  if (table === 'progressPhotos') {
    return `${str(row.localDate) ?? ''}|${str(row.createdAt) ?? String(row.id)}`
  }
  return str(row.uid) ?? `id:${String(row.id)}`
}

const mergeHistoryRows = (phone: Row[], account: Row[], table: keyof AchievementHistoryRows): Row[] => {
  const byKey = new Map<string, Row>()
  for (const row of phone) {
    const key = rowKeyOf(table, row)
    if (!byKey.has(key)) byKey.set(key, row)
  }
  for (const row of account) {
    const key = rowKeyOf(table, row)
    const existing = byKey.get(key)
    if (!existing || stampOfRow(row) >= stampOfRow(existing)) byKey.set(key, row)
  }
  return [...byKey.values()]
}

export const unionAchievementHistory = (
  phone: PartialAchievementHistory,
  account: PartialAchievementHistory,
): AchievementHistoryRows => {
  const tables: (keyof AchievementHistoryRows)[] = [
    'workouts',
    'workoutSets',
    'dailySteps',
    'mealEntries',
    'bodyWeight',
    'progressPhotos',
  ]
  const union = emptyAchievementHistory()
  for (const table of tables) {
    union[table] = mergeHistoryRows(phone[table] ?? [], account[table] ?? [], table)
  }
  return union
}

export const counterMeasuresFromHistory = (
  history: PartialAchievementHistory,
  now: Date = new Date(),
): AchievementCounterMeasures => {
  const workouts = (history.workouts ?? []) as unknown as Workout[]
  const completedSets = ((history.workoutSets ?? []) as unknown as WorkoutSet[]).filter(
    (set) => set.completed === true,
  )
  const stepDays = (history.dailySteps ?? []) as unknown as DailyStepsEntry[]
  const meals = (history.mealEntries ?? []) as unknown as MealEntry[]
  const bodyWeights = (history.bodyWeight ?? []) as unknown as BodyWeightEntry[]
  const photoCount = (history.progressPhotos ?? []).length
  const exerciseCategories = new Map()
  const streak = calcStreak(workouts.map((workout) => localDateOf(workout)))
  const prs = [] as never
  const core = deriveAchievementStatsCore({
    workouts,
    prs,
    completedSets,
    exerciseCategories,
    guideCount: 0,
    streak,
    now,
    meals,
    bodyWeights,
    photoCount,
  })
  const steps = deriveAchievementStatsSteps({
    workouts,
    prs,
    completedSets,
    stepDays,
    exerciseCategories,
  })
  const peaksMap = peakWeightByExercise(completedSets)
  const peaks: Record<string, number> = {}
  for (const [exerciseId, kg] of peaksMap) peaks[String(exerciseId)] = kg
  return { stats: { ...core, ...steps }, peaks }
}

const validNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0

const numberMap = (raw: unknown): Map<string, number> => {
  const parsed = parseCounterValue(raw)
  const out = new Map<string, number>()
  if (!isPlainObject(parsed)) return out
  for (const [key, value] of Object.entries(parsed)) {
    if (validNumber(value)) out.set(key, value)
  }
  return out
}

const isValidLocalDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year === undefined || month === undefined || day === undefined) return false
  if (year < 1900 || year > 2999 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  )
}

const activationDate = (raw: unknown): string | undefined => {
  const parsed = parseCounterValue(raw)
  if (isValidLocalDate(parsed)) return parsed
  if (typeof parsed === 'string') {
    const ms = Date.parse(parsed)
    if (Number.isFinite(ms) && /^\d{4}-\d{2}-\d{2}T/.test(parsed)) return parsed
  }
  return undefined
}

const dateMap = (raw: unknown): Map<string, string> => {
  const parsed = parseCounterValue(raw)
  const out = new Map<string, string>()
  if (!isPlainObject(parsed)) return out
  for (const [key, value] of Object.entries(parsed)) {
    const date = activationDate(value)
    if (date !== undefined) out.set(key, date)
  }
  return out
}

const compareDates = (a: string, b: string): number => {
  const am = isValidLocalDate(a) ? Date.parse(`${a}T00:00:00.000Z`) : Date.parse(a)
  const bm = isValidLocalDate(b) ? Date.parse(`${b}T00:00:00.000Z`) : Date.parse(b)
  if (Number.isFinite(am) && Number.isFinite(bm) && am !== bm) return am < bm ? -1 : 1
  return a === b ? 0 : a < b ? -1 : 1
}

const clampBase = (candidate: number, total: number): number => {
  if (!Number.isFinite(candidate)) return 0
  const upper = Number.isFinite(total) && total >= 0 ? total : 0
  return Math.min(upper, Math.max(0, candidate))
}

const mergeCumulativeBase = (
  phoneRaw: unknown,
  accountRaw: unknown,
  phoneMeasures: AchievementCounterMeasures,
  accountMeasures: AchievementCounterMeasures,
  unionMeasures: AchievementCounterMeasures,
): Record<string, number> | undefined => {
  const phone = numberMap(phoneRaw)
  const account = numberMap(accountRaw)
  const keys = new Set([...phone.keys(), ...account.keys()])
  if (keys.size === 0) return undefined
  const out: Record<string, number> = {}
  for (const achievementId of [...keys].sort()) {
    const policy = REPEAT_POLICIES[achievementId]
    if (!policy || policy.kind !== 'cumulative') continue
    const unionTotal = readMeasure(policy.measure, unionMeasures.stats)
    const phoneTotal = readMeasure(policy.measure, phoneMeasures.stats)
    const accountTotal = readMeasure(policy.measure, accountMeasures.stats)
    const phoneBase = phone.get(achievementId)
    const accountBase = account.get(achievementId)
    const phoneAdvance =
      phoneBase !== undefined && Number.isFinite(phoneTotal)
        ? Math.max(0, phoneTotal - phoneBase)
        : 0
    const accountAdvance =
      accountBase !== undefined && Number.isFinite(accountTotal)
        ? Math.max(0, accountTotal - accountBase)
        : 0
    out[achievementId] = clampBase(
      unionTotal - Math.max(phoneAdvance, accountAdvance),
      unionTotal,
    )
  }
  return Object.keys(out).length > 0 ? out : undefined
}

const mergePrBase = (
  phoneRaw: unknown,
  accountRaw: unknown,
  phoneMeasures: AchievementCounterMeasures,
  accountMeasures: AchievementCounterMeasures,
  unionMeasures: AchievementCounterMeasures,
): Record<string, number> | undefined => {
  const phone = numberMap(phoneRaw)
  const account = numberMap(accountRaw)
  const keys = new Set([...phone.keys(), ...account.keys()])
  if (keys.size === 0) return undefined
  const out: Record<string, number> = {}
  for (const exerciseId of [...keys].sort()) {
    const phoneBase = phone.get(exerciseId)
    const accountBase = account.get(exerciseId)
    const phonePeak = phoneMeasures.peaks[exerciseId]
    const accountPeak = accountMeasures.peaks[exerciseId]
    const unionPeak =
      unionMeasures.peaks[exerciseId] ??
      (phonePeak !== undefined || accountPeak !== undefined
        ? Math.max(phonePeak ?? 0, accountPeak ?? 0)
        : undefined)
    if (unionPeak === undefined || !Number.isFinite(unionPeak)) {
      const preserved = accountBase ?? phoneBase
      if (preserved !== undefined) out[exerciseId] = preserved
      continue
    }
    const phoneAdvance =
      phoneBase !== undefined && phonePeak !== undefined
        ? Math.max(0, phonePeak - phoneBase)
        : 0
    const accountAdvance =
      accountBase !== undefined && accountPeak !== undefined
        ? Math.max(0, accountPeak - accountBase)
        : 0
    out[exerciseId] = clampBase(unionPeak - Math.max(phoneAdvance, accountAdvance), unionPeak)
  }
  return Object.keys(out).length > 0 ? out : undefined
}

const mergePolicyActivation = (
  phoneRaw: unknown,
  accountRaw: unknown,
): Record<string, string> | undefined => {
  const phone = dateMap(phoneRaw)
  const account = dateMap(accountRaw)
  const keys = new Set([...phone.keys(), ...account.keys()])
  if (keys.size === 0) return undefined
  const out: Record<string, string> = {}
  for (const achievementId of [...keys].sort()) {
    const phoneDate = phone.get(achievementId)
    const accountDate = account.get(achievementId)
    if (phoneDate === undefined) out[achievementId] = accountDate!
    else if (accountDate === undefined) out[achievementId] = phoneDate
    else out[achievementId] = compareDates(phoneDate, accountDate) >= 0 ? phoneDate : accountDate
  }
  return out
}

const mapToObject = <T>(map: Map<string, T>): Record<string, T> | undefined => {
  if (map.size === 0) return undefined
  const out: Record<string, T> = {}
  for (const key of [...map.keys()].sort()) out[key] = map.get(key)!
  return out
}

const hasCounterActivity = (measures: AchievementCounterMeasures): boolean => {
  if (Object.keys(measures.peaks).length > 0) return true
  return Object.values(measures.stats).some(
    (value) => typeof value === 'number' && Number.isFinite(value) && value > 0,
  )
}

const hasCounterValues = (values: AchievementCounterValues): boolean =>
  activationDate(values.claimsActivatedAt) !== undefined ||
  numberMap(values.cumulativeBase).size > 0 ||
  numberMap(values.prBase).size > 0 ||
  dateMap(values.policyActivation).size > 0

export const mergeAchievementCounters = (
  input: AchievementCounterMergeInput,
): AchievementCounterMergeResult => {
  const { phone, account, phoneMeasures, accountMeasures, unionMeasures } = input
  const result: AchievementCounterMergeResult = {}
  // S13: cuenta vacía: los contadores del teléfono pasan tal cual.
  if (!hasCounterActivity(accountMeasures) && !hasCounterValues(account)) {
    const phoneActivated = activationDate(phone.claimsActivatedAt)
    if (phoneActivated !== undefined) result.claimsActivatedAt = phoneActivated
    const cumulativeBase = mapToObject(numberMap(phone.cumulativeBase))
    if (cumulativeBase !== undefined) result.cumulativeBase = cumulativeBase
    const policyActivation = mapToObject(dateMap(phone.policyActivation))
    if (policyActivation !== undefined) result.policyActivation = policyActivation
    const prBase = mapToObject(numberMap(phone.prBase))
    if (prBase !== undefined) result.prBase = prBase
    return result
  }
  const phoneActivated = activationDate(phone.claimsActivatedAt)
  const accountActivated = activationDate(account.claimsActivatedAt)
  if (phoneActivated !== undefined || accountActivated !== undefined) {
    if (phoneActivated === undefined) result.claimsActivatedAt = accountActivated
    else if (accountActivated === undefined) result.claimsActivatedAt = phoneActivated
    else result.claimsActivatedAt =
      compareDates(phoneActivated, accountActivated) >= 0 ? phoneActivated : accountActivated
  }
  const cumulativeBase = mergeCumulativeBase(
    phone.cumulativeBase,
    account.cumulativeBase,
    phoneMeasures,
    accountMeasures,
    unionMeasures,
  )
  if (cumulativeBase !== undefined) result.cumulativeBase = cumulativeBase
  const policyActivation = mergePolicyActivation(phone.policyActivation, account.policyActivation)
  if (policyActivation !== undefined) result.policyActivation = policyActivation
  const prBase = mergePrBase(
    phone.prBase,
    account.prBase,
    phoneMeasures,
    accountMeasures,
    unionMeasures,
  )
  if (prBase !== undefined) result.prBase = prBase
  return result
}

// Conflicto ordinario de sync en una de las tres claves-mapa: une por id; si el
// mismo id existe en los dos lados, gana el lado preferido (el ganador C7).
export const mergeAchievementCounterObject = (
  key: string,
  localRaw: unknown,
  remoteRaw: unknown,
  prefer: 'local' | 'remote',
): Record<string, unknown> | undefined => {
  if (!isAchievementCounterMapKey(key)) return undefined
  const local = parseCounterValue(localRaw)
  const remote = parseCounterValue(remoteRaw)
  const localObj = isPlainObject(local) ? local : {}
  const remoteObj = isPlainObject(remote) ? remote : {}
  const primary = prefer === 'remote' ? remoteObj : localObj
  const secondary = prefer === 'remote' ? localObj : remoteObj
  const out: Record<string, unknown> = {}
  for (const id of [...new Set([...Object.keys(secondary), ...Object.keys(primary)])].sort()) {
    out[id] = Object.prototype.hasOwnProperty.call(primary, id) ? primary[id] : secondary[id]
  }
  return out
}
