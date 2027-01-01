// Propósito: modelo de convergencia de dos dispositivos con un servidor (falso o SQL real): operaciones aleatorias en todas las tablas sincronizadas con periodos offline, cortes de red, relojes desfasados y cierres de app, luego sincronización hasta quedar en silencio; compara proyecciones normalizadas por identidad/relaciones, verifica que no haya huérfanas ni resucitaciones y reporta la semilla si falla.
// Cubre: F150 U5/U9 (S2, S5, S8, diseño §5, §8) · Ejecutar: helper de tests de sincronizacion
import 'fake-indexeddb/auto'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import type { DexieOptions } from 'dexie'
import { vi } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createDb, type GymLabDB } from '@/data/repositories/dexie/schema'
import { applyMigrations } from '@/data/repositories/dexie/migrations'
import { installSyncHooks } from '@/data/repositories/dexie/syncHooks'
import { markRestoreTransaction } from '@/data/repositories/dexie/syncMarks'
import { createPushEngine } from '@/data/sync/push'
import { createPullEngine } from '@/data/sync/pull'
import {
  SyncPushTransportError,
  shouldSyncRow,
  type SyncOutboxRow,
  type SyncPushResponse,
  type SyncPushRow,
  type SyncStateRow,
} from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'
import { dbNameFor } from '@/domain/accountDb'
import { ConvergenceLedger } from './convergenceLedger'
import { identityKindOf, recordIdentity } from '@/domain/recordIdentity'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'
import { SYNCED_META_KEYS } from '@/domain/metaKeys'
import { FOOD_SEED } from '@/domain/nutrition'
import { setActiveDeviceDb } from './activeDeviceDb'
import { workoutRepo, workoutSetRepo, sessionJournalRepo } from '@/data/repositories/facades/workouts'
import { routineRepo, activeProgramRepo, periodizationRepo } from '@/data/repositories/facades/routines'
import { bodyWeightRepo, bodyMeasurementRepo, skinfoldRepo } from '@/data/repositories/facades/body'
import { mealRepo, foodRepo, supplementRepo } from '@/data/repositories/facades/nutrition'
import { metaRepo, profileRepo } from '@/data/repositories/facades/meta'
import { achievementClaimRepo } from '@/data/repositories/facades/achievements'
import { stepRepo } from '@/data/repositories/dexie/stepRepo'
import { workoutTemplateRepo } from '@/data/repositories/dexie/workoutTemplateRepo'
import { benchmarkRepo } from '@/data/repositories/dexie/benchmarkRepo'
import { exerciseNoteRepo } from '@/data/repositories/dexie/exerciseNoteRepo'
import { deleteWorkoutSession } from '@/data/workoutDeletion'
import { FOOD_SEED as FOODS } from '@/domain/nutrition'

export interface ConvergenceServer {
  push(userId: string, rows: SyncPushRow[]): Promise<SyncPushResponse>
  pull(userId: string, cursors: Record<string, number>, limit: number): Promise<SyncPullRow[]>
}

export interface ServerClockSample {
  serverNowMs: number
  hostNowMs: number
}

export interface ServerClockBackwards {
  round: number
  previousServerNowMs: number
  serverNowMs: number
  backMs: number
}

export interface ConvergenceClockReport {
  samples: ServerClockSample[]
  // Retrocesos del reloj del servidor vistos en las muestras (`muestra`) o en
  // `server_updated_at` de filas bajadas con revisión creciente (`revision`).
  backwards: Array<{ source: 'sample' | 'revision'; backMs: number; detail: string }>
}

export interface ConvergenceOptions {
  seed: number
  accountId: string
  server: ConvergenceServer
  operationsPerDevice?: number
  pageSize?: number
  baseClockMs?: number
  maxRounds?: number
  // T4f (S11): acciones reales de la app (repositorios + casos de uso) con la base
  // de cada teléfono redirigida por el mock de pruebas de `db`.
  repositories?: boolean
  // Reloj real del servidor frente al del host (p. ej. `select clock_timestamp()`
  // del stack local): el modelo lo muestrea para detectar un reloj que retrocede.
  serverClock?: () => ServerClockSample | null | Promise<ServerClockSample | null>
}

export interface ConvergenceResult {
  seed: number
  operations: number
  rounds: number
  syncCalls: number
  clock: ConvergenceClockReport
}

const TABLES = [
  'routines',
  'routineDays',
  'routineItems',
  'workouts',
  'workoutSets',
  'bodyWeight',
  'profile',
  'bodyMeasurements',
  'skinfolds',
  'dailySteps',
  'mealEntries',
  'foods',
  'sessionJournals',
  'benchmarkResults',
  'periodizationPlans',
  'workoutTemplates',
  'supplements',
  'achievementClaims',
  'activeProgram',
  'exerciseNotes',
  'meta',
] as const

type Row = Record<string, unknown>

const DATE_POOL = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']

const mulberry32 = (seed: number) => {
  let state = seed >>> 0
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(rng: () => number, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length) % items.length]

const pkOf = (table: string, row: Row): unknown =>
  table === 'meta'
    ? row.key
    : table === 'exerciseNotes'
      ? row.exerciseId
      : (row.id ?? 1)

interface Device {
  id: 'A' | 'B' | 'C'
  db: GymLabDB
  indexedDB: IDBFactory
  dexieOptions: DexieOptions
  dbName: string
  rng: () => number
  netRng: () => number
  clockMs: number
  online: boolean
  networkCuts: boolean
  closed: boolean
  operations: number
  syncCalls: number
  tableOffset: number
}

const acctSession = (accountId: string) => ({
  userId: accountId,
  email: 'conv@ejemplo.com',
  expiresAt: '2099-01-01T00:00:00.000Z',
  method: 'email' as const,
})

const deviceIso = (device: Device): string => new Date(device.clockMs).toISOString()

const setTime = (device: Device): void => {
  vi.setSystemTime(new Date(device.clockMs))
}

const tickDevice = (device: Device, ms = 1000): void => {
  device.clockMs += ms
  setTime(device)
}

const deleteRows = async (device: Device, table: string, rows: Row[]): Promise<void> => {
  for (const row of rows) await device.db.table(table).delete(pkOf(table, row) as never)
}

const openDeviceDb = async (
  device: Pick<Device, 'dbName' | 'dexieOptions'>,
): Promise<GymLabDB> => {
  const database = createDb(device.dbName, device.dexieOptions)
  applyMigrations(database)
  installSyncHooks(database)
  await database.open()
  return database
}

const seedCatalog = async (db: GymLabDB, customExerciseId?: number): Promise<void> => {
  await db.transaction(
    'rw',
    ['exercises', 'routines', 'routineDays', 'syncOutbox', 'syncTombstones'],
    async (tx) => {
      markRestoreTransaction(tx)
      await db.table('exercises').bulkPut([
        { id: 5, slug: 'press-banca', name: 'Press banca', muscleGroup: 'pecho', equipment: ['barra'], instructions: '' },
        { id: 7, slug: 'sentadilla', name: 'Sentadilla', muscleGroup: 'piernas', equipment: ['barra'], instructions: '' },
        ...(customExerciseId !== undefined
          ? [{ id: customExerciseId, slug: 'ejercicio-propio', name: 'Ejercicio propio', muscleGroup: 'pecho', equipment: ['mancuerna'], instructions: '' }]
          : []),
      ])
      await db.table('routines').bulkPut([
        {
          id: 1,
          slug: 'full-body',
          title: 'Full body',
          objective: 'fuerza',
          level: 'principiante',
          description: '',
          daysCount: 1,
          isCustom: false,
          updatedAt: '2025-01-01T00:00:00.000Z',
        },
      ])
      await db.table('routineDays').bulkPut([
        { id: 10, routineId: 1, dayIndex: 0, name: 'Día A', updatedAt: '2025-01-01T00:00:00.000Z' },
      ])
    },
  )
  await db.table('syncOutbox').clear()
  await db.table('syncTombstones').clear()
}

const DEVICE_SEEDS: Record<'A' | 'B' | 'C', { rng: number; net: number; clock: number }> = {
  A: { rng: 0x51a7c0de, net: 0x0badf00d, clock: 0x13579bdf },
  B: { rng: 0x9e3779b9, net: 0xfeedface, clock: 0x2468ace1 },
  C: { rng: 0x2545f491, net: 0x1badb002, clock: 0x31415927 },
}

const MAX_CLOCK_SKEW_MS = 86_400_000

// F150 T4h (S10): cada teléfono arranca con un reloj propio hasta un día adelante o
// atrás (por semilla y por teléfono), no solo unos minutos.
const clockSkewFor = (seed: number, id: 'A' | 'B' | 'C'): number => {
  const rng = mulberry32(seed ^ DEVICE_SEEDS[id].clock)
  return Math.round((rng() * 2 - 1) * MAX_CLOCK_SKEW_MS)
}

const makeDevice = async (
  id: 'A' | 'B' | 'C',
  seed: number,
  accountId: string,
  baseClockMs: number,
  repositories = false,
): Promise<Device> => {
  const indexedDB = new IDBFactory()
  const dexieOptions = { indexedDB, IDBKeyRange } as unknown as DexieOptions
  const dbName = dbNameFor(accountId)
  const constants = DEVICE_SEEDS[id]
  const device: Device = {
    id,
    db: undefined as unknown as GymLabDB,
    indexedDB,
    dexieOptions,
    dbName,
    rng: mulberry32(seed ^ constants.rng),
    netRng: mulberry32(seed ^ constants.net),
    clockMs: baseClockMs + clockSkewFor(seed, id),
    online: true,
    networkCuts: true,
    closed: false,
    operations: 0,
    syncCalls: 0,
    tableOffset: (seed + (id === 'A' ? 0 : id === 'B' ? 7 : 14)) % TABLES.length,
  }
  setTime(device)
  device.db = await openDeviceDb(device)
  await seedCatalog(
    device.db,
    repositories ? (id === 'A' ? 5001 : id === 'B' ? 5002 : 5003) : undefined,
  )
  return device
}

const reopenDevice = async (device: Device): Promise<void> => {
  if (!device.closed && device.db?.isOpen()) device.db.close()
  setTime(device)
  device.db = await openDeviceDb(device)
  device.closed = false
}

const closeDevice = (device: Device): void => {
  if (device.db.isOpen()) device.db.close()
  device.closed = true
}

const nextId = async (device: Device, table: string, floor = 0): Promise<number> => {
  const last = (await device.db.table(table).orderBy('id').last()) as Row | undefined
  return Math.max(floor, typeof last?.id === 'number' ? last.id : 0) + 1
}

const rows = async (device: Device, table: string): Promise<Row[]> =>
  (await device.db.table(table).toArray()) as Row[]

const ensureCustomRoutine = async (device: Device, opIndex: number): Promise<Row> => {
  const existing = (await rows(device, 'routines')).find(
    (row) => row.isCustom === true || (row.id as number) >= CUSTOM_ID_BASE,
  )
  if (existing) return existing
  const id = await nextId(device, 'routines', CUSTOM_ID_BASE)
  await device.db.table('routines').add({
    id,
    slug: `propia-${device.id}-${opIndex}`,
    title: `Propia ${opIndex}`,
    objective: 'fuerza',
    level: 'principiante',
    description: '',
    daysCount: 1,
    isCustom: true,
  } as never)
  return (await device.db.table('routines').get(id)) as Row
}

const ensureWorkout = async (device: Device, opIndex: number): Promise<Row> => {
  const existing = (await rows(device, 'workouts'))[0]
  if (existing) return existing
  const id = await nextId(device, 'workouts')
  await device.db.table('workouts').add({
    id,
    startedAt: deviceIso(device),
    finishedAt: null,
    routineId: null,
    routineDayId: null,
    localDate: pick(mulberry32(opIndex + 1), DATE_POOL),
    notes: `w-${device.id}-${opIndex}`,
  } as never)
  return (await device.db.table('workouts').get(id)) as Row
}

const upsertByDate = async (
  device: Device,
  table: string,
  fields: (date: string) => Row,
): Promise<void> => {
  const date = pick(device.rng, DATE_POOL)
  const existing = (await rows(device, table)).find((row) => row.localDate === date)
  if (existing) {
    await device.db
      .table(table)
      .update(existing.id as never, fields(date) as never)
    return
  }
  const id = await nextId(device, table)
  await device.db.table(table).add({ id, localDate: date, ...fields(date) } as never)
}

const foodSeedId = (foodKey: string): number => {
  const index = FOOD_SEED.findIndex((food) => food.foodKey === foodKey)
  return index + 1
}

const runOperation = async (device: Device, opIndex: number): Promise<void> => {
  setTime(device)
  const rng = device.rng
  const FAMILY_TABLES = [
    'routines',
    'routineDays',
    'routineItems',
    'routineItems',
    'routineDays',
    'routineItems',
    'workouts',
    'workoutSets',
    'workoutSets',
    'sessionJournals',
    'routines',
    'workoutSets',
  ] as const
  const table =
    opIndex < TABLES.length
      ? TABLES[(opIndex + device.tableOffset) % TABLES.length]
      : rng() < 0.65
        ? pick(rng, FAMILY_TABLES)
        : pick(rng, TABLES)
  const familyParent = table === 'routines' || table === 'workouts' || table === 'routineDays'
  const actionRoll = rng()
  const action =
    actionRoll < 0.32
      ? 'create'
      : actionRoll < (familyParent ? 0.58 : 0.7)
        ? 'update'
        : 'delete'
  const iso = deviceIso(device)

  switch (table) {
    case 'routines': {
      const own = (await rows(device, 'routines')).filter(
        (row) => row.isCustom === true || (row.id as number) >= CUSTOM_ID_BASE,
      )
      if (action === 'delete' && own.length > 0) {
        const target = pick(rng, own)
        const days = (await rows(device, 'routineDays')).filter(
          (day) => day.routineId === target.id,
        )
        const dayIds = new Set(days.map((day) => day.id))
        const items = (await rows(device, 'routineItems')).filter((item) =>
          dayIds.has(item.routineDayId),
        )
        await device.db.transaction(
          'rw',
          ['routines', 'routineDays', 'routineItems', 'workouts', 'activeProgram'],
          async () => {
            await deleteRows(device, 'routineItems', items)
            await deleteRows(device, 'routineDays', days)
            const programs = (await rows(device, 'activeProgram')).filter(
              (p) => p.routineId === target.id,
            )
            await deleteRows(device, 'activeProgram', programs)
            await deleteRows(device, 'routines', [target])
          },
        )
      } else if (action === 'update' && own.length > 0) {
        const target = pick(rng, own)
        await device.db
          .table('routines')
          .update(target.id as never, { title: `Rutina ${device.id}-${opIndex}` } as never)
      } else {
        const id = await nextId(device, 'routines', CUSTOM_ID_BASE)
        await device.db.table('routines').add({
          id,
          slug: `propia-${device.id}-${opIndex}`,
          title: `Rutina ${device.id}-${opIndex}`,
          objective: pick(rng, ['fuerza', 'hipertrofia', 'resistencia']),
          level: pick(rng, ['principiante', 'intermedio', 'avanzado']),
          description: '',
          daysCount: 0,
          isCustom: true,
        } as never)
      }
      break
    }
    case 'routineDays': {
      const own = (await rows(device, 'routineDays')).filter(
        (row) => (row.routineId as number) >= CUSTOM_ID_BASE,
      )
      if (action === 'delete' && own.length > 0) {
        const target = pick(rng, own)
        const items = (await rows(device, 'routineItems')).filter(
          (item) => item.routineDayId === target.id,
        )
        await device.db.transaction('rw', ['routineDays', 'routineItems', 'workouts'], async () => {
          await deleteRows(device, 'routineItems', items)
          await deleteRows(device, 'routineDays', [target])
        })
      } else if (action === 'update' && own.length > 0) {
        const target = pick(rng, own)
        await device.db
          .table('routineDays')
          .update(target.id as never, { name: `Día ${device.id}-${opIndex}` } as never)
      } else {
        const routine = await ensureCustomRoutine(device, opIndex)
        const id = await nextId(device, 'routineDays', CUSTOM_ID_BASE)
        await device.db.table('routineDays').add({
          id,
          routineId: routine.id,
          dayIndex: Math.floor(rng() * 7),
          name: `Día ${device.id}-${opIndex}`,
        } as never)
      }
      break
    }
    case 'routineItems': {
      const own = (await rows(device, 'routineItems')).filter(
        (row) => (row.id as number) >= CUSTOM_ID_BASE,
      )
      if (action === 'delete' && own.length > 0) {
        await deleteRows(device, 'routineItems', [pick(rng, own)])
      } else if (action === 'update' && own.length > 0) {
        const target = pick(rng, own)
        await device.db.table('routineItems').update(target.id as never, {
          targetReps: [6, 8, 10, 12][Math.floor(rng() * 4)],
        } as never)
      } else {
        const days = await rows(device, 'routineDays')
        const customDays = days.filter((d) => (d.routineId as number) >= CUSTOM_ID_BASE)
        const day = customDays.length > 0 && rng() < 0.5 ? pick(rng, customDays) : { id: 10 }
        const id = await nextId(device, 'routineItems', CUSTOM_ID_BASE)
        await device.db.table('routineItems').add({
          id,
          routineDayId: day.id,
          exerciseId: pick(rng, [5, 7]),
          targetSets: 2 + Math.floor(rng() * 3),
          targetReps: [6, 8, 10, 12][Math.floor(rng() * 4)],
          restSec: 60,
          order: Math.floor(rng() * 5),
        } as never)
      }
      break
    }
    case 'workouts': {
      const existing = await rows(device, 'workouts')
      if (action === 'delete' && existing.length > 0) {
        const target = pick(rng, existing)
        const sets = (await rows(device, 'workoutSets')).filter(
          (s) => s.workoutId === target.id,
        )
        const journals = (await rows(device, 'sessionJournals')).filter(
          (j) => j.workoutId === target.id,
        )
        await device.db.transaction(
          'rw',
          ['workouts', 'workoutSets', 'sessionJournals'],
          async () => {
            await deleteRows(device, 'workoutSets', sets)
            await deleteRows(device, 'sessionJournals', journals)
            await deleteRows(device, 'workouts', [target])
          },
        )
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db
          .table('workouts')
          .update(target.id as never, { notes: `n-${device.id}-${opIndex}` } as never)
      } else {
        const id = await nextId(device, 'workouts')
        const custom = (await rows(device, 'routines')).find(
          (r) => r.isCustom === true || (r.id as number) >= CUSTOM_ID_BASE,
        )
        const useCatalog = !custom || rng() < 0.5
        if (useCatalog) {
          await device.db.table('workouts').add({
            id,
            startedAt: iso,
            finishedAt: null,
            routineId: 1,
            routineDayId: 10,
            routineSlug: 'full-body',
            dayIndex: 0,
            localDate: pick(rng, DATE_POOL),
            notes: `w-${device.id}-${opIndex}`,
          } as never)
        } else if (custom) {
          const days = (await rows(device, 'routineDays')).filter(
            (d) => d.routineId === custom.id,
          )
          const day = days.length > 0 ? pick(rng, days) : undefined
          await device.db.table('workouts').add({
            id,
            startedAt: iso,
            finishedAt: null,
            routineId: custom.id,
            routineDayId: day?.id ?? null,
            localDate: pick(rng, DATE_POOL),
            notes: `w-${device.id}-${opIndex}`,
          } as never)
        }
      }
      break
    }
    case 'workoutSets': {
      const existing = await rows(device, 'workoutSets')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'workoutSets', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('workoutSets').update(target.id as never, {
          weightKg: 40 + Math.floor(rng() * 80),
        } as never)
      } else {
        const workout = await ensureWorkout(device, opIndex)
        const id = await nextId(device, 'workoutSets')
        await device.db.table('workoutSets').add({
          id,
          workoutId: workout.id,
          exerciseId: pick(rng, [5, 7]),
          setNumber: 1,
          weightKg: 40 + Math.floor(rng() * 80),
          reps: [5, 8, 10, 12][Math.floor(rng() * 4)],
          completed: true,
          isWarmup: false,
          createdAt: iso,
        } as never)
      }
      break
    }
    case 'bodyWeight': {
      const existing = (await rows(device, 'bodyWeight')).find(
        (row) => row.localDate === pick(rng, DATE_POOL),
      )
      if (action === 'delete' && existing) {
        await deleteRows(device, 'bodyWeight', [existing])
      } else if (existing) {
        if (action === 'update') {
          await device.db.table('bodyWeight').update(existing.id as never, {
            weightKg: 65 + Math.round(rng() * 20),
            note: `bw-${device.id}-${opIndex}`,
          } as never)
        } else {
          await upsertByDate(device, 'bodyWeight', () => ({
            weightKg: 65 + Math.round(rng() * 20),
            note: `bw-${device.id}-${opIndex}`,
            createdAt: iso,
          }))
        }
      } else if (action !== 'delete' || rng() < 0.5) {
        await upsertByDate(device, 'bodyWeight', () => ({
          weightKg: 65 + Math.round(rng() * 20),
          note: `bw-${device.id}-${opIndex}`,
          createdAt: iso,
        }))
      }
      break
    }
    case 'profile': {
      const existing = await device.db.table('profile').get(1)
      if (action === 'delete' && existing) {
        await deleteRows(device, 'profile', [existing as Row])
      } else if (existing) {
        await device.db.table('profile').update(1 as never, {
          displayName: `Atleta ${device.id}-${opIndex}`,
          weeklyGoal: 2 + Math.floor(rng() * 4),
        } as never)
      } else {
        await device.db.table('profile').put({
          id: 1,
          displayName: `Atleta ${device.id}-${opIndex}`,
          weeklyGoal: 2 + Math.floor(rng() * 4),
          createdAt: iso,
          userId: 'local-user',
        } as never)
      }
      break
    }
    case 'bodyMeasurements': {
      const existing = (await rows(device, 'bodyMeasurements')).find(
        (row) => row.localDate === pick(rng, DATE_POOL),
      )
      if (action === 'delete' && existing) await deleteRows(device, 'bodyMeasurements', [existing])
      else {
        await upsertByDate(device, 'bodyMeasurements', () => ({
          values: { cintura: 70 + Math.round(rng() * 20) },
          createdAt: iso,
        }))
      }
      break
    }
    case 'skinfolds': {
      const existing = (await rows(device, 'skinfolds')).find(
        (row) => row.localDate === pick(rng, DATE_POOL),
      )
      if (action === 'delete' && existing) await deleteRows(device, 'skinfolds', [existing])
      else {
        await upsertByDate(device, 'skinfolds', () => ({
          sex: pick(rng, ['male', 'female']),
          age: 20 + Math.floor(rng() * 30),
          weightKg: 70,
          sites: { abdominal: 10 + Math.round(rng() * 10) },
          createdAt: iso,
        }))
      }
      break
    }
    case 'dailySteps': {
      const existing = (await rows(device, 'dailySteps')).find(
        (row) => row.localDate === pick(rng, DATE_POOL),
      )
      if (action === 'delete' && existing) await deleteRows(device, 'dailySteps', [existing])
      else {
        await upsertByDate(device, 'dailySteps', () => ({
          steps: 4000 + Math.floor(rng() * 12000),
          distanceKm: 3 + Math.round(rng() * 8),
          calories: 150 + Math.floor(rng() * 400),
          source: 'manual',
          syncedAt: iso,
        }))
      }
      break
    }
    case 'foods': {
      const existing = await rows(device, 'foods')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'foods', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('foods').update(target.id as never, {
          kcal: 100 + Math.floor(rng() * 300),
          name: `Comida ${device.id}-${opIndex}`,
        } as never)
      } else {
        const id = await nextId(device, 'foods')
        await device.db.table('foods').add({
          id,
          name: `Comida ${device.id}-${opIndex}`,
          foodKey: `custom-${device.id}-${opIndex}`,
          kcal: 100 + Math.floor(rng() * 300),
          proteinG: 10,
          carbsG: 20,
          fatG: 5,
          category: 'otro',
        } as never)
      }
      break
    }
    case 'mealEntries': {
      const existing = await rows(device, 'mealEntries')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'mealEntries', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('mealEntries').update(target.id as never, {
          note: `meal-${device.id}-${opIndex}`,
        } as never)
      } else {
        const id = await nextId(device, 'mealEntries')
        await device.db.table('mealEntries').add({
          id,
          localDate: pick(rng, DATE_POOL),
          mealType: pick(rng, ['desayuno', 'almuerzo', 'cena', 'snack']),
          createdAt: iso,
          items: [
            {
              foodId: foodSeedId('chickenBreast'),
              foodKey: 'chickenBreast',
              grams: 100,
              kcal: 165,
              proteinG: 31,
              carbsG: 0,
              fatG: 3.6,
            },
          ],
        } as never)
      }
      break
    }
    case 'sessionJournals': {
      const existing = await rows(device, 'sessionJournals')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'sessionJournals', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('sessionJournals').update(target.id as never, {
          mood: 1 + Math.floor(rng() * 5),
        } as never)
      } else {
        const workout = await ensureWorkout(device, opIndex)
        const id = await nextId(device, 'sessionJournals')
        await device.db.table('sessionJournals').add({
          id,
          workoutId: workout.id,
          energy: 3 + Math.floor(rng() * 3),
          sleep: 3 + Math.floor(rng() * 3),
          mood: 3 + Math.floor(rng() * 3),
          soreness: 1 + Math.floor(rng() * 4),
          createdAt: iso,
        } as never)
      }
      break
    }
    case 'benchmarkResults': {
      const existing = await rows(device, 'benchmarkResults')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'benchmarkResults', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('benchmarkResults').update(target.id as never, {
          weightKg: 60 + Math.floor(rng() * 80),
        } as never)
      } else {
        const id = await nextId(device, 'benchmarkResults')
        await device.db.table('benchmarkResults').add({
          id,
          exercise: pick(rng, ['sentadilla', 'banca', 'peso_muerto', 'press_militar']),
          weightKg: 60 + Math.floor(rng() * 80),
          reps: 1 + Math.floor(rng() * 5),
          e1rm: 80 + Math.floor(rng() * 100),
          testedAt: iso,
        } as never)
      }
      break
    }
    case 'periodizationPlans': {
      const existing = await rows(device, 'periodizationPlans')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'periodizationPlans', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('periodizationPlans').update(target.id as never, {
          name: `Plan ${device.id}-${opIndex}`,
        } as never)
      } else {
        const id = await nextId(device, 'periodizationPlans')
        await device.db.table('periodizationPlans').add({
          id,
          name: `Plan ${device.id}-${opIndex}`,
          startDate: pick(rng, DATE_POOL),
          mesocycles: [],
          isActive: false,
          createdAt: iso,
        } as never)
      }
      break
    }
    case 'workoutTemplates': {
      const existing = (await rows(device, 'workoutTemplates')).filter(
        (row) => row.isBuiltIn !== true,
      )
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'workoutTemplates', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('workoutTemplates').update(target.id as never, {
          name: `Tpl ${device.id}-${opIndex}`,
        } as never)
      } else {
        const id = await nextId(device, 'workoutTemplates')
        await device.db.table('workoutTemplates').add({
          id,
          name: `Tpl ${device.id}-${opIndex}`,
          description: '',
          category: 'express',
          totalMinutes: 10 + Math.floor(rng() * 30),
          exercises: [],
          isBuiltIn: false,
          createdAt: iso,
        } as never)
      }
      break
    }
    case 'supplements': {
      const existing = await rows(device, 'supplements')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'supplements', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('supplements').update(target.id as never, {
          active: rng() < 0.5,
          lastCheckedAt: iso,
        } as never)
      } else {
        const id = await nextId(device, 'supplements')
        await device.db.table('supplements').add({
          id,
          name: `Sup ${device.id}-${opIndex}`,
          dose: '5g',
          frequency: 'diario',
          active: rng() < 0.5,
          createdAt: iso,
        } as never)
      }
      break
    }
    case 'achievementClaims': {
      const existing = await rows(device, 'achievementClaims')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'achievementClaims', [pick(rng, existing)])
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await device.db.table('achievementClaims').update(target.id as never, {
          criteriaVersion: `v${1 + Math.floor(rng() * 3)}`,
        } as never)
      } else {
        const slot = opIndex % 6
        const claimKey = `conv-${slot}:once`
        const present = existing.find((row) => row.claimKey === claimKey)
        if (present) {
          await device.db.table('achievementClaims').update(present.id as never, {
            earnedLocalDate: pick(rng, DATE_POOL),
          } as never)
        } else {
          await device.db.table('achievementClaims').add({
            achievementId: `conv-${slot}`,
            claimKey,
            cycleKey: 'once',
            earnedLocalDate: pick(rng, DATE_POOL),
            criteriaVersion: 'v1',
            createdAt: iso,
          } as never)
        }
      }
      break
    }
    case 'activeProgram': {
      const existing = await device.db.table('activeProgram').get(1)
      if (action === 'delete' && existing) {
        await deleteRows(device, 'activeProgram', [existing as Row])
      } else if (existing) {
        await device.db.table('activeProgram').put({
          ...(existing as Row),
          startDate: pick(rng, DATE_POOL),
          weekdays: [1, 3, 5].slice(0, 1 + Math.floor(rng() * 3)),
        } as never)
      } else {
        await device.db.table('activeProgram').put({
          id: 1,
          routineId: 1,
          routineSlug: 'full-body',
          startDate: pick(rng, DATE_POOL),
          weekdays: [1, 3, 5],
          createdAt: iso,
        } as never)
      }
      break
    }
    case 'exerciseNotes': {
      const existing = await rows(device, 'exerciseNotes')
      if (action === 'delete' && existing.length > 0) {
        await deleteRows(device, 'exerciseNotes', [pick(rng, existing)])
      } else {
        const exerciseId = pick(rng, [5, 7])
        await device.db.table('exerciseNotes').put({
          exerciseId,
          note: `nota-${device.id}-${opIndex}`,
        } as never)
      }
      break
    }
    case 'meta': {
      const key = pick(
        rng,
        SYNCED_META_KEYS.filter((candidate) => candidate !== 'periodization.activeUid'),
      )
      const existing = await device.db.table('meta').get(key)
      if (action === 'delete' && existing) {
        await deleteRows(device, 'meta', [existing as Row])
      } else if (key === 'stepsGoal') {
        await device.db.table('meta').put({ key, value: String(6000 + Math.floor(rng() * 6000)) } as never)
      } else if (key === 'profileName') {
        await device.db.table('meta').put({ key, value: `Nombre ${device.id}-${opIndex}` } as never)
      } else {
        await device.db.table('meta').put({
          key,
          value: JSON.stringify({ device: device.id, op: opIndex }),
        } as never)
      }
      break
    }
    default:
      break
  }
  device.operations += 1
}


const customExerciseIdOf = (device: Device): number =>
  device.id === 'A' ? 5001 : device.id === 'B' ? 5002 : 5003

const exercisePoolOf = (device: Device): number[] => [5, 7, customExerciseIdOf(device)]

const ensureCustomRoutineLive = async (device: Device, opIndex: number): Promise<Row | undefined> => {
  const own = (await rows(device, 'routines')).find(
    (row) => row.isCustom === true || (row.id as number) >= CUSTOM_ID_BASE,
  )
  if (own) return own
  const draft = {
    slug: `propia-${device.id}-${opIndex}`,
    title: `Rutina ${device.id}-${opIndex}`,
    objective: 'fuerza' as const,
    level: 'principiante' as const,
    description: '',
    days: [
      {
        name: `Día ${device.id}-${opIndex}`,
        items: [
          {
            exerciseId: pick(device.rng, exercisePoolOf(device)),
            targetSets: 3,
            targetReps: 8,
            restSec: 60,
            order: 1,
          },
        ],
      },
    ],
  }
  await routineRepo.createRoutine(draft)
  return (await rows(device, 'routines')).find((row) => row.slug === draft.slug)
}

const runRepositoryOperation = async (device: Device, opIndex: number): Promise<void> => {
  setActiveDeviceDb(device.db)
  setTime(device)
  const rng = device.rng
  const FAMILY_TABLES = [
    'routines',
    'routineDays',
    'routineItems',
    'routineItems',
    'routineDays',
    'routineItems',
    'workouts',
    'workoutSets',
    'workoutSets',
    'sessionJournals',
    'routines',
    'workoutSets',
  ] as const
  const table =
    opIndex < TABLES.length
      ? TABLES[(opIndex + device.tableOffset) % TABLES.length]
      : rng() < 0.7
        ? pick(rng, FAMILY_TABLES)
        : pick(rng, TABLES)
  const role = rng()
  const action = role < 0.38 ? 'create' : role < 0.72 ? 'update' : 'delete'
  const iso = deviceIso(device)
  const customExerciseId = customExerciseIdOf(device)
  const pool = exercisePoolOf(device)
  const dates = DATE_POOL

  switch (table) {
    case 'routines': {
      const own = (await rows(device, 'routines')).filter(
        (row) => row.isCustom === true || (row.id as number) >= CUSTOM_ID_BASE,
      )
      if (action === 'delete' && own.length > 0) {
        await routineRepo.deleteRoutine(pick(rng, own).id as number)
      } else if (action === 'update' && own.length > 0) {
        const target = pick(rng, own)
        const days = (await routineRepo.getDays(target.id as number)).sort(
          (a, b) => a.dayIndex - b.dayIndex,
        )
        let drafts = await Promise.all(
          days.map(async (day) => ({
            name: day.name,
            ...(day.basedOnDayId !== undefined ? { basedOnDayId: day.basedOnDayId } : {}),
            ...(day.nameAuto ? { nameAuto: day.nameAuto } : {}),
            items: (await routineRepo.getItems(day.id)).map((item) => ({
              exerciseId: item.exerciseId,
              targetSets: item.targetSets,
              targetReps: item.targetReps,
              restSec: item.restSec,
              order: item.order,
              ...(item.supersetGroup ? { supersetGroup: item.supersetGroup } : {}),
              ...(item.notes ? { notes: item.notes } : {}),
            })),
          })),
        )
        if (rng() < 0.45) {
          // Reordena días e ítems (updateRoutine recrea días con ids nuevos).
          drafts = drafts.reverse().map((d) => ({ ...d, items: [...d.items].reverse() }))
        }
        if (rng() < 0.35) drafts.push({
          name: `Día nuevo ${device.id}-${opIndex}`,
          items: [{
            exerciseId: pick(rng, pool),
            targetSets: 2 + Math.floor(rng() * 3),
            targetReps: [6, 8, 10, 12][Math.floor(rng() * 4)],
            restSec: 60,
            order: 1,
          }],
        })
        if (rng() < 0.3 && drafts.length > 0) {
          const idx = Math.floor(rng() * drafts.length)
          drafts[idx] = { ...drafts[idx], name: `Día editado ${device.id}-${opIndex}` }
        }
        if (rng() < 0.25 && drafts.length > 1) drafts = drafts.slice(0, drafts.length - 1)
        if (drafts.length === 0) drafts = [{ name: `Día ${device.id}-${opIndex}`, items: [] }]
        const newItems = drafts.map((d) => ({
          ...d,
          items: d.items.length > 0 ? d.items.map((it, ii) => ({ ...it, order: ii + 1 })) : [{
            exerciseId: pick(rng, pool),
            targetSets: 3,
            targetReps: 8,
            restSec: 60,
            order: 1,
          }],
        }))
        await routineRepo.updateRoutine(target.id as number, {
          slug: target.slug as string,
          title: `Rutina ${device.id}-${opIndex}`,
          objective: target.objective as never,
          level: target.level as never,
          description: String(target.description ?? ''),
          days: newItems,
        })
      } else {
        const draft = {
          slug: `propia-${device.id}-${opIndex}`,
          title: `Rutina ${device.id}-${opIndex}`,
          objective: pick(rng, ['fuerza', 'volumen', 'resistencia'] as const),
          level: pick(rng, ['principiante', 'intermedio', 'avanzado'] as const),
          description: '',
          days: Array.from({ length: 1 + Math.floor(rng() * 2) }, (_, dayIndex) => ({
            name: `Día ${device.id}-${opIndex}-${dayIndex}`,
            items: Array.from({ length: 1 + Math.floor(rng() * 3) }, (_, ii) => ({
              exerciseId: pick(rng, pool),
              targetSets: 2 + Math.floor(rng() * 3),
              targetReps: [6, 8, 10, 12][Math.floor(rng() * 4)],
              restSec: 60,
              order: ii + 1,
            })),
          })),
        }
        await routineRepo.createRoutine(draft)
      }
      break
    }
    case 'routineDays': {
      const own = (await rows(device, 'routines')).filter(
        (row) => row.isCustom === true || (row.id as number) >= CUSTOM_ID_BASE,
      )
      if (own.length === 0) {
        await ensureCustomRoutineLive(device, opIndex)
        break
      }
      const target = pick(rng, own)
      const days = (await routineRepo.getDays(target.id as number)).sort(
        (a, b) => a.dayIndex - b.dayIndex,
      )
      let drafts = await Promise.all(
        days.map(async (day) => ({
          name: day.name,
          items: (await routineRepo.getItems(day.id)).map((item) => ({
            exerciseId: item.exerciseId,
            targetSets: item.targetSets,
            targetReps: item.targetReps,
            restSec: item.restSec,
            order: item.order,
          })),
        })),
      )
      if (action === 'delete' && drafts.length > 1) drafts = drafts.slice(0, drafts.length - 1)
      else if (action === 'delete') drafts = [{ name: `Día ${device.id}-${opIndex}`, items: [] }]
      else if (action === 'update' && drafts.length > 1) drafts = drafts.reverse()
      else drafts.push({
        name: `Día ${device.id}-${opIndex}`,
        items: [{
          exerciseId: pick(rng, pool),
          targetSets: 3,
          targetReps: 8,
          restSec: 60,
          order: 1,
        }],
      })
      await routineRepo.updateRoutine(target.id as number, {
        slug: target.slug as string,
        title: String(target.title ?? ''),
        objective: target.objective as never,
        level: target.level as never,
        description: String(target.description ?? ''),
        days: drafts.map((d) => ({
          ...d,
          items: d.items.length > 0 ? d.items : [{
            exerciseId: pick(rng, pool),
            targetSets: 2,
            targetReps: 10,
            restSec: 60,
            order: 1,
          }],
        })),
      })
      break
    }
    case 'routineItems': {
      const days = await rows(device, 'routineDays')
      const customDays = days.filter((d) => (d.routineId as number) >= CUSTOM_ID_BASE)
      const items = (await rows(device, 'routineItems')).filter(
        (row) => (row.id as number) >= CUSTOM_ID_BASE,
      )
      if (action === 'delete' && items.length > 0) {
        await routineRepo.removeItem(pick(rng, items).id as number)
      } else if (action === 'update' && customDays.length > 0) {
        const day = pick(rng, customDays)
        const dayItems = (await routineRepo.getItems(day.id as number)).sort(
          (a, b) => a.order - b.order,
        )
        if (dayItems.length > 1) {
          await routineRepo.reorderItems(
            day.id as number,
            dayItems.map((it) => it.id).reverse(),
          )
        } else {
          await routineRepo.addItem(day.id as number, {
            exerciseId: pick(rng, pool),
            targetSets: 3,
            targetReps: 8,
            restSec: 60,
          })
        }
      } else {
        const day =
          customDays.length > 0 && rng() < 0.6
            ? pick(rng, customDays)
            : { id: 10 }
        await routineRepo.addItem(day.id as number, {
          exerciseId: pick(rng, pool),
          targetSets: 2 + Math.floor(rng() * 3),
          targetReps: [6, 8, 10, 12][Math.floor(rng() * 4)],
          restSec: 60,
        })
      }
      break
    }
    case 'workouts': {
      const existing = await rows(device, 'workouts')
      if (action === 'delete' && existing.length > 0) {
        const sorted = [...existing].sort((a, b) => (a.id as number) - (b.id as number))
        const target = rng() < 0.6 ? sorted[sorted.length - 1] : pick(rng, sorted)
        await deleteWorkoutSession(target.id as number)
      } else if (action === 'update' && existing.length > 0) {
        const target = pick(rng, existing)
        await workoutRepo.update(target.id as number, { notes: `n-${device.id}-${opIndex}` })
        const sets = await workoutSetRepo.getByWorkout(target.id as number)
        if (sets.length > 0 && rng() < 0.7) {
          const set = pick(rng, sets)
          await workoutSetRepo.update(set.id, {
            weightKg: 30 + Math.floor(rng() * 90),
            reps: [5, 8, 10, 12][Math.floor(rng() * 4)],
          })
        }
        if (rng() < 0.35) {
          await sessionJournalRepo.upsert({
            workoutId: target.id as number,
            energy: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
            sleep: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
            mood: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
            soreness: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
          })
        }
      } else {
        const custom = (await rows(device, 'routines')).filter(
          (row) =>
            (row.isCustom === true || (row.id as number) >= CUSTOM_ID_BASE) &&
            (row.id as number) !== 1,
        )
        let routineId: number | null = null
        let routineDayId: number | null = null
        if (custom.length > 0 && rng() < 0.5) {
          const routine = pick(rng, custom)
          const days = (await routineRepo.getDays(routine.id as number))
          if (days.length > 0) {
            routineId = routine.id as number
            routineDayId = days.sort((a, b) => a.dayIndex - b.dayIndex)[0].id
          }
        }
        if (routineId === null && rng() < 0.7) {
          routineId = 1
          routineDayId = 10
        }
        const id = await workoutRepo.create({
          startedAt: iso,
          finishedAt: rng() < 0.3 ? iso : null,
          routineId,
          routineDayId,
          localDate: pick(rng, dates),
          notes: `w-${device.id}-${opIndex}`,
        })
        const count = 1 + Math.floor(rng() * 2)
        for (let i = 0; i < count; i += 1) {
          await workoutSetRepo.create({
            workoutId: id,
            exerciseId: pick(rng, pool),
            setNumber: i + 1,
            weightKg: 30 + Math.floor(rng() * 90),
            reps: [5, 8, 10, 12][Math.floor(rng() * 4)],
            completed: true,
            isWarmup: false,
            createdAt: iso,
          })
        }
      }
      break
    }
    case 'workoutSets': {
      let existing = await rows(device, 'workoutSets')
      if (action === 'create' || existing.length === 0) {
        let workouts = await rows(device, 'workouts')
        let workoutId: number
        if (workouts.length === 0) {
          workoutId = await workoutRepo.create({
            startedAt: iso,
            finishedAt: null,
            routineId: null,
            routineDayId: null,
            localDate: pick(rng, dates),
            notes: `w-${device.id}-${opIndex}`,
          })
        } else {
          workoutId = pick(rng, workouts).id as number
        }
        await workoutSetRepo.create({
          workoutId,
          exerciseId: pick(rng, pool),
          setNumber: 1 + Math.floor(rng() * 5),
          weightKg: 30 + Math.floor(rng() * 90),
          reps: [5, 8, 10, 12][Math.floor(rng() * 4)],
          completed: true,
          isWarmup: false,
          createdAt: iso,
        })
      } else if (action === 'update') {
        const target = pick(rng, existing)
        await workoutSetRepo.update(target.id as number, {
          weightKg: 30 + Math.floor(rng() * 90),
          reps: [5, 8, 10, 12][Math.floor(rng() * 4)],
        })
      } else {
        existing = await rows(device, 'workoutSets')
        if (existing.length > 0) {
          await workoutSetRepo.delete(pick(rng, existing).id as number)
        }
      }
      break
    }
    case 'sessionJournals': {
      const existing = await rows(device, 'sessionJournals')
      if (action === 'delete' && existing.length > 0) {
        const target = pick(rng, existing)
        await sessionJournalRepo.delete(target.workoutId as number)
      } else {
        let workouts = await rows(device, 'workouts')
        if (workouts.length === 0) {
          const id = await workoutRepo.create({
            startedAt: iso,
            finishedAt: null,
            routineId: null,
            routineDayId: null,
            localDate: pick(rng, dates),
            notes: `w-${device.id}-${opIndex}`,
          })
          workouts = await rows(device, 'workouts')
          void id
        }
        const workout = pick(rng, workouts)
        await sessionJournalRepo.upsert({
          workoutId: workout.id as number,
          energy: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
          sleep: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
          mood: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
          soreness: (1 + Math.floor(rng() * 5)) as 1 | 2 | 3 | 4 | 5,
        })
      }
      break
    }
    case 'bodyWeight': {
      const existing = await rows(device, 'bodyWeight')
      if (action === 'delete' && existing.length > 0) {
        await bodyWeightRepo.delete(pick(rng, existing).id as number)
      } else {
        await bodyWeightRepo.upsert({
          localDate: pick(rng, dates),
          weightKg: 60 + Math.round(rng() * 25),
          note: `bw-${device.id}-${opIndex}`,
        })
      }
      break
    }
    case 'bodyMeasurements': {
      const existing = await rows(device, 'bodyMeasurements')
      if (action === 'delete' && existing.length > 0) {
        await bodyMeasurementRepo.delete(pick(rng, existing).id as number)
      } else {
        await bodyMeasurementRepo.upsert({
          localDate: pick(rng, dates),
          values: { cintura: 65 + Math.round(rng() * 25) },
        })
      }
      break
    }
    case 'skinfolds': {
      const existing = await rows(device, 'skinfolds')
      if (action === 'delete' && existing.length > 0) {
        await skinfoldRepo.delete(pick(rng, existing).id as number)
      } else {
        await skinfoldRepo.upsert({
          localDate: pick(rng, dates),
          sex: pick(rng, ['male', 'female'] as const),
          age: 20 + Math.floor(rng() * 30),
          weightKg: 70,
          sites: { abdominal: 8 + Math.round(rng() * 15) },
        })
      }
      break
    }
    case 'dailySteps': {
      const existing = await rows(device, 'dailySteps')
      if (action === 'delete' && existing.length > 0) {
        await stepRepo.delete(pick(rng, existing).id as number)
      } else {
        await stepRepo.upsert({
          localDate: pick(rng, dates),
          steps: 3000 + Math.floor(rng() * 12000),
          distanceKm: 2 + Math.round(rng() * 8),
          calories: 120 + Math.floor(rng() * 400),
          source: 'manual',
        })
      }
      break
    }
    case 'profile': {
      await profileRepo.ensure()
      await profileRepo.update({
        displayName: `Atleta ${device.id}-${opIndex}`,
        weeklyGoal: 2 + Math.floor(rng() * 4),
      })
      break
    }
    case 'foods': {
      const existing = await rows(device, 'foods')
      if (action === 'delete' && existing.length > 0) {
        await foodRepo.delete(pick(rng, existing).id as number)
      } else {
        await foodRepo.add({
          name: `Comida ${device.id}-${opIndex}`,
          foodKey: `custom-${device.id}-${opIndex}`,
          kcal: 100 + Math.floor(rng() * 300),
          proteinG: 5 + Math.floor(rng() * 20),
          carbsG: 10 + Math.floor(rng() * 30),
          fatG: 2 + Math.floor(rng() * 12),
          category: 'otro',
        })
      }
      break
    }
    case 'mealEntries': {
      const existing = await rows(device, 'mealEntries')
      if (action === 'delete' && existing.length > 0) {
        await mealRepo.delete(pick(rng, existing).id as number)
      } else {
        const foods = await rows(device, 'foods')
        const useCustom = foods.length > 0 && rng() < 0.65
        const seedFood = FOODS[Math.floor(rng() * FOODS.length)]
        const seedId = FOODS.findIndex((f) => f.foodKey === seedFood.foodKey) + 1
        const item = useCustom
          ? {
              foodId: pick(rng, foods).id as number,
              foodKey: String(pick(rng, foods).foodKey),
              grams: 50 + Math.floor(rng() * 150),
              kcal: 120 + Math.floor(rng() * 300),
              proteinG: 8 + Math.floor(rng() * 20),
              carbsG: 10 + Math.floor(rng() * 40),
              fatG: 3 + Math.floor(rng() * 10),
            }
          : {
              foodId: seedId,
              foodKey: seedFood.foodKey,
              grams: 100,
              kcal: seedFood.kcal,
              proteinG: seedFood.proteinG,
              carbsG: seedFood.carbsG,
              fatG: seedFood.fatG,
            }
        // Evita foodKey e id de alimentos distintos en la misma fila.
        if (useCustom) {
          const food = pick(rng, foods)
          item.foodId = food.id as number
          item.foodKey = String(food.foodKey)
        }
        await mealRepo.add({
          localDate: pick(rng, dates),
          mealType: pick(rng, ['desayuno', 'almacen', 'cena', 'snack'] as never[]) as never,
          items: [item],
          note: `meal-${device.id}-${opIndex}`,
        })
      }
      break
    }
    case 'activeProgram': {
      if (action === 'delete') {
        await activeProgramRepo.clear()
      } else {
        const custom = (await rows(device, 'routines')).filter(
          (row) => row.isCustom === true || (row.id as number) >= CUSTOM_ID_BASE,
        )
        const useCustom = custom.length > 0 && rng() < 0.5
        const routineId = useCustom ? (pick(rng, custom).id as number) : 1
        await activeProgramRepo.set({
          routineId,
          startDate: pick(rng, dates),
          weekdays: [1, 3, 5].slice(0, 1 + Math.floor(rng() * 3)),
          createdAt: iso,
        })
      }
      break
    }
    case 'meta': {
      const key = pick(
        rng,
        SYNCED_META_KEYS.filter((candidate) => candidate !== 'periodization.activeUid'),
      )
      const value =
        key === 'stepsGoal'
          ? String(6000 + Math.floor(rng() * 6000))
          : key === 'profileName'
            ? `Nombre ${device.id}-${opIndex}`
            : JSON.stringify({ device: device.id, op: opIndex })
      await metaRepo.set(key as never, value)
      break
    }
    case 'exerciseNotes': {
      const exerciseId = pick(rng, [5, 7])
      await exerciseNoteRepo.set(exerciseId, `nota-${device.id}-${opIndex}`)
      break
    }
    case 'benchmarkResults': {
      await benchmarkRepo.add({
        exercise: pick(rng, ['sentadilla', 'banca', 'peso_muerto', 'press_militar'] as const),
        weightKg: 50 + Math.floor(rng() * 100),
        reps: 1 + Math.floor(rng() * 5),
      } as never)
      break
    }
    case 'periodizationPlans': {
      const existing = await rows(device, 'periodizationPlans')
      if (action === 'delete' && existing.length > 0) {
        await periodizationRepo.delete(pick(rng, existing).id as number)
      } else if (action === 'update' && existing.length > 0) {
        await periodizationRepo.update(pick(rng, existing).id as number, {
          name: `Plan ${device.id}-${opIndex}`,
        })
      } else {
        await periodizationRepo.create({
          name: `Plan ${device.id}-${opIndex}`,
          startDate: pick(rng, dates),
          mesocycles: [],
          isActive: false,
        } as never)
      }
      break
    }
    case 'workoutTemplates': {
      const existing = (await rows(device, 'workoutTemplates')).filter(
        (row) => row.isBuiltIn !== true,
      )
      if (action === 'delete' && existing.length > 0) {
        await workoutTemplateRepo.delete(pick(rng, existing).id as number)
      } else if (action === 'update' && existing.length > 0) {
        await workoutTemplateRepo.update(pick(rng, existing).id as number, {
          name: `Tpl ${device.id}-${opIndex}`,
        })
      } else {
        await workoutTemplateRepo.create({
          name: `Tpl ${device.id}-${opIndex}`,
          description: '',
          category: 'express',
          totalMinutes: 10 + Math.floor(rng() * 30),
          exercises: [],
          isBuiltIn: false,
        })
      }
      break
    }
    case 'supplements': {
      const existing = (await rows(device, 'supplements')).filter(
        (row) => !String(row.name ?? '').startsWith('Proteina') && !String(row.name ?? '').startsWith('Creatina'),
      )
      if (action === 'delete' && existing.length > 0) {
        await supplementRepo.delete(pick(rng, existing).id as number)
      } else if (action === 'update' && existing.length > 0) {
        await supplementRepo.update(pick(rng, existing).id as number, {
          active: rng() < 0.5,
          lastCheckedAt: iso,
        })
      } else {
        await supplementRepo.add({
          name: `Sup ${device.id}-${opIndex}`,
          dose: '5g',
          frequency: 'diario',
          active: rng() < 0.5,
        })
      }
      break
    }
    case 'achievementClaims': {
      const claimKey = `conv-${device.id}-${opIndex}`
      await achievementClaimRepo.claimIfAbsent([
        {
          achievementId: `conv-${opIndex % 6}`,
          claimKey,
          cycleKey: 'once',
          earnedLocalDate: pick(rng, dates),
          criteriaVersion: 'v1',
        },
      ])
      break
    }
    default:
      break
  }
  device.operations += 1
  void customExerciseId
}

const wrapTransportFailure = (device: Device): void => {
  if (!device.online) throw new SyncPushTransportError('offline', 'offline')
  if (device.networkCuts && device.netRng() < 0.1) {
    throw new TypeError('Failed to fetch')
  }
}

const makeDeviceTransports = (device: Device, server: ConvergenceServer, accountId: string) => {
  const push = {
    async push(rowsToPush: SyncPushRow[]) {
      wrapTransportFailure(device)
      const response = await server.push(accountId, rowsToPush)
      if (device.networkCuts && device.netRng() < 0.06) {
        throw new TypeError('Failed to fetch')
      }
      return response
    },
  }
  const pull = {
    async pull(cursors: Record<string, number>, options: { limit: number }) {
      wrapTransportFailure(device)
      const result = await server.pull(accountId, cursors, options.limit)
      if (device.networkCuts && device.netRng() < 0.06) {
        throw new TypeError('Failed to fetch')
      }
      return result
    },
  }
  return { push, pull }
}

const liveOutboxCount = async (device: Device): Promise<number> => {
  const outbox = (await device.db.table('syncOutbox').toArray()) as SyncOutboxRow[]
  return outbox.filter((row) => row.status === 'pending' || row.status === 'failed').length
}

const retryCount = async (device: Device): Promise<number> => {
  const states = (await device.db.table('syncState').toArray()) as SyncStateRow[]
  return states.filter((row) => row.pullRetry).length
}

const syncDevice = async (
  device: Device,
  server: ConvergenceServer,
  accountId: string,
  pageSize: number,
  options: { killOnPage?: boolean } = {},
) => {
  if (device.closed) await reopenDevice(device)
  setTime(device)
  device.clockMs += 2000
  setTime(device)
  const transports = makeDeviceTransports(device, server, accountId)
  const session = acctSession(accountId)
  const baseDeps = {
    db: device.db,
    getSession: async () => session,
    isSessionValid: () => true,
    isActiveWorkout: () => false,
    isReadOnly: () => false,
    isResetInProgress: () => false,
    isRestoreInProgress: () => false,
    accountsEnabled: () => true,
    now: () => new Date(device.clockMs),
    ownerId: `conv-${device.id}`,
  }
  let killed = false
  const pushEngine = createPushEngine({ ...baseDeps, transport: transports.push, jitterMs: () => 0 })
  const pullEngine = createPullEngine({
    ...baseDeps,
    transport: transports.pull,
    pageSize,
    ...(options.killOnPage
      ? {
          beforePageApply: (_rows: SyncPullRow[], pageIndex: number) => {
            if (killed || pageIndex !== 0) return
            killed = true
            closeDevice(device)
          },
        }
      : {}),
  })
  device.syncCalls += 1
  const pushResult = await pushEngine.push()
  let pullResult = null
  if (!device.closed) {
    try {
      pullResult = await pullEngine.pull()
    } catch {
      pullResult = null
    }
  }
  if (killed || device.closed) await reopenDevice(device)
  return { pushResult, pullResult }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

const normalizeRow = (
  table: string,
  row: Row,
  ctx: {
    exerciseSlug: Map<number, string>
    routineRef: Map<number, string>
    dayRef: Map<number, string>
    workoutRef: Map<number, string>
    foodRef: Map<number, string>
  },
): Row => {
  const out: Row = { ...row }
  delete out.id
  const kind = identityKindOf(table)
  const key = recordIdentity(table, row)
  if (kind !== 'uid') delete out.uid
  if (table === 'supplements' && key?.startsWith('seed:')) delete out.uid
  delete out.routineLinkUid
  delete out.routineDayLinkUid
  if (table === 'profile') {
    delete out.uid
    delete out.userId
  }
  const exSlug = (id: unknown): string =>
    typeof id === 'number' ? `ex:${ctx.exerciseSlug.get(id) ?? id}` : `ex:${String(id)}`
  switch (table) {
    case 'routineDays':
      out.routineRef = ctx.routineRef.get(row.routineId as number) ?? `missing:${String(row.routineId)}`
      delete out.routineId
      break
    case 'routineItems':
      out.routineDayRef = ctx.dayRef.get(row.routineDayId as number) ?? `missing:${String(row.routineDayId)}`
      out.exerciseRef = exSlug(row.exerciseId)
      delete out.routineDayId
      delete out.exerciseId
      break
    case 'workouts': {
      out.routineRef =
        row.routineId === null || row.routineId === undefined
          ? null
          : (ctx.routineRef.get(row.routineId as number) ?? `missing:${String(row.routineId)}`)
      out.routineDayRef =
        row.routineDayId === null || row.routineDayId === undefined
          ? null
          : (ctx.dayRef.get(row.routineDayId as number) ?? `missing:${String(row.routineDayId)}`)
      delete out.routineId
      delete out.routineDayId
      for (const snapshotKey of ['muscleSnapshot', 'planSnapshot']) {
        const snap = out[snapshotKey]
        if (!snap || typeof snap !== 'object' || Array.isArray(snap)) continue
        const normalized: Row = {}
        for (const [exerciseKey, value] of Object.entries(snap as Row)) {
          const id = Number(exerciseKey)
          normalized[exSlug(Number.isInteger(id) ? id : exerciseKey)] = value
        }
        out[snapshotKey] = normalized
      }
      break
    }
    case 'workoutSets':
      out.workoutRef = ctx.workoutRef.get(row.workoutId as number) ?? `missing:${String(row.workoutId)}`
      out.exerciseRef = exSlug(row.exerciseId)
      delete out.workoutId
      delete out.exerciseId
      break
    case 'sessionJournals':
      out.workoutRef = ctx.workoutRef.get(row.workoutId as number) ?? `missing:${String(row.workoutId)}`
      delete out.workoutId
      break
    case 'mealEntries': {
      const items = Array.isArray(row.items) ? (row.items as Row[]) : []
      out.items = items.map((item) => {
        const copy: Row = { ...item }
        delete copy.foodId
        return copy
      })
      break
    }
    case 'activeProgram':
      out.routineRef = ctx.routineRef.get(row.routineId as number) ?? `missing:${String(row.routineId)}`
      delete out.routineId
      break
    case 'exerciseNotes':
      out.exerciseRef = exSlug(row.exerciseId)
      delete out.exerciseId
      break
    case 'periodizationPlans':
      delete out.isActive
      break
    default:
      break
  }
  return out
}

const buildProjection = async (device: Device): Promise<Record<string, unknown[]>> => {
  const all = async (table: string) => rows(device, table)
  const exerciseSlug = new Map<number, string>()
  for (const row of await all('exercises')) {
    if (typeof row.id === 'number' && typeof row.slug === 'string') exerciseSlug.set(row.id, row.slug)
  }
  const routineRef = new Map<number, string>()
  for (const row of await all('routines')) {
    if (typeof row.id !== 'number') continue
    const catalog = row.isCustom !== true && row.id < CUSTOM_ID_BASE
    routineRef.set(row.id, catalog ? `catalog:${String(row.slug)}` : `routine:${String(row.uid)}`)
  }
  const dayRef = new Map<number, string>()
  for (const row of await all('routineDays')) {
    if (typeof row.id !== 'number') continue
    const routine = routineRef.get(row.routineId as number)
    dayRef.set(
      row.id,
      routine?.startsWith('catalog:')
        ? `catalogDay:${routine}:${String(row.dayIndex)}`
        : `day:${String(row.uid)}`,
    )
  }
  const workoutRef = new Map<number, string>()
  for (const row of await all('workouts')) {
    if (typeof row.id === 'number') workoutRef.set(row.id, `workout:${String(row.uid)}`)
  }
  const foodRef = new Map<number, string>()
  for (const row of await all('foods')) {
    if (typeof row.id === 'number') foodRef.set(row.id, `food:${String(row.uid)}`)
  }
  const projection: Record<string, unknown[]> = {}
  for (const table of TABLES) {
    const list = (await all(table))
      .filter((row) => shouldSyncRow(table, row))
      .map((row) =>
        normalizeRow(table, row, { exerciseSlug, routineRef, dayRef, workoutRef, foodRef }),
      )
    projection[table] = list
      .map((row) => stableStringify(row))
      .sort()
      .map((text) => JSON.parse(text) as unknown)
  }
  return projection
}

const assertNoOrphans = async (device: Device, seed: number): Promise<void> => {
  const routineIds = new Set((await rows(device, 'routines')).map((r) => r.id))
  const dayIds = new Set((await rows(device, 'routineDays')).map((d) => d.id))
  const workoutIds = new Set((await rows(device, 'workouts')).map((w) => w.id))
  const exerciseIds = new Set((await rows(device, 'exercises')).map((e) => e.id))
  const foodRows = await rows(device, 'foods')
  const foodKeys = new Set(foodRows.map((f) => f.foodKey))
  const foodKeyById = new Map(foodRows.map((f) => [f.id, f.foodKey]))
  const seedFoodKeys = new Set(FOOD_SEED.map((f) => f.foodKey))
  const fail = (message: string): never => {
    throw new Error(`[convergence] seed=${seed} device=${device.id} huérfana: ${message}`)
  }
  for (const day of await rows(device, 'routineDays')) {
    if (!routineIds.has(day.routineId)) fail(`routineDays ${String(day.id)} sin rutina ${String(day.routineId)}`)
  }
  for (const item of await rows(device, 'routineItems')) {
    if (!dayIds.has(item.routineDayId)) fail(`routineItems ${String(item.id)} sin día ${String(item.routineDayId)}`)
    if (!exerciseIds.has(item.exerciseId)) fail(`routineItems ${String(item.id)} sin ejercicio`)
  }
  for (const workout of await rows(device, 'workouts')) {
    if (workout.routineId !== null && workout.routineId !== undefined && !routineIds.has(workout.routineId)) {
      fail(`workout ${String(workout.id)} sin rutina`)
    }
    if (workout.routineDayId !== null && workout.routineDayId !== undefined && !dayIds.has(workout.routineDayId)) {
      fail(`workout ${String(workout.id)} sin día`)
    }
  }
  for (const set of await rows(device, 'workoutSets')) {
    if (!workoutIds.has(set.workoutId)) fail(`workoutSets ${String(set.id)} sin workout`)
    if (!exerciseIds.has(set.exerciseId)) fail(`workoutSets ${String(set.id)} sin ejercicio`)
  }
  for (const journal of await rows(device, 'sessionJournals')) {
    if (!workoutIds.has(journal.workoutId)) fail(`sessionJournals ${String(journal.id)} sin workout`)
  }
  for (const program of await rows(device, 'activeProgram')) {
    if (!routineIds.has(program.routineId)) fail(`activeProgram sin rutina`)
  }
  for (const note of await rows(device, 'exerciseNotes')) {
    if (!exerciseIds.has(note.exerciseId)) fail(`exerciseNotes sin ejercicio`)
  }
  for (const meal of await rows(device, 'mealEntries')) {
    const items = Array.isArray(meal.items) ? (meal.items as Row[]) : []
    for (const raw of items) {
      const item = raw as Row
      const foodKey = String(item.foodKey)
      if (seedFoodKeys.has(foodKey)) {
        const expectedId = foodSeedId(foodKey)
        if (expectedId > 0 && item.foodId !== expectedId) {
          fail(`mealEntries ${String(meal.id)} foodId incorrecto para ${foodKey}`)
        }
      } else if (foodKeys.has(foodKey)) {
        const expected = foodRows.find((f) => f.foodKey === foodKey)
        if (item.foodId !== undefined && item.foodId !== expected?.id) {
          fail(`mealEntries ${String(meal.id)} foodId incorrecto para ${foodKey}`)
        }
      } else if (item.foodId !== undefined) {
        const pointed = foodKeyById.get(item.foodId as number)
        if (pointed !== undefined && pointed !== foodKey) {
          fail(`mealEntries ${String(meal.id)} foodId reutilizado para ${foodKey} -> ${String(pointed)}`)
        }
      }
    }
  }
}

const fetchServerRows = async (
  server: ConvergenceServer,
  accountId: string,
): Promise<Map<string, SyncPullRow>> => {
  const byKey = new Map<string, SyncPullRow>()
  const cursors: Record<string, number> = {}
  for (let page = 0; page < 200; page += 1) {
    const rows = await server.pull(accountId, { ...cursors }, 1000)
    if (rows.length === 0) break
    for (const row of rows) {
      byKey.set(`${row.table_name}\u0000${row.record_key}`, row)
      const revision = Number(row.revision)
      if (Number.isFinite(revision)) {
        cursors[row.table_name] = Math.max(cursors[row.table_name] ?? 0, revision)
      }
    }
    if (rows.length < 1000) break
  }
  return byKey
}

const parentIsGoneOnServer = (
  row: SyncPullRow,
  serverRows: Map<string, SyncPullRow>,
): boolean => {
  const data = isRecord(row.data) ? row.data : {}
  const gone = (table: string, uid: unknown): boolean => {
    if (typeof uid !== 'string' || uid === '') return false
    const parent = serverRows.get(`${table}\u0000${uid}`)
    if (!parent) return true
    if (parent.deleted === true) return true
    const parentData = isRecord(parent.data) ? parent.data : {}
    switch (parent.table_name) {
      case 'workoutSets':
      case 'sessionJournals':
        return gone('workouts', parentData.workoutUid)
      case 'routineDays':
        return gone('routines', parentData.routineUid)
      case 'routineItems':
        return gone('routineDays', parentData.routineDayUid)
      case 'activeProgram':
        return gone('routines', parentData.routineUid)
      default:
        return false
    }
  }
  switch (row.table_name) {
    case 'workoutSets':
    case 'sessionJournals':
      return gone('workouts', data.workoutUid)
    case 'routineDays':
      return gone('routines', data.routineUid)
    case 'routineItems':
      return gone('routineDays', data.routineDayUid)
    case 'activeProgram':
      return gone('routines', data.routineUid)
    default:
      return false
  }
}

const assertMatchesServer = async (
  device: Device,
  server: ConvergenceServer,
  accountId: string,
  seed: number,
): Promise<void> => {
  const serverRows = await fetchServerRows(server, accountId)
  const localKeys = new Set<string>()
  for (const table of TABLES) {
    for (const row of await rows(device, table)) {
      if (!shouldSyncRow(table, row)) continue
      const identity = recordIdentity(table, row)
      if (!identity) continue
      const key = `${table}\u0000${identity}`
      localKeys.add(key)
      const remote = serverRows.get(key)
      if (!remote) {
        throw new Error(`[convergence] seed=${seed} device=${device.id} fila local ausente en servidor ${table}/${identity}`)
      }
      if (remote.deleted) {
        throw new Error(`[convergence] seed=${seed} device=${device.id} fila resucitada ${table}/${identity}`)
      }
    }
  }
  for (const [key, remote] of serverRows) {
    if (remote.deleted) continue
    if (!localKeys.has(key)) {
      if (parentIsGoneOnServer(remote, serverRows)) continue
      throw new Error(`[convergence] seed=${seed} device=${device.id} fila del servidor ausente local ${key.replace('\u0000', '/')}`)
    }
  }
}

const pickFirstMismatch = (
  left: Record<string, unknown[]>,
  right: Record<string, unknown[]>,
): string | null => {
  for (const table of TABLES) {
    const a = JSON.stringify(left[table])
    const b = JSON.stringify(right[table])
    if (a !== b) {
      return `${table}\nA=${a.slice(0, 2000)}\nB=${b.slice(0, 2000)}`
    }
  }
  return null
}

export const runConvergenceModel = async (
  options: ConvergenceOptions,
): Promise<ConvergenceResult> => {
  const seed = options.seed
  const accountId = options.accountId
  const baseServer = options.server
  const ledger = new ConvergenceLedger()
  const server = ledger.observe(baseServer)
  const clockSamples: ServerClockSample[] = []
  const clockBackwards: ServerClockBackwards[] = []
  const sampleServerClock = async (round: number): Promise<void> => {
    if (!options.serverClock) return
    let sample: ServerClockSample | null = null
    try {
      sample = await options.serverClock()
    } catch {
      sample = null
    }
    if (!sample || !Number.isFinite(sample.serverNowMs)) return
    const previous = clockSamples[clockSamples.length - 1]
    if (previous && sample.serverNowMs < previous.serverNowMs) {
      clockBackwards.push({
        round,
        previousServerNowMs: previous.serverNowMs,
        serverNowMs: sample.serverNowMs,
        backMs: previous.serverNowMs - sample.serverNowMs,
      })
    }
    clockSamples.push({ serverNowMs: sample.serverNowMs, hostNowMs: sample.hostNowMs })
  }
  const clockReport = (): ConvergenceClockReport => ({
    samples: [...clockSamples],
    backwards: [
      ...clockBackwards.map((entry) => ({
        source: 'sample' as const,
        backMs: entry.backMs,
        detail: `muestra ronda ${entry.round}: ${new Date(entry.previousServerNowMs).toISOString()} -> ${new Date(entry.serverNowMs).toISOString()}`,
      })),
      ...ledger.clockRegressions().map((entry) => ({
        source: 'revision' as const,
        backMs: entry.backMs,
        detail: `revision ${entry.previousRevision}->${entry.revision}: ${entry.previousServerUpdatedAt} -> ${entry.serverUpdatedAt}`,
      })),
    ],
  })
  const targetOps = options.operationsPerDevice ?? 120
  const pageSize = options.pageSize ?? 25
  const maxRounds = options.maxRounds ?? 200
  const baseClockMs = options.baseClockMs ?? Date.parse('2026-12-29T20:00:00.000Z')
  setAccountsUiEnabledForTests(true)
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const deviceA = await makeDevice('A', seed, accountId, baseClockMs, options.repositories)
    const deviceB = await makeDevice('B', seed, accountId, baseClockMs, options.repositories)
    const deviceC = await makeDevice('C', seed, accountId, baseClockMs, options.repositories)
    const devices = [deviceA, deviceB, deviceC]
    await sampleServerClock(0)

    let rounds = 0
    while (rounds < maxRounds) {
      rounds += 1
      let allDone = true
      for (const device of devices) {
        if (device.operations < targetOps) allDone = false
        if (device.closed) await reopenDevice(device)
        setTime(device)
        const burst = 1 + Math.floor(device.rng() * 3)
        for (let i = 0; i < burst && device.operations < targetOps; i += 1) {
          tickDevice(device, 1000 + Math.floor(device.rng() * 2000))
          if (options.repositories) await runRepositoryOperation(device, device.operations)
          else await runOperation(device, device.operations)
        }
        if (device.rng() < 0.12 && device.operations < targetOps) {
          closeDevice(device)
          continue
        }
        device.online = device.networkCuts ? device.rng() < 0.72 : true
        if (device.online) {
          const burstSync = 1 + Math.floor(device.rng() * 2)
          for (let s = 0; s < burstSync; s += 1) {
            const killOnPage = device.networkCuts && device.rng() < 0.08
            await syncDevice(device, server, accountId, pageSize, { killOnPage })
            tickDevice(device, 5000)
            if (device.rng() < 0.1) {
              // Salto de reloj (corrección o desajuste en vivo) dentro de ±1 día
              // respecto de la hora base, distinto en cada teléfono y momento.
              device.clockMs =
                baseClockMs + Math.round((device.rng() * 2 - 1) * MAX_CLOCK_SKEW_MS)
              setTime(device)
            }
          }
        }
      }
      if (rounds % 2 === 0) await sampleServerClock(rounds)
      if (allDone) break
    }

    // Fase final: todos online, sin cortes ni cierres. La cola de todos los
    // teléfonos debe quedar vacía dentro de 4 ciclos y luego todo en silencio.
    await sampleServerClock(-2)
    for (const device of devices) {
      if (device.closed) await reopenDevice(device)
      device.online = true
      device.networkCuts = false
    }
    let outboxEmptyAfterCycles: number | undefined
    let quiet = 0
    for (let i = 0; i < 12 && quiet < 2; i += 1) {
      let allQuiet = true
      for (const device of devices) {
        const { pushResult, pullResult } = await syncDevice(device, server, accountId, pageSize)
        // Un reloj que se corrigió hacia atrás pudo dejar un backoff (tope 15 min) o un
        // reintento en el futuro hasta ~2 días (salto máximo de ±1 día); el teléfono
        // sigue vivo y el tiempo avanza lo suficiente para que venza en pocos ciclos.
        tickDevice(device, 25 * 60 * 60_000)
        const live = await liveOutboxCount(device)
        const retries = await retryCount(device)
        if (
          live > 0 ||
          retries > 0 ||
          pushResult?.status !== 'done' ||
          pullResult?.status !== 'done' ||
          (pullResult?.applied ?? 0) > 0 ||
          (pullResult?.kept ?? 0) > 0
        ) {
          allQuiet = false
        }
      }
      let allEmpty = true
      for (const device of devices) {
        if ((await liveOutboxCount(device)) > 0) allEmpty = false
      }
      if (allEmpty && outboxEmptyAfterCycles === undefined) outboxEmptyAfterCycles = i + 1
      if (i === 3 && outboxEmptyAfterCycles === undefined) {
        const pending = await Promise.all(
          devices.map(async (d) => ({
            id: d.id,
            live: await liveOutboxCount(d),
            outbox: ((await rows(d, 'syncOutbox')) as unknown as SyncOutboxRow[])
              .filter((entry) => entry.status === 'pending' || entry.status === 'failed')
              .map((entry) => ({ table: entry.tableName, key: entry.recordKey, status: entry.status, err: entry.lastError })),
          })),
        )
        throw new Error(
          `[convergence] seed=${seed} la cola no quedó vacía en 4 ciclos: ${JSON.stringify(pending)}`,
        )
      }
      if (allQuiet) quiet += 1
      else quiet = 0
      if (i === 11 && quiet < 2) {
        const pending = await Promise.all(
          devices.map(async (d) => ({
            id: d.id,
            live: await liveOutboxCount(d),
            retries: await retryCount(d),
            detail: ((await rows(d, 'syncState')) as unknown as SyncStateRow[])
              .filter((row) => row.pullRetry)
              .map((row) => ({
                table: row.pullRetry?.tableName,
                key: row.pullRetry?.recordKey,
                reason: row.pullRetry?.reason,
                kind: row.pullRetry?.kind,
              })),
            pending: ((await rows(d, 'syncState')) as unknown as SyncStateRow[])
              .filter((row) => row.pendingChild)
              .map((row) => ({ table: row.pendingChild?.tableName, key: row.pendingChild?.recordKey })),
          })),
        )
        throw new Error(
          `[convergence] seed=${seed} no quedó en silencio: ${JSON.stringify(pending)}`,
        )
      }
    }

    await sampleServerClock(-1)
    const projections = new Map<string, Record<string, unknown[]>>()
    for (const device of devices) projections.set(device.id, await buildProjection(device))
    const mismatch =
      pickFirstMismatch(projections.get('A')!, projections.get('B')!) ??
      pickFirstMismatch(projections.get('A')!, projections.get('C')!)
    if (mismatch) {
      throw new Error(`[convergence] seed=${seed} proyecciones distintas: ${mismatch}`)
    }
    for (const device of devices) {
      ledger.assertMatches(seed, device.id, projections.get(device.id)!)
    }
    for (const device of devices) await assertNoOrphans(device, seed)
    for (const device of devices) {
      await assertMatchesServer(device, server, accountId, seed)
    }

    for (const device of devices) {
      if (!device.closed && device.db.isOpen()) device.db.close()
    }
    return {
      seed,
      operations: devices.reduce((sum, device) => sum + device.operations, 0),
      rounds,
      syncCalls: devices.reduce((sum, device) => sum + device.syncCalls, 0),
      clock: clockReport(),
    }
  } catch (error) {
    // Si el reloj del servidor retrocedió durante la corrida, el fallo se reporta
    // como del entorno (con el fallo original incluido: nunca tapa una divergencia
    // real). Con el reloj sano, el error sale tal cual.
    const anomalies = clockReport().backwards
    if (anomalies.length === 0) throw error
    const message = error instanceof Error ? error.message : String(error)
    const evidence = anomalies.map((entry) => `${entry.detail} (retrocedió ${entry.backMs} ms)`).join('; ')
    throw new Error(
      `[convergence] seed=${seed} reloj del servidor retrocedido (entorno, no divergencia del modelo): ${evidence} | fallo original: ${message}`,
      { cause: error },
    )
  } finally {
    vi.useRealTimers()
    setAccountsUiEnabledForTests(false)
  }
}
