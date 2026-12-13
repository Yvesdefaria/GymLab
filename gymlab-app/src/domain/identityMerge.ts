// Motor de identidad, Task 2 (docs/superpowers/plans/2026-12-13-motor-identidad.md).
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
import { CUSTOM_ID_BASE } from './catalogRefs'
import { SYNCED_META_KEYS } from './metaKeys'
import { PER_DAY_TABLES } from './perDayTables'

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
  counts: Record<string, MergeCounts>
  // Entrenos que apuntaban a una rutina propia que ya no existía en la fuente.
  detached: number
  blockers: string[]
}

// Orden de proceso: padres antes que hijos.
export const MERGED_TABLES = [
  'routines',
  'routineDays',
  'routineItems',
  'foods',
  'workouts',
  'workoutSets',
  'sessionJournals',
  'mealEntries',
  'bodyWeight',
  'bodyMeasurements',
  'skinfolds',
  'dailySteps',
  'benchmarkResults',
  'supplements',
  'workoutTemplates',
  'periodizationPlans',
  'achievementClaims',
  'profile',
  'activeProgram',
  'exerciseNotes',
  'progressPhotos',
  'meta',
] as const

// Catálogo/seed (ejercicios, papers, guías), derivadas (`prs` se reconstruye), alias sin
// uso y social (fuera de la sincronización).
export const EXCLUDED_TABLES = [
  'exercises',
  'papers',
  'guides',
  'prs',
  'exerciseAlias',
  'socialProfiles',
  'posts',
  'postMedia',
] as const

const PER_DAY = new Set<string>(PER_DAY_TABLES)
const SYNCED_META = new Set<string>(SYNCED_META_KEYS)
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

interface Ctx {
  source: TableRows
  target: TableRows
  plan: MergePlan
  ids: IdMaps
  nextId: Record<string, number>
  seedRoutineIds: Set<number>
  seedDayIds: Set<number>
}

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

// Filas con uid (y, en tablas por día, también por localDate).
const mergeByUid = (ctx: Ctx, table: string, sourceRows: Row[], remap: Remap = (r) => r) => {
  const perDay = PER_DAY.has(table)
  const targetRows = rowsOf(ctx.target, table)
  const byUid = new Map(targetRows.filter((r) => str(r.uid)).map((r) => [r.uid as string, r]))
  const byDay = perDay ? new Map(targetRows.filter((r) => str(r.localDate)).map((r) => [r.localDate as string, r])) : null
  let rows = newestBy(sourceRows, (r) => str(r.uid))
  if (perDay) rows = newestBy(rows, (r) => str(r.localDate))
  for (const src of rows) {
    if (!str(src.uid)) {
      ctx.plan.blockers.push(`${table} ${label(src)}: sin uid`)
      continue
    }
    const match = byUid.get(src.uid as string) ?? byDay?.get(str(src.localDate) ?? '')
    const remapped = remap(src)
    if (typeof remapped === 'string') {
      ctx.plan.blockers.push(`${table} ${label(src)}: ${remapped}`)
      continue
    }
    if (match) {
      mapId(ctx, table, src.id, match.id as number)
      if (sourceWins(src, match)) {
        // Conserva id y uid del destino (por día el uid puede ser otro).
        write(ctx, table, { ...remapped, id: match.id, uid: match.uid })
        count(ctx, table, 'replaced')
      } else count(ctx, table, 'kept')
      continue
    }
    const id = allocId(ctx, table)
    mapId(ctx, table, src.id, id)
    write(ctx, table, { ...remapped, id })
    count(ctx, table, 'inserted')
  }
}

const mergeClaims = (ctx: Ctx) => {
  const present = new Set(rowsOf(ctx.target, 'achievementClaims').map((r) => r.claimKey))
  for (const src of newestBy(rowsOf(ctx.source, 'achievementClaims'), (r) => str(r.claimKey))) {
    if (!str(src.claimKey)) continue
    if (present.has(src.claimKey)) {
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

// Meta sin fecha de cambio: solo claves sincronizadas (C3) que el destino no tiene.
const mergeMeta = (ctx: Ctx) => {
  const present = new Set(rowsOf(ctx.target, 'meta').map((r) => r.key))
  for (const src of rowsOf(ctx.source, 'meta')) {
    const key = str(src.key)
    if (!key || !SYNCED_META.has(key)) continue
    if (present.has(key)) count(ctx, 'meta', 'kept')
    else {
      write(ctx, 'meta', src)
      count(ctx, 'meta', 'inserted')
    }
  }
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

// Un solo plan de periodización activo (C8): queda activo el más reciente.
const keepSingleActivePlan = (ctx: Ctx) => {
  const written = new Map((ctx.plan.writes.periodizationPlans ?? []).map((r) => [r.id, r]))
  const finalRows = [
    ...rowsOf(ctx.target, 'periodizationPlans').filter((r) => !written.has(r.id)),
    ...written.values(),
  ]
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

export const planIdentityMerge = (source: TableRows, target: TableRows): MergePlan => {
  const plan: MergePlan = { writes: {}, counts: {}, detached: 0, blockers: [] }
  const sourceRoutines = rowsOf(source, 'routines')
  const seedRoutineIds = new Set(
    sourceRoutines.filter((r) => !r.isCustom && (num(r.id) ?? 0) < CUSTOM_ID_BASE).map((r) => r.id as number),
  )
  const seedDayIds = new Set(
    rowsOf(source, 'routineDays')
      .filter((d) => seedRoutineIds.has(d.routineId as number))
      .map((d) => d.id as number),
  )
  const ctx: Ctx = { source, target, plan, ids: {}, nextId: {}, seedRoutineIds, seedDayIds }

  mergeByUid(
    ctx,
    'routines',
    sourceRoutines.filter((r) => !seedRoutineIds.has(r.id as number)),
    optionalRef(ctx, 'basedOnId', 'routines'),
  )
  mergeByUid(
    ctx,
    'routineDays',
    rowsOf(source, 'routineDays').filter((d) => !seedDayIds.has(d.id as number)),
    chain(requireParent(ctx, 'routineId', 'routines'), optionalRef(ctx, 'basedOnDayId', 'routineDays')),
  )
  mergeByUid(
    ctx,
    'routineItems',
    rowsOf(source, 'routineItems').filter((i) => !seedDayIds.has(i.routineDayId as number)),
    requireParent(ctx, 'routineDayId', 'routineDays'),
  )

  const sourceFoods = rowsOf(source, 'foods')
  mergeByUid(ctx, 'foods', sourceFoods)
  // Los ítems de comida apuntan a alimentos del catálogo (ids virtuales, estables) o a
  // alimentos propios; se distinguen por foodKey, porque los dos espacios de ids se pisan.
  const customFoodIdByKey = new Map(sourceFoods.map((f) => [f.foodKey, f.id]))
  const remapMealItems: Remap = (row) => {
    const items = Array.isArray(row.items) ? (row.items as Row[]) : []
    const next: Row[] = []
    for (const item of items) {
      if (!customFoodIdByKey.has(item.foodKey)) {
        next.push(item)
        continue
      }
      const mapped = parentId(ctx, 'foods', customFoodIdByKey.get(item.foodKey))
      if (mapped === undefined) return `falta foods ${String(item.foodKey)}`
      next.push({ ...item, foodId: mapped })
    }
    return { ...row, items: next }
  }

  mergeByUid(ctx, 'workouts', rowsOf(source, 'workouts'), (row) => remapRoutineRef(ctx, row, true))
  mergeByUid(ctx, 'workoutSets', rowsOf(source, 'workoutSets'), requireParent(ctx, 'workoutId', 'workouts'))
  mergeByUid(ctx, 'sessionJournals', rowsOf(source, 'sessionJournals'), requireParent(ctx, 'workoutId', 'workouts'))
  mergeByUid(ctx, 'mealEntries', rowsOf(source, 'mealEntries'), remapMealItems)
  for (const table of ['bodyWeight', 'bodyMeasurements', 'skinfolds', 'dailySteps', 'benchmarkResults', 'supplements']) {
    mergeByUid(ctx, table, rowsOf(source, table))
  }
  mergeByUid(
    ctx,
    'workoutTemplates',
    rowsOf(source, 'workoutTemplates').filter((t) => t.isBuiltIn !== true),
  )
  mergeByUid(ctx, 'periodizationPlans', rowsOf(source, 'periodizationPlans'))
  keepSingleActivePlan(ctx)

  mergeClaims(ctx)
  mergeSingleton(ctx, 'profile', stamp)
  mergeSingleton(ctx, 'activeProgram', (r) => str(r.createdAt) ?? '', (row) => remapRoutineRef(ctx, row, false))
  mergeExerciseNotes(ctx)
  mergePhotos(ctx)
  mergeMeta(ctx)
  return plan
}
