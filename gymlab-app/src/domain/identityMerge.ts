// Motor de identidad, Task 2 (docs/specs/2026-12-13-motor-identidad.md).
// Planificador puro: decide qué filas de una fuente (la base anónima o un backup con uid)
// entran en un destino sin duplicar, sin pisar registros ajenos y sin perder relaciones.
// Lo usan la adopción al iniciar sesión (148.6) y «añadir» al restaurar (F150.2 Q6).
//
// Reglas (C2, C3, Q4–Q6):
// - Cada registro se reconoce por su identidad estable, nunca por su id local:
//   `uid`; `localDate` en las tablas de una fila por día; `claimKey` en logros; clave
//   natural en singletons, notas de ejercicio y meta.
// - Mismo registro en ambos lados: gana el `updatedAt` más reciente; en empate, el destino.
//   Repetir la misma fuente no cambia nada (idempotente).
// - Las filas que entran reciben ids libres del destino y sus hijos se remapean.
// - El catálogo sembrado nunca se copia: las referencias a sus rutinas se resuelven por
//   `slug` + `dayIndex`; los ids de ejercicios del catálogo son estables y no cambian.
// - Una relación que no se puede remapear agrega un bloqueante: el aplicador no escribe nada.
//   Excepción: un entreno que ya apuntaba a una rutina propia borrada en la fuente queda sin
//   rutina (`null`), igual que en la app hoy; no se pierde nada que existiera.
// - Una rutina propia y sus días e ítems son una unidad (editarla los regenera): si gana la
//   del destino, los días viejos de la fuente no entran; si gana la de la fuente, sus días
//   reemplazan a los del destino (`deletes` + inserciones).
import { CUSTOM_ID_BASE } from './catalogRefs'
import { META_KEYS, PERIODIZATION_ACTIVE_UID_META_KEY, SYNCED_META_KEYS } from './metaKeys'
import {
  ACHIEVEMENT_COUNTER_META_KEYS,
  counterMeasuresFromHistory,
  mergeAchievementCounters,
  parseCounterValue,
  unionAchievementHistory,
  type AchievementCounterValues,
  type PartialAchievementHistory,
} from './achievementCounterMerge'
import { identityKindOf, recordIdentity } from './recordIdentity'
import { compareHeartRateQuality, sanitizeWorkoutHeartRateRow } from './heartRateQuality'
import {
  EXCLUDED_TABLES,
  MERGED_TABLES,
  type MergeHandlers,
  type MergedTableName,
} from './tableRegistry'

export { EXCLUDED_TABLES, MERGED_TABLES }

export type Row = Record<string, unknown>
export type TableRows = Partial<Record<string, Row[]>>

export interface MergeCounts {
  inserted: number
  replaced: number
  kept: number
}

export interface MergePlan {
  // Filas a escribir (bulkPut) en el destino, ya con su clave primaria del destino.
  writes: Record<string, Row[]>
  // Claves primarias a borrar en el destino ANTES de escribir (días e ítems de una rutina
  // cuya versión de la fuente ganó).
  deletes: Record<string, number[]>
  counts: Record<string, MergeCounts>
  // Entrenos que apuntaban a una rutina propia que ya no existía en la fuente.
  detached: number
  blockers: string[]
}

// Orden de proceso (padres antes que hijos), listas y políticas: domain/tableRegistry.
const SYNCED_META = new Set<string>(SYNCED_META_KEYS)
const ACHIEVEMENT_COUNTER_KEYS = new Set<string>(ACHIEVEMENT_COUNTER_META_KEYS)
// Rutinas propias, sus días e ítems usan ids desde CUSTOM_ID_BASE (routineRepo).
const CUSTOM_ID_TABLES = new Set(['routines', 'routineDays', 'routineItems'])

const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const stamp = (r: Row): string => str(r.updatedAt) ?? ''
// El destino gana los empates: la fuente solo reemplaza si es estrictamente más reciente.
const sourceWins = (src: Row, dst: Row, at: (r: Row) => string = stamp): boolean => at(src) > at(dst)
const label = (r: Row): string => str(r.uid) ?? `#${String(r.id)}`

// Si hay dos filas con la misma clave (archivo manipulado), queda la más reciente.
const newestBy = (rows: Row[], keyOf: (r: Row) => string | undefined, at: (r: Row) => string = stamp): Row[] => {
  const byKey = new Map<string, Row>()
  const loose: Row[] = []
  for (const r of rows) {
    const k = keyOf(r)
    if (k === undefined) {
      loose.push(r)
      continue
    }
    const prev = byKey.get(k)
    if (!prev || at(r) > at(prev)) byKey.set(k, r)
  }
  return [...byKey.values(), ...loose]
}

type IdMaps = Record<string, Map<number, number>>
type Outcome = keyof MergeCounts

interface Ctx {
  source: TableRows
  target: TableRows
  plan: MergePlan
  ids: IdMaps
  // Resultado por fila de la fuente (id de la fuente → inserted/replaced/kept).
  outcome: Record<string, Map<number, Outcome>>
  nextId: Record<string, number>
  seedRoutineIds: Set<number>
  seedDayIds: Set<number>
  // Estado compartido entre handlers del pipeline (rutinas y alimentos).
  replacedDays: Map<number, number>
  keptDays: Set<number>
  freshDays: Set<number>
  customFoodIdByKey: Map<unknown, unknown>
}

type MergeHandler = (ctx: Ctx) => void

const rowsOf = (t: TableRows, table: string): Row[] => t[table] ?? []

const allocId = (ctx: Ctx, table: string): number => {
  if (ctx.nextId[table] === undefined) {
    const used = rowsOf(ctx.target, table)
      .map((r) => num(r.id))
      .filter((n): n is number => n !== undefined)
    const floor = CUSTOM_ID_TABLES.has(table) ? CUSTOM_ID_BASE - 1 : 0
    ctx.nextId[table] = Math.max(floor, ...used) + 1
  }
  const id = ctx.nextId[table]
  ctx.nextId[table] = id + 1
  return id
}

const count = (ctx: Ctx, table: string, kind: keyof MergeCounts) => {
  ctx.plan.counts[table] ??= { inserted: 0, replaced: 0, kept: 0 }
  ctx.plan.counts[table][kind] += 1
}

const write = (ctx: Ctx, table: string, row: Row) => {
  ;(ctx.plan.writes[table] ??= []).push(row)
}

const record = (ctx: Ctx, table: string, from: unknown, kind: Outcome) => {
  count(ctx, table, kind)
  const n = num(from)
  if (n !== undefined) (ctx.outcome[table] ??= new Map()).set(n, kind)
}

const mapId = (ctx: Ctx, table: string, from: unknown, to: number) => {
  const n = num(from)
  if (n !== undefined) (ctx.ids[table] ??= new Map()).set(n, to)
}

// Resuelve el id de un padre ya procesado; undefined si la fuente no lo tenía.
const parentId = (ctx: Ctx, table: string, sourceId: unknown): number | undefined => {
  const n = num(sourceId)
  return n === undefined ? undefined : ctx.ids[table]?.get(n)
}

// Rutina y día del catálogo en el destino, por slug y dayIndex.
const resolveSeedRoutine = (ctx: Ctx, slug: string | undefined): number | undefined => {
  if (!slug) return undefined
  const found = rowsOf(ctx.target, 'routines').find((r) => r.slug === slug && !r.isCustom)
  return num(found?.id)
}
const resolveSeedDay = (ctx: Ctx, routineId: number, dayIndex: number | undefined): number | undefined => {
  if (dayIndex === undefined) return undefined
  return num(rowsOf(ctx.target, 'routineDays').find((d) => d.routineId === routineId && d.dayIndex === dayIndex)?.id)
}
const sourceRoutineSlug = (ctx: Ctx, routineId: number): string | undefined =>
  str(rowsOf(ctx.source, 'routines').find((r) => r.id === routineId)?.slug)
const sourceDayIndex = (ctx: Ctx, dayId: unknown): number | undefined =>
  num(rowsOf(ctx.source, 'routineDays').find((d) => d.id === dayId)?.dayIndex)

type Remap = (row: Row) => Row | string

// Rutina (y día) a los que apunta un entreno o el programa activo.
const remapRoutineRef = (ctx: Ctx, row: Row, withDay: boolean): Row | string => {
  const routineId = num(row.routineId)
  if (routineId === undefined) return row
  if (ctx.seedRoutineIds.has(routineId) || (routineId < CUSTOM_ID_BASE && str(row.routineSlug))) {
    const slug = str(row.routineSlug) ?? sourceRoutineSlug(ctx, routineId)
    const targetRoutine = resolveSeedRoutine(ctx, slug)
    if (targetRoutine === undefined) return `la rutina del catálogo ${slug ?? routineId} no existe en el destino`
    if (!withDay) return { ...row, routineId: targetRoutine }
    if (row.routineDayId === null || row.routineDayId === undefined) return { ...row, routineId: targetRoutine }
    const dayIndex = num(row.dayIndex) ?? sourceDayIndex(ctx, row.routineDayId)
    const targetDay = resolveSeedDay(ctx, targetRoutine, dayIndex)
    if (targetDay === undefined) return `el día ${dayIndex ?? String(row.routineDayId)} de ${slug ?? routineId} no existe en el destino`
    return { ...row, routineId: targetRoutine, routineDayId: targetDay }
  }
  const mapped = parentId(ctx, 'routines', routineId)
  if (mapped === undefined) {
    if (!withDay) return `falta routines ${routineId}`
    // Rutina propia ya borrada en la fuente: el entreno queda sin rutina, como en la app.
    ctx.plan.detached += 1
    return { ...row, routineId: null, routineDayId: null }
  }
  if (!withDay || row.routineDayId === null || row.routineDayId === undefined) return { ...row, routineId: mapped }
  const day = parentId(ctx, 'routineDays', row.routineDayId)
  return { ...row, routineId: mapped, routineDayId: day ?? null }
}

const requireParent =
  (ctx: Ctx, field: string, parentTable: string): Remap =>
  (row) => {
    const mapped = parentId(ctx, parentTable, row[field])
    return mapped === undefined ? `falta ${parentTable} ${String(row[field])}` : { ...row, [field]: mapped }
  }

// Referencia opcional a una fila del catálogo (insignia de clonado): los ids del seed se
// mantienen; si apunta a una fila propia se remapea o, sin pareja, se quita.
const optionalRef =
  (ctx: Ctx, field: string, table: string): Remap =>
  (row) => {
    const v = num(row[field])
    if (v === undefined || v < CUSTOM_ID_BASE) return row
    const mapped = parentId(ctx, table, v)
    if (mapped !== undefined) return { ...row, [field]: mapped }
    const { [field]: _dropped, ...rest } = row
    return rest
  }

const chain =
  (...steps: Remap[]): Remap =>
  (row) => {
    let current: Row = row
    for (const step of steps) {
      const next = step(current)
      if (typeof next === 'string') return next
      current = next
    }
    return current
  }

// Filas con uid (y, en tablas por día, también por localDate). `naturalKey` permite
// emparejar además filas seed por su identidad estable (p. ej. suplementos por nombre).
const mergeByUid = (
  ctx: Ctx,
  table: string,
  sourceRows: Row[],
  remap: Remap = (r) => r,
  naturalKey?: (r: Row) => string | undefined,
) => {
  const perDay = identityKindOf(table) === 'local_date'
  const targetRows = rowsOf(ctx.target, table)
  const byUid = new Map(targetRows.filter((r) => str(r.uid)).map((r) => [r.uid as string, r]))
  const byDay = perDay ? new Map(targetRows.filter((r) => str(r.localDate)).map((r) => [r.localDate as string, r])) : null
  const byNatural = new Map<string, Row>()
  if (naturalKey) {
    // Una fila del destino cuyo uid viene en la copia se empareja por uid; no se ofrece
    // también por identidad seed (evita que dos filas de la fuente reclamen la misma).
    const sourceUids = new Set(sourceRows.map((r) => str(r.uid)).filter(Boolean))
    for (const r of targetRows) {
      if (sourceUids.has(str(r.uid))) continue
      const key = naturalKey(r)
      if (key === undefined) continue
      const prev = byNatural.get(key)
      if (!prev || stamp(r) > stamp(prev)) byNatural.set(key, r)
    }
  }
  const claimed = new Set<number>()
  let rows = newestBy(sourceRows, (r) => str(r.uid))
  if (perDay) rows = newestBy(rows, (r) => str(r.localDate))
  for (const src of rows) {
    if (!str(src.uid)) {
      ctx.plan.blockers.push(`${table} ${label(src)}: sin uid`)
      continue
    }
    const uidMatch = byUid.get(src.uid as string)
    const dayMatch = byDay?.get(str(src.localDate) ?? '')
    const naturalValue = naturalKey?.(src)
    const naturalMatch = naturalValue === undefined ? undefined : byNatural.get(naturalValue)
    if (uidMatch && dayMatch && uidMatch !== dayMatch) {
      ctx.plan.blockers.push(`${table} ${label(src)}: el uid y la fecha ${String(src.localDate)} corresponden a registros distintos`)
      continue
    }
    const match = uidMatch ?? dayMatch ?? naturalMatch
    const remapped = remap(src)
    if (typeof remapped === 'string') {
      ctx.plan.blockers.push(`${table} ${label(src)}: ${remapped}`)
      continue
    }
    if (match) {
      const matchId = match.id as number
      if (claimed.has(matchId) && !uidMatch && !dayMatch) {
        // Solo coincidía por identidad seed y esa fila ya la tomó otra: se inserta como
        // estaba en la copia (p. ej. seeds duplicados por el bug anterior), sin bloquear.
        insertFresh(ctx, table, src, remapped)
        continue
      }
      if (claimed.has(matchId)) {
        ctx.plan.blockers.push(`${table} ${label(src)}: dos filas de la fuente corresponden al mismo registro ${matchId} del destino`)
        continue
      }
      claimed.add(matchId)
      mapId(ctx, table, src.id, match.id as number)
      if (sourceWins(src, match)) {
        // Conserva id y uid del destino (por día el uid puede ser otro).
        write(ctx, table, { ...remapped, id: match.id, uid: match.uid })
        record(ctx, table, src.id, 'replaced')
      } else record(ctx, table, src.id, 'kept')
      continue
    }
    insertFresh(ctx, table, src, remapped)
  }
}

const insertFresh = (ctx: Ctx, table: string, src: Row, remapped: Row) => {
  const id = allocId(ctx, table)
  mapId(ctx, table, src.id, id)
  write(ctx, table, { ...remapped, id })
  record(ctx, table, src.id, 'inserted')
  return id
}

type NaturalMergeDecision = { write: true; row: Row } | { write: false }

// Tablas de salud sin uid de sync: identidad natural (localDate, sessionKey, workoutUid)
// y gana el updatedAt más reciente; el id local del destino se conserva si ya existe.
// `mergeExisting` opcional permite conservar datos por grupo/calidad sin cambiar el
// comportamiento por defecto de las demás tablas.
const mergeByNaturalKey = (
  ctx: Ctx,
  table: string,
  sourceRows: Row[],
  keyOf: (row: Row) => string | undefined,
  mergeExisting?: (src: Row, dst: Row) => NaturalMergeDecision,
) => {
  const targetByKey = new Map(
    newestBy(rowsOf(ctx.target, table), keyOf)
      .map((row) => [keyOf(row), row] as const)
      .filter((entry): entry is [string, Row] => entry[0] !== undefined),
  )
  for (const src of newestBy(sourceRows, keyOf)) {
    const key = keyOf(src)
    if (key === undefined) {
      ctx.plan.blockers.push(`${table} ${label(src)}: sin clave`)
      continue
    }
    const match = targetByKey.get(key)
    if (match) {
      let decision: NaturalMergeDecision
      if (mergeExisting) decision = mergeExisting(src, match)
      else if (sourceWins(src, match)) decision = { write: true, row: src }
      else decision = { write: false }
      if (decision.write) {
        write(ctx, table, { ...decision.row, id: match.id })
        record(ctx, table, src.id, 'replaced')
      } else {
        record(ctx, table, src.id, 'kept')
      }
      continue
    }
    const id = insertFresh(ctx, table, src, src)
    targetByKey.set(key, { ...src, id })
  }
}

const WEARABLE_DAY_GROUPS = [
  ['sleepStartMs', 'sleepEndMs', 'sleepAsleepMinutes', 'sleepSource'],
  ['restingHeartRate', 'restingHeartRateAt', 'restingHeartRateSource'],
] as const

const hasAnyField = (row: Row, fields: readonly string[]): boolean =>
  fields.some((field) => row[field] !== null && row[field] !== undefined)

const copyFields = (target: Row, source: Row, fields: readonly string[]): void => {
  for (const field of fields) target[field] = source[field] ?? null
}

// Días del reloj: sueño y pulso en reposo son grupos independientes; si el ganador
// por updatedAt no trae un grupo, el del otro lado se conserva (en ambos sentidos).
const mergeWearableDayRow = (src: Row, dst: Row): NaturalMergeDecision => {
  const srcWins = sourceWins(src, dst)
  const winner = srcWins ? src : dst
  const loser = srcWins ? dst : src
  const merged: Row = { ...winner }
  let copied = false
  for (const fields of WEARABLE_DAY_GROUPS) {
    if (hasAnyField(winner, fields) || !hasAnyField(loser, fields)) continue
    copyFields(merged, loser, fields)
    copied = true
  }
  if (srcWins) return { write: true, row: merged }
  return copied ? { write: true, row: merged } : { write: false }
}

// Sesiones del reloj: un `calories` null nunca borra unas calorías conocidas del otro lado.
const mergeWearableSessionRow = (src: Row, dst: Row): NaturalMergeDecision => {
  const srcWins = sourceWins(src, dst)
  const winner = srcWins ? src : dst
  const loser = srcWins ? dst : src
  const merged: Row = { ...winner }
  let copied = false
  if (
    (merged.calories === null || merged.calories === undefined) &&
    num(loser.calories) !== undefined
  ) {
    merged.calories = loser.calories
    copied = true
  }
  if (srcWins) return { write: true, row: merged }
  return copied ? { write: true, row: merged } : { write: false }
}

// Pulso por entreno (F161 T8b): gana la fuente que cubre más minutos distintos de
// la sesión, con empate por muestras; filas legacy sin coveredMinutes caen a
// muestras. Una relectura más pobre nunca reemplaza a una más rica.
const mergeWorkoutHeartRateRow = (src: Row, dst: Row): NaturalMergeDecision => {
  const quality = compareHeartRateQuality(src, dst)
  if (quality < 0) return { write: false }
  if (quality > 0) return { write: true, row: src }
  return sourceWins(src, dst) ? { write: true, row: src } : { write: false }
}

// Rutinas, días e ítems se procesan en tres handlers para que cada tabla tenga su
// entrada tipada en MERGE_HANDLERS; el estado compartido vive en ctx.
const mergeRoutines: MergeHandler = (ctx) => {
  mergeByUid(
    ctx,
    'routines',
    rowsOf(ctx.source, 'routines').filter((r) => !ctx.seedRoutineIds.has(r.id as number)),
    optionalRef(ctx, 'basedOnId', 'routines'),
  )
}

// Días e ítems siguen a la versión ganadora de su rutina (ver cabecera).
const mergeRoutineDays: MergeHandler = (ctx) => {
  const targetDays = rowsOf(ctx.target, 'routineDays')
  const replacedDays = ctx.replacedDays
  const targetItems = rowsOf(ctx.target, 'routineItems')
  const routineOutcome = (day: Row) => ctx.outcome.routines?.get(day.routineId as number)
  for (const [sourceRoutine, kind] of ctx.outcome.routines ?? []) {
    if (kind !== 'replaced') continue
    const targetRoutine = parentId(ctx, 'routines', sourceRoutine)
    const dayIds = targetDays.filter((d) => d.routineId === targetRoutine).map((d) => d.id as number)
    if (dayIds.length === 0) continue
    const daySet = new Set(dayIds)
    ;(ctx.plan.deletes.routineDays ??= []).push(...dayIds)
    const itemIds = targetItems.filter((i) => daySet.has(i.routineDayId as number)).map((i) => i.id as number)
    if (itemIds.length > 0) (ctx.plan.deletes.routineItems ??= []).push(...itemIds)
  }
  const days = rowsOf(ctx.source, 'routineDays').filter((d) => !ctx.seedDayIds.has(d.id as number))
  const dayRemap = chain(
    requireParent(ctx, 'routineId', 'routines'),
    optionalRef(ctx, 'basedOnDayId', 'routineDays'),
  )
  const keptDays = ctx.keptDays
  const freshDays = ctx.freshDays
  const regularDays: Row[] = []
  for (const day of days) {
    const kind = routineOutcome(day)
    if (kind === 'kept') {
      // Los entrenos de la fuente apuntan al día equivalente (mismo dayIndex) del destino.
      const targetRoutine = parentId(ctx, 'routines', day.routineId)
      const equivalent = targetDays.find((d) => d.routineId === targetRoutine && d.dayIndex === day.dayIndex)
      if (equivalent) mapId(ctx, 'routineDays', day.id, equivalent.id as number)
      keptDays.add(day.id as number)
      record(ctx, 'routineDays', day.id, 'kept')
    } else if (kind === 'replaced') {
      const remapped = dayRemap(day)
      if (typeof remapped === 'string') ctx.plan.blockers.push(`routineDays ${label(day)}: ${remapped}`)
      else {
        const newDay = insertFresh(ctx, 'routineDays', day, remapped)
        const targetRoutine = parentId(ctx, 'routines', day.routineId)
        const oldDay = targetDays.find((d) => d.routineId === targetRoutine && d.dayIndex === day.dayIndex)
        if (oldDay) replacedDays.set(oldDay.id as number, newDay)
        freshDays.add(day.id as number)
      }
    } else regularDays.push(day)
  }
  mergeByUid(ctx, 'routineDays', regularDays, dayRemap)
}

const mergeRoutineItems: MergeHandler = (ctx) => {
  const items = rowsOf(ctx.source, 'routineItems').filter(
    (i) => !ctx.seedDayIds.has(i.routineDayId as number),
  )
  const itemRemap = requireParent(ctx, 'routineDayId', 'routineDays')
  const regularItems: Row[] = []
  for (const item of items) {
    const dayId = item.routineDayId as number
    if (ctx.keptDays.has(dayId)) record(ctx, 'routineItems', item.id, 'kept')
    else if (ctx.freshDays.has(dayId)) {
      const remapped = itemRemap(item)
      if (typeof remapped === 'string') ctx.plan.blockers.push(`routineItems ${label(item)}: ${remapped}`)
      else insertFresh(ctx, 'routineItems', item, remapped)
    } else regularItems.push(item)
  }
  mergeByUid(ctx, 'routineItems', regularItems, itemRemap)
}

// Un entreno del destino que apuntaba a un día borrado de una rutina reemplazada sigue al
// día equivalente de la versión nueva; sin equivalente se bloquea, nunca queda un id roto.
const remapReplacedDayWorkouts = (ctx: Ctx, dayMap: Map<number, number>) => {
  const deleted = new Set(ctx.plan.deletes.routineDays ?? [])
  if (deleted.size === 0) return
  const written = new Set((ctx.plan.writes.workouts ?? []).map((r) => r.id))
  for (const dst of rowsOf(ctx.target, 'workouts')) {
    const oldDay = num(dst.routineDayId)
    if (oldDay === undefined || !deleted.has(oldDay) || written.has(dst.id)) continue
    const newDay = dayMap.get(oldDay)
    if (newDay === undefined) {
      ctx.plan.blockers.push(`workouts ${label(dst)}: el día ${oldDay} de la rutina reemplazada no tiene equivalente en la fuente`)
      continue
    }
    write(ctx, 'workouts', { ...dst, routineDayId: newDay })
  }
}

const mergeClaims = (ctx: Ctx) => {
  const present = new Set(rowsOf(ctx.target, 'achievementClaims').map((r) => recordIdentity('achievementClaims', r)))
  for (const src of newestBy(rowsOf(ctx.source, 'achievementClaims'), (r) => recordIdentity('achievementClaims', r))) {
    const key = recordIdentity('achievementClaims', src)
    if (!key) continue
    if (present.has(key)) {
      count(ctx, 'achievementClaims', 'kept')
      continue
    }
    write(ctx, 'achievementClaims', { ...src, id: allocId(ctx, 'achievementClaims') })
    count(ctx, 'achievementClaims', 'inserted')
  }
}

// Singletons (`id = 1`). El perfil conserva id, uid y userId del destino.
const mergeSingleton = (ctx: Ctx, table: 'profile' | 'activeProgram', at: (r: Row) => string, remap: Remap = (r) => r) => {
  const src = newestBy(rowsOf(ctx.source, table), () => 'one', at)[0]
  if (!src) return
  const dst = rowsOf(ctx.target, table)[0]
  if (dst && !sourceWins(src, dst, at)) {
    count(ctx, table, 'kept')
    return
  }
  const remapped = remap(src)
  if (typeof remapped === 'string') {
    ctx.plan.blockers.push(`${table}: ${remapped}`)
    return
  }
  const keep = dst ? { id: dst.id, ...(table === 'profile' ? { uid: dst.uid, userId: dst.userId } : {}) } : { id: 1 }
  write(ctx, table, { ...remapped, ...keep })
  count(ctx, table, dst ? 'replaced' : 'inserted')
}

const mergeExerciseNotes = (ctx: Ctx) => {
  const existing = new Map(rowsOf(ctx.target, 'exerciseNotes').map((r) => [r.exerciseId, r]))
  for (const src of newestBy(rowsOf(ctx.source, 'exerciseNotes'), (r) => String(r.exerciseId))) {
    const dst = existing.get(src.exerciseId)
    if (dst && !sourceWins(src, dst)) {
      count(ctx, 'exerciseNotes', 'kept')
      continue
    }
    write(ctx, 'exerciseNotes', src)
    count(ctx, 'exerciseNotes', dst ? 'replaced' : 'inserted')
  }
}

const isPointerMetaRow = (row: Row): boolean =>
  recordIdentity('meta', row) === PERIODIZATION_ACTIVE_UID_META_KEY

const pointerUidOf = (row: Row | undefined): string | undefined => {
  if (!row) return undefined
  const value = row.value
  if (typeof value !== 'string' || value === '' || value === 'null') return undefined
  return value
}

const pointerStateOf = (
  row: Row | undefined,
  validUids: Set<string>,
): { kind: 'none' } | { kind: 'uid'; uid: string } | { kind: 'dangling' } => {
  if (!row) return { kind: 'dangling' }
  const value = row.value
  if (value === null || value === 'null') return { kind: 'none' }
  const uid = pointerUidOf(row)
  if (uid !== undefined && validUids.has(uid)) return { kind: 'uid', uid }
  return { kind: 'dangling' }
}

const finalPeriodizationRows = (ctx: Ctx): Row[] => {
  const written = new Map((ctx.plan.writes.periodizationPlans ?? []).map((r) => [r.id, r]))
  return [
    ...rowsOf(ctx.target, 'periodizationPlans').filter((r) => !written.has(r.id)),
    ...written.values(),
  ]
}

const normalizeJson = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(normalizeJson)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = normalizeJson((value as Record<string, unknown>)[key])
    }
    return out
  }
  return value
}

const sameCounterJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(normalizeJson(a)) === JSON.stringify(normalizeJson(b))

const historyOfMeta = (rows: TableRows): PartialAchievementHistory => ({
  workouts: rowsOf(rows, 'workouts'),
  workoutSets: rowsOf(rows, 'workoutSets'),
  dailySteps: rowsOf(rows, 'dailySteps'),
  mealEntries: rowsOf(rows, 'mealEntries'),
  bodyWeight: rowsOf(rows, 'bodyWeight'),
  progressPhotos: rowsOf(rows, 'progressPhotos'),
})

const counterValuesOf = (rowsByKey: Map<string, Row>): AchievementCounterValues => ({
  claimsActivatedAt: rowsByKey.get(META_KEYS.achievementClaimsActivatedAt)?.value,
  cumulativeBase: rowsByKey.get(META_KEYS.achievementCumulativeBase)?.value,
  policyActivation: rowsByKey.get(META_KEYS.achievementPolicyActivation)?.value,
  prBase: rowsByKey.get(META_KEYS.achievementPrBase)?.value,
})

// S13: los cuatro contadores de logros se unen con la fórmula del total unido y el
// mayor avance; si la cuenta está vacía, las filas del teléfono pasan tal cual.
const mergeAchievementCounterMeta = (ctx: Ctx, targetByKey: Map<string, Row>): void => {
  const sourceCounter = new Map<string, Row>()
  for (const row of newestBy(
    rowsOf(ctx.source, 'meta').filter((candidate) => {
      const key = recordIdentity('meta', candidate)
      return key !== undefined && ACHIEVEMENT_COUNTER_KEYS.has(key)
    }),
    (row) => recordIdentity('meta', row),
  )) {
    const key = recordIdentity('meta', row)
    if (key) sourceCounter.set(key, row)
  }
  const targetCounter = new Map<string, Row>()
  for (const key of ACHIEVEMENT_COUNTER_KEYS) {
    const row = targetByKey.get(key)
    if (row) targetCounter.set(key, row)
  }
  if (sourceCounter.size === 0 && targetCounter.size === 0) return

  const phoneHistory = historyOfMeta(ctx.source)
  const accountHistory = historyOfMeta(ctx.target)
  const unionHistory = unionAchievementHistory(phoneHistory, accountHistory)
  const now = new Date()
  const merged = mergeAchievementCounters({
    phone: counterValuesOf(sourceCounter),
    account: counterValuesOf(targetCounter),
    phoneMeasures: counterMeasuresFromHistory(phoneHistory, now),
    accountMeasures: counterMeasuresFromHistory(accountHistory, now),
    unionMeasures: counterMeasuresFromHistory(unionHistory, now),
  })
  const propByKey: Record<string, keyof typeof merged> = {
    [META_KEYS.achievementClaimsActivatedAt]: 'claimsActivatedAt',
    [META_KEYS.achievementCumulativeBase]: 'cumulativeBase',
    [META_KEYS.achievementPolicyActivation]: 'policyActivation',
    [META_KEYS.achievementPrBase]: 'prBase',
  }
  for (const key of ACHIEVEMENT_COUNTER_META_KEYS) {
    const prop = propByKey[key]
    if (!prop) continue
    const value = merged[prop]
    if (value === undefined) continue
    const sourceRow = sourceCounter.get(key)
    const targetRow = targetCounter.get(key)
    if (!targetRow) {
      if (!sourceRow) continue
      if (sameCounterJson(parseCounterValue(sourceRow.value), value)) {
        write(ctx, 'meta', sourceRow)
      } else {
        write(ctx, 'meta', { ...sourceRow, value: JSON.stringify(value) })
      }
      count(ctx, 'meta', 'inserted')
      continue
    }
    if (sameCounterJson(parseCounterValue(targetRow.value), value)) {
      if (sourceRow) count(ctx, 'meta', 'kept')
      continue
    }
    const targetStamp = str(targetRow.updatedAt)
    const sourceStamp = str(sourceRow?.updatedAt)
    const updatedAt =
      targetStamp && sourceStamp
        ? sourceStamp > targetStamp
          ? sourceStamp
          : targetStamp
        : (sourceStamp ?? targetStamp)
    write(ctx, 'meta', {
      ...targetRow,
      value: JSON.stringify(value),
      ...(updatedAt ? { updatedAt } : {}),
    })
    count(ctx, 'meta', 'replaced')
  }
}

// Meta: solo claves sincronizadas (C3). Las claves comunes conservan la del destino si
// existe; el puntero del plan activo (C8) se fusiona por C7 (`updatedAt` más reciente,
// empate: destino) pero solo si apunta a un plan vivo tras el merge. Si el ganador está
// colgante, se cae al puntero válido del otro lado, al plan legacy más reciente o a
// «ninguno» explícito.
const mergeMeta = (ctx: Ctx) => {
  const pointerKey = PERIODIZATION_ACTIVE_UID_META_KEY
  const targetByKey = new Map<string, Row>()
  for (const row of rowsOf(ctx.target, 'meta')) {
    const key = recordIdentity('meta', row)
    if (key && !targetByKey.has(key)) targetByKey.set(key, row)
  }
  const targetPointer = targetByKey.get(pointerKey)
  const sourcePointer = newestBy(
    rowsOf(ctx.source, 'meta').filter(isPointerMetaRow),
    () => pointerKey,
  )[0]

  if (targetPointer || sourcePointer) {
    const finalPlans = finalPeriodizationRows(ctx)
    const validUids = new Set(
      finalPlans.map((row) => str(row.uid)).filter((uid): uid is string => uid !== undefined),
    )
    const winnerIsSource =
      sourcePointer !== undefined &&
      (targetPointer === undefined || sourceWins(sourcePointer, targetPointer))
    const winner = winnerIsSource ? sourcePointer : targetPointer
    const other = winnerIsSource ? targetPointer : sourcePointer
    const winnerState = pointerStateOf(winner, validUids)
    let chosen: Row | undefined
    let chosenFrom: 'source' | 'target' | 'generated' | undefined

    if (winnerState.kind === 'uid' || winnerState.kind === 'none') {
      chosen = winner
      chosenFrom = winnerIsSource ? 'source' : 'target'
    } else {
      const otherState = pointerStateOf(other, validUids)
      if (other && (otherState.kind === 'uid' || otherState.kind === 'none')) {
        chosen = other
        chosenFrom = other === sourcePointer ? 'source' : 'target'
      } else {
        const activePlans = finalPlans.filter(
          (row) => row.isActive === true && str(row.uid) !== undefined,
        )
        if (activePlans.length > 0) {
          const plan = activePlans.reduce((a, b) => (stamp(b) > stamp(a) ? b : a))
          const uid = str(plan.uid)!
          const updatedAt =
            str(plan.updatedAt) ?? str(plan.createdAt) ?? str(winner?.updatedAt)
          chosen = updatedAt
            ? { key: pointerKey, value: uid, updatedAt }
            : { key: pointerKey, value: uid }
        } else {
          const updatedAt = str(winner?.updatedAt)
          chosen = updatedAt
            ? { key: pointerKey, value: null, updatedAt }
            : { key: pointerKey, value: null }
        }
        chosenFrom = 'generated'
      }
    }

    if (chosenFrom === 'source' && chosen) {
      write(ctx, 'meta', chosen)
      count(ctx, 'meta', targetPointer ? 'replaced' : 'inserted')
      targetByKey.set(pointerKey, chosen)
    } else if (chosenFrom === 'generated' && chosen) {
      write(ctx, 'meta', chosen)
      count(ctx, 'meta', targetPointer ? 'replaced' : 'inserted')
      targetByKey.set(pointerKey, chosen)
    } else if (chosenFrom === 'target' && sourcePointer) {
      count(ctx, 'meta', 'kept')
    }
  }

  for (const src of rowsOf(ctx.source, 'meta')) {
    const key = recordIdentity('meta', src)
    if (!key || !SYNCED_META.has(key) || key === pointerKey) continue
    if (ACHIEVEMENT_COUNTER_KEYS.has(key)) continue
    const dst = targetByKey.get(key)
    if (!dst) {
      write(ctx, 'meta', src)
      count(ctx, 'meta', 'inserted')
      targetByKey.set(key, src)
      continue
    }
    count(ctx, 'meta', 'kept')
  }

  mergeAchievementCounterMeta(ctx, targetByKey)
}

// Fotos (sin uid, no sincronizan): misma fecha y misma creación = misma foto.
const mergePhotos = (ctx: Ctx) => {
  const photoKey = (r: Row) => `${String(r.localDate)}|${String(r.createdAt)}`
  const present = new Set(rowsOf(ctx.target, 'progressPhotos').map(photoKey))
  for (const src of rowsOf(ctx.source, 'progressPhotos')) {
    if (present.has(photoKey(src))) {
      count(ctx, 'progressPhotos', 'kept')
      continue
    }
    present.add(photoKey(src))
    write(ctx, 'progressPhotos', { ...src, id: allocId(ctx, 'progressPhotos') })
    count(ctx, 'progressPhotos', 'inserted')
  }
}

// Un solo plan de periodización activo (C8): si hay puntero (incluido `null` = ninguno),
// manda el puntero y se derivan los flags; si el puntero nunca existió (datos viejos),
// queda activo el más reciente de los marcados, como antes.
const keepSingleActivePlan = (ctx: Ctx) => {
  const pointerRow =
    (ctx.plan.writes.meta ?? []).find(isPointerMetaRow) ??
    rowsOf(ctx.target, 'meta').find(isPointerMetaRow)

  const written = new Map((ctx.plan.writes.periodizationPlans ?? []).map((r) => [r.id, r]))
  const finalRows = finalPeriodizationRows(ctx)

  if (pointerRow) {
    const pointerUid = pointerUidOf(pointerRow)
    for (const row of finalRows) {
      const shouldBeActive = pointerUid !== undefined && str(row.uid) === pointerUid
      if (Boolean(row.isActive) === shouldBeActive) continue
      const fromSource = written.get(row.id)
      if (fromSource) fromSource.isActive = shouldBeActive
      else write(ctx, 'periodizationPlans', { ...row, isActive: shouldBeActive })
    }
    return
  }

  const active = finalRows.filter((r) => r.isActive === true)
  if (active.length <= 1) return
  const winner = active.reduce((a, b) => (stamp(b) > stamp(a) ? b : a))
  for (const r of active) {
    if (r === winner) continue
    const fromSource = written.get(r.id)
    if (fromSource) fromSource.isActive = false
    else write(ctx, 'periodizationPlans', { ...r, isActive: false })
  }
}

const mergeFoods: MergeHandler = (ctx) => {
  const sourceFoods = rowsOf(ctx.source, 'foods')
  mergeByUid(ctx, 'foods', sourceFoods)
  // Los ítems de comida apuntan a alimentos del catálogo (ids virtuales, estables) o a
  // alimentos propios; se distinguen por foodKey, porque los dos espacios de ids se pisan.
  ctx.customFoodIdByKey = new Map(sourceFoods.map((f) => [f.foodKey, f.id]))
}

const mergeMealEntries: MergeHandler = (ctx) => {
  const remapMealItems: Remap = (row) => {
    const items = Array.isArray(row.items) ? (row.items as Row[]) : []
    const next: Row[] = []
    for (const item of items) {
      if (!ctx.customFoodIdByKey.has(item.foodKey)) {
        next.push(item)
        continue
      }
      const mapped = parentId(ctx, 'foods', ctx.customFoodIdByKey.get(item.foodKey))
      if (mapped === undefined) return `falta foods ${String(item.foodKey)}`
      next.push({ ...item, foodId: mapped })
    }
    return { ...row, items: next }
  }
  mergeByUid(ctx, 'mealEntries', rowsOf(ctx.source, 'mealEntries'), remapMealItems)
}

// Un handler por tabla con `mergeOrder` en TABLE_POLICY, en el orden del pipeline
// (padres antes que hijos). MergeHandlers obliga a cubrir todas las tablas fusionadas:
// agregar una tabla `merge` al registro sin handler rompe tsc.
const MERGE_HANDLERS: MergeHandlers<MergeHandler> = {
  routines: mergeRoutines,
  routineDays: mergeRoutineDays,
  routineItems: mergeRoutineItems,
  foods: mergeFoods,
  workouts: (ctx) => {
    mergeByUid(ctx, 'workouts', rowsOf(ctx.source, 'workouts'), (row) => remapRoutineRef(ctx, row, true))
    remapReplacedDayWorkouts(ctx, ctx.replacedDays)
  },
  workoutSets: (ctx) =>
    mergeByUid(ctx, 'workoutSets', rowsOf(ctx.source, 'workoutSets'), requireParent(ctx, 'workoutId', 'workouts')),
  sessionJournals: (ctx) =>
    mergeByUid(
      ctx,
      'sessionJournals',
      rowsOf(ctx.source, 'sessionJournals'),
      requireParent(ctx, 'workoutId', 'workouts'),
    ),
  mealEntries: mergeMealEntries,
  bodyWeight: (ctx) => mergeByUid(ctx, 'bodyWeight', rowsOf(ctx.source, 'bodyWeight')),
  bodyMeasurements: (ctx) => mergeByUid(ctx, 'bodyMeasurements', rowsOf(ctx.source, 'bodyMeasurements')),
  skinfolds: (ctx) => mergeByUid(ctx, 'skinfolds', rowsOf(ctx.source, 'skinfolds')),
  dailySteps: (ctx) => mergeByUid(ctx, 'dailySteps', rowsOf(ctx.source, 'dailySteps')),
  benchmarkResults: (ctx) => mergeByUid(ctx, 'benchmarkResults', rowsOf(ctx.source, 'benchmarkResults')),
  supplements: (ctx) =>
    mergeByUid(
      ctx,
      'supplements',
      rowsOf(ctx.source, 'supplements'),
      (r) => r,
      (r) => recordIdentity('supplements', r),
    ),
  workoutTemplates: (ctx) =>
    mergeByUid(
      ctx,
      'workoutTemplates',
      rowsOf(ctx.source, 'workoutTemplates').filter((t) => t.isBuiltIn !== true),
    ),
  periodizationPlans: (ctx) => {
    mergeByUid(ctx, 'periodizationPlans', rowsOf(ctx.source, 'periodizationPlans'))
  },
  achievementClaims: mergeClaims,
  profile: (ctx) => mergeSingleton(ctx, 'profile', stamp),
  activeProgram: (ctx) =>
    mergeSingleton(ctx, 'activeProgram', (r) => str(r.createdAt) ?? '', (row) => remapRoutineRef(ctx, row, false)),
  exerciseNotes: mergeExerciseNotes,
  progressPhotos: mergePhotos,
  meta: mergeMeta,
  wearableDays: (ctx) =>
    mergeByNaturalKey(
      ctx,
      'wearableDays',
      rowsOf(ctx.source, 'wearableDays'),
      (row) => str(row.localDate),
      mergeWearableDayRow,
    ),
  wearableSessions: (ctx) =>
    mergeByNaturalKey(
      ctx,
      'wearableSessions',
      rowsOf(ctx.source, 'wearableSessions'),
      (row) => str(row.sessionKey),
      mergeWearableSessionRow,
    ),
  workoutHeartRates: (ctx) => {
    const sourceRows = rowsOf(ctx.source, 'workoutHeartRates').map((row) =>
      sanitizeWorkoutHeartRateRow(row),
    )
    // Solo se puede descartar pulso huérfano si la fuente trae el inventario de
    // entrenos; una fuente parcial (sin tabla `workouts`) conserva su pulso.
    const hasWorkoutInventory = Object.prototype.hasOwnProperty.call(ctx.source, 'workouts')
    const validWorkoutUids = new Set(
      hasWorkoutInventory
        ? [...rowsOf(ctx.target, 'workouts'), ...rowsOf(ctx.source, 'workouts')]
            .map((row) => str(row.uid))
            .filter((uid): uid is string => uid !== undefined)
        : [],
    )
    const rows = hasWorkoutInventory
      ? sourceRows.filter((row) => {
          const uid = str(row.workoutUid)
          return uid !== undefined && validWorkoutUids.has(uid)
        })
      : sourceRows
    mergeByNaturalKey(
      ctx,
      'workoutHeartRates',
      rows,
      (row) => str(row.workoutUid),
      mergeWorkoutHeartRateRow,
    )
  },
}

// Orden y cobertura en runtime de los handlers (paridad con MERGED_TABLES en tests).
export const MERGE_HANDLER_TABLES: readonly MergedTableName[] = Object.keys(
  MERGE_HANDLERS,
) as MergedTableName[]

export const planIdentityMerge = (source: TableRows, target: TableRows): MergePlan => {
  const plan: MergePlan = { writes: {}, deletes: {}, counts: {}, detached: 0, blockers: [] }
  const sourceRoutines = rowsOf(source, 'routines')
  const seedRoutineIds = new Set(
    sourceRoutines.filter((r) => !r.isCustom && (num(r.id) ?? 0) < CUSTOM_ID_BASE).map((r) => r.id as number),
  )
  const seedDayIds = new Set(
    rowsOf(source, 'routineDays')
      .filter((d) => seedRoutineIds.has(d.routineId as number))
      .map((d) => d.id as number),
  )
  const ctx: Ctx = {
    source,
    target,
    plan,
    ids: {},
    outcome: {},
    nextId: {},
    seedRoutineIds,
    seedDayIds,
    replacedDays: new Map(),
    keptDays: new Set(),
    freshDays: new Set(),
    customFoodIdByKey: new Map(),
  }
  for (const table of MERGED_TABLES) MERGE_HANDLERS[table](ctx)
  // `meta` es la última tabla del pipeline: después de fusionar el puntero C8 se
  // derivan los flags de los planes con el puntero ya resuelto.
  keepSingleActivePlan(ctx)
  // Con bloqueantes no se escribe nada: el plan no lleva escrituras ni borrados.
  if (plan.blockers.length > 0) {
    plan.writes = {}
    plan.deletes = {}
  }
  return plan
}
