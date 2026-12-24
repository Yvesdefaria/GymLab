// Propósito: Servicio de sync wearable: estados honestos, connect interactivo vs auto sin diálogo, ventana 30 días + relectura de 3 días, un solo vuelo, idempotencia, fallos por tipo aislados, pulso solo de workouts terminados y relectura que completa datos tardíos, sin borrar datos al revocar permisos, y arranque/foreground solo si ya conectó.
// Cubre: Fase 161 T4 (S4, S6, S7, S9) · Ejecutar: npx vitest run tests/unit/data/wearables/wearableService.test.ts
import { describe, expect, it, vi } from 'vitest'
import {
  createWearableService,
  WEARABLE_CONNECTED_META_KEY,
  WEARABLE_LAST_SYNC_META_KEY,
  type WearableServiceDeps,
} from '@/data/wearableService'
import type { WearableBridge } from '@/data/wearableBridge'
import type {
  WearablePermissions,
  WearableDayRecord,
  WearableHeartRateSample,
  WearableSessionRecord,
  WorkoutHeartRateRecord,
} from '@/domain/wearables'
import type { Workout } from '@/domain/types'
import type { WearableRepository } from '@/data/repositories/facades/wearables'

const HOUR = 3_600_000
const DAY = 86_400_000
const NOW = new Date(2026, 11, 22, 15, 0, 0).getTime()

const ALL: WearablePermissions = {
  heartRate: true,
  sleep: true,
  restingHeartRate: true,
  exercise: true,
  calories: true,
}
const NONE: WearablePermissions = {
  heartRate: false,
  sleep: false,
  restingHeartRate: false,
  exercise: false,
  calories: false,
}

const workout = (over: Partial<Workout> & { id: number; uid: string }): Workout => ({
  startedAt: new Date(NOW - 2 * HOUR).toISOString(),
  finishedAt: new Date(NOW - HOUR).toISOString(),
  routineId: null,
  routineDayId: null,
  localDate: '2026-12-22',
  notes: '',
  ...over,
})

const sample = (t: number, bpm = 130, source = 'com.reloj'): WearableHeartRateSample => ({
  t,
  bpm,
  source,
})

interface HarnessOptions {
  status?: { available: boolean; granted: WearablePermissions }
  requestStatus?: { available: boolean; granted: WearablePermissions }
  workouts?: Workout[]
  samples?: WearableHeartRateSample[]
  sleep?: { id: string; startMs: number; endMs: number; asleepMinutes: number; source: string }[]
  resting?: { t: number; bpm: number; source: string }[]
  exercise?: {
    id: string
    startMs: number
    endMs: number
    type: string
    title: string | null
    calories: number | null
    source: string
  }[]
}

const makeHarness = (options: HarnessOptions = {}) => {
  const metaStore = new Map<string, unknown>()
  const getJson = vi.fn(async (key: string, fallback: unknown) =>
    metaStore.has(key) ? metaStore.get(key) : fallback,
  )
  const setJson = vi.fn(async (key: string, value: unknown) => {
    metaStore.set(key, value)
  })

  const dayStore = new Map<string, WearableDayRecord>()
  const sessionStore = new Map<string, WearableSessionRecord>()
  const heartStore = new Map<string, WorkoutHeartRateRecord>()
  let dayId = 0
  let sessionId = 0
  let heartId = 0

  const repo: WearableRepository = {
    getAllDays: vi.fn(async () => [...dayStore.values()]),
    getDay: vi.fn(async (localDate) => dayStore.get(localDate)),
    getDaysRange: vi.fn(async (from, to) =>
      [...dayStore.values()].filter((day) => day.localDate >= from && day.localDate <= to),
    ),
    getAllSessions: vi.fn(async () => [...sessionStore.values()]),
    getSessionByKey: vi.fn(async (key) => sessionStore.get(key)),
    getAllHeartRates: vi.fn(async () => [...heartStore.values()]),
    getHeartRateByWorkoutUid: vi.fn(async (uid) => heartStore.get(uid)),
    upsertDays: vi.fn(async (patches) => {
      let changed = 0
      const now = new Date().toISOString()
      for (const patch of patches) {
        const current = dayStore.get(patch.localDate)
        const next = {
          ...(current ?? {
            id: 0,
            localDate: patch.localDate,
            sleepStartMs: null,
            sleepEndMs: null,
            sleepAsleepMinutes: null,
            sleepSource: null,
            restingHeartRate: null,
            restingHeartRateAt: null,
            restingHeartRateSource: null,
            updatedAt: '',
          }),
          ...patch,
          updatedAt: now,
        }
        const same = current && JSON.stringify({ ...current, updatedAt: '' }) === JSON.stringify({ ...next, updatedAt: '' })
        if (same) continue
        if (!current) next.id = ++dayId
        dayStore.set(patch.localDate, next as WearableDayRecord)
        changed++
      }
      return changed
    }),
    upsertSessions: vi.fn(async (sessions) => {
      let changed = 0
      const now = new Date().toISOString()
      for (const session of sessions) {
        const current = sessionStore.get(session.sessionKey)
        const same =
          current &&
          JSON.stringify({ ...current, id: 0, updatedAt: '' }) ===
            JSON.stringify({ ...session, id: 0, updatedAt: '' })
        if (same) continue
        sessionStore.set(session.sessionKey, {
          ...session,
          id: current?.id ?? ++sessionId,
          updatedAt: now,
        })
        changed++
      }
      return changed
    }),
    upsertHeartRates: vi.fn(async (rows) => {
      let changed = 0
      const now = new Date().toISOString()
      for (const row of rows) {
        const current = heartStore.get(row.workoutUid)
        const same =
          current &&
          JSON.stringify({ ...current, id: 0, updatedAt: '' }) ===
            JSON.stringify({ ...row, id: 0, updatedAt: '' })
        if (same) continue
        heartStore.set(row.workoutUid, {
          ...row,
          id: current?.id ?? ++heartId,
          updatedAt: now,
        })
        changed++
      }
      return changed
    }),
    deleteHeartRateByWorkoutUid: vi.fn(async (uid) => {
      heartStore.delete(uid)
    }),
    deleteHeartRateByWorkoutUids: vi.fn(async (uids) => {
      for (const uid of uids) heartStore.delete(uid)
    }),
  }

  const state = {
    status: options.status ?? { available: true, granted: ALL },
    requestStatus: options.requestStatus ?? { available: true, granted: ALL },
    workouts: options.workouts ?? [workout({ id: 1, uid: 'w-uid-1' })],
    samples: options.samples ?? [sample(NOW - 90 * 60_000), sample(NOW - 80 * 60_000, 150)],
    sleep: options.sleep ?? [
      {
        id: 'sl1',
        startMs: new Date(2026, 11, 21, 23, 0).getTime(),
        endMs: new Date(2026, 11, 22, 6, 30).getTime(),
        asleepMinutes: 430,
        source: 'com.reloj',
      },
    ],
    resting: options.resting ?? [
      {
        t: new Date(2026, 11, 22, 7, 0).getTime(),
        bpm: 56,
        source: 'com.reloj',
      },
    ],
    exercise: options.exercise ?? [
      {
        id: 'ex1',
        startMs: NOW - 2 * HOUR,
        endMs: NOW - HOUR,
        type: 'strength_training',
        title: 'Pesas',
        calories: 210,
        source: 'com.reloj',
      },
    ],
    failSleep: false,
    failResting: false,
    failExercise: false,
    failHeartRate: false,
    readSleepGranted: true,
    readRestingGranted: true,
    readExerciseGranted: true,
    readHeartRateGranted: true,
    sleepDeferred: null as null | (() => void),
  }

  const bridge: WearableBridge = {
    getStatus: vi.fn(async () => state.status),
    requestPermissions: vi.fn(async () => state.requestStatus),
    readHeartRate: vi.fn(async () => {
      if (state.failHeartRate) throw new Error('hr caído')
      return { granted: state.readHeartRateGranted, samples: state.samples }
    }),
    readSleep: vi.fn(async () => {
      if (state.sleepDeferred) {
        await new Promise<void>((resolve) => {
          state.sleepDeferred = resolve
        })
      }
      if (state.failSleep) throw new Error('sueño caído')
      return { granted: state.readSleepGranted, sessions: state.sleep }
    }),
    readRestingHeartRate: vi.fn(async () => {
      if (state.failResting) throw new Error('reposo caído')
      return { granted: state.readRestingGranted, records: state.resting }
    }),
    readExerciseSessions: vi.fn(async () => {
      if (state.failExercise) throw new Error('ejercicio caído')
      return { granted: state.readExerciseGranted, sessions: state.exercise }
    }),
    getSourceLabels: vi.fn(async (sources: string[]) =>
      Object.fromEntries(sources.map((source) => [source, `Label ${source}`])),
    ),
    openHealthConnectSettings: vi.fn(async () => undefined),
    showHealthConnectInPlayStore: vi.fn(async () => undefined),
  }

  let now = NOW
  const deps: WearableServiceDeps = {
    getBridge: vi.fn(async () => bridge),
    repo,
    workouts: { getAll: vi.fn(async () => state.workouts) },
    meta: { getJson, setJson } as never,
    now: () => now,
  }
  const service = createWearableService(deps)
  return {
    service,
    bridge,
    repo,
    state,
    meta: { getJson, setJson },
    metaStore,
    dayStore,
    sessionStore,
    heartStore,
    setNow: (value: number) => {
      now = value
    },
  }
}

const waitForDeferred = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('estados y connect', () => {
  it('sin plataforma disponible → unavailable sin pedir permisos ni leer', async () => {
    const h = makeHarness({ status: { available: false, granted: NONE } })
    const result = await h.service.refresh()
    expect(result.status).toBe('unavailable')
    expect(h.service.getStatus()).toBe('unavailable')
    expect(h.bridge.getStatus).toHaveBeenCalledTimes(1)
    expect(h.bridge.requestPermissions).not.toHaveBeenCalled()
    expect(h.bridge.readSleep).not.toHaveBeenCalled()
    expect(h.repo.upsertDays).not.toHaveBeenCalled()
    expect(result.outcomes).toEqual({
      heartRate: 'noPermission',
      sleep: 'noPermission',
      restingHeartRate: 'noPermission',
      exercise: 'noPermission',
      calories: 'noPermission',
    })
  })

  it('disponible sin permisos → notConnected y ningún lector corre', async () => {
    const h = makeHarness({ status: { available: true, granted: NONE } })
    const result = await h.service.refresh()
    expect(result.status).toBe('notConnected')
    expect(h.bridge.requestPermissions).not.toHaveBeenCalled()
    expect(h.bridge.readHeartRate).not.toHaveBeenCalled()
    expect(h.bridge.readSleep).not.toHaveBeenCalled()
    expect(h.bridge.readRestingHeartRate).not.toHaveBeenCalled()
    expect(h.bridge.readExerciseSessions).not.toHaveBeenCalled()
  })

  it('connect pide permiso una vez, marca conectado y sincroniza con permisos parciales', async () => {
    const h = makeHarness({
      status: { available: true, granted: NONE },
      requestStatus: { available: true, granted: { ...NONE, sleep: true } },
    })
    const result = await h.service.connect()
    expect(h.bridge.requestPermissions).toHaveBeenCalledTimes(1)
    expect(result.status).toBe('partial')
    expect(h.metaStore.get(WEARABLE_CONNECTED_META_KEY)).toBe(true)
    expect(result.outcomes).toMatchObject({
      sleep: 'ok',
      heartRate: 'noPermission',
      restingHeartRate: 'noPermission',
      exercise: 'noPermission',
      calories: 'noPermission',
    })
    expect(h.bridge.readSleep).toHaveBeenCalledTimes(1)
    expect(h.bridge.readHeartRate).not.toHaveBeenCalled()
  })

  it('connect cancelado (ningún permiso) no marca conectado ni lee', async () => {
    const h = makeHarness({
      status: { available: true, granted: NONE },
      requestStatus: { available: true, granted: NONE },
    })
    const result = await h.service.connect()
    expect(result.status).toBe('notConnected')
    expect(h.metaStore.has(WEARABLE_CONNECTED_META_KEY)).toBe(false)
    expect(h.bridge.readSleep).not.toHaveBeenCalled()
  })

  it('abre Health Connect y Play Store a través del puente', async () => {
    const h = makeHarness()
    await h.service.openHealthConnectSettings()
    expect(h.bridge.openHealthConnectSettings).toHaveBeenCalledTimes(1)
    await h.service.showHealthConnectInPlayStore()
    expect(h.bridge.showHealthConnectInPlayStore).toHaveBeenCalledTimes(1)
  })

  it('notifica al suscriptor de estado cuando cambia', async () => {
    const h = makeHarness({ status: { available: true, granted: ALL } })
    const listener = vi.fn()
    h.service.subscribe(listener)
    await h.service.refresh()
    expect(listener).toHaveBeenCalledWith('connected')
  })
})

describe('ventanas de lectura e idempotencia', () => {
  it('primera sync lee 30 días y la siguiente relee 3 días desde el último sync', async () => {
    const h = makeHarness()
    const first = await h.service.refresh()
    expect(first.range?.kind).toBe('first')
    const expectedStart = new Date(2026, 11, 22 - 29, 0, 0, 0).getTime()
    expect(h.bridge.readSleep).toHaveBeenCalledWith({
      startMs: expectedStart,
      endMs: NOW,
    })
    expect(h.metaStore.get(WEARABLE_LAST_SYNC_META_KEY)).toBe(new Date(NOW).toISOString())

    h.setNow(NOW + HOUR)
    const second = await h.service.refresh()
    expect(second.range).toEqual({
      startMs: NOW - 3 * DAY,
      endMs: NOW + HOUR,
      kind: 'incremental',
    })
    expect(h.bridge.readSleep).toHaveBeenLastCalledWith({
      startMs: NOW - 3 * DAY,
      endMs: NOW + HOUR,
    })
  })

  it('releer lo mismo no reescribe filas ni avanza una segunda vez con el mismo reloj', async () => {
    const h = makeHarness()
    await h.service.refresh()
    const firstDays = vi.mocked(h.repo.upsertDays).mock.calls.length
    const firstHeart = vi.mocked(h.repo.upsertHeartRates).mock.calls.length
    const firstSession = vi.mocked(h.repo.upsertSessions).mock.calls.length
    const result = await h.service.refresh()
    expect(result.written).toEqual({ heartRate: 0, sleep: 0, restingHeartRate: 0, exercise: 0 })
    // El servicio vuelve a intentar cada tipo; el repositorio idempotente no escribe.
    expect(h.repo.upsertDays).toHaveBeenCalledTimes(firstDays + 2)
    expect(h.repo.upsertHeartRates).toHaveBeenCalledTimes(firstHeart + 1)
    expect(h.repo.upsertSessions).toHaveBeenCalledTimes(firstSession + 1)
    expect(h.dayStore.get('2026-12-22')?.sleepAsleepMinutes).toBe(430)
    expect(h.heartStore.get('w-uid-1')?.sampleCount).toBe(2)
    expect(h.sessionStore.get('com.reloj:ex1')?.calories).toBe(210)
  })

  it('un fallo de un tipo no pierde los otros y no avanza la sync del tipo que falló', async () => {
    const h = makeHarness()
    h.state.failSleep = true
    const result = await h.service.refresh()
    expect(result.outcomes).toMatchObject({
      sleep: 'error',
      heartRate: 'ok',
      restingHeartRate: 'ok',
      exercise: 'ok',
      calories: 'ok',
    })
    expect(h.dayStore.get('2026-12-22')?.restingHeartRate).toBe(56)
    expect(h.heartStore.get('w-uid-1')).toBeDefined()
    expect(h.sessionStore.get('com.reloj:ex1')).toBeDefined()

    h.state.failSleep = false
    const retry = await h.service.refresh()
    expect(retry.outcomes.sleep).toBe('ok')
    expect(h.bridge.readSleep).toHaveBeenLastCalledWith({
      startMs: new Date(2026, 11, 22 - 29, 0, 0, 0).getTime(),
      endMs: NOW,
    })
  })
})

describe('salidas honestas por tipo y permisos revocados', () => {
  it('distingue sin permiso, sin datos, error y ok por tipo', async () => {
    const h = makeHarness({
      status: { available: true, granted: { ...ALL, sleep: false, calories: false } },
    })
    h.state.samples = []
    h.state.resting = []
    h.state.failExercise = true
    const result = await h.service.refresh()
    expect(result.outcomes).toEqual({
      heartRate: 'noData',
      sleep: 'noPermission',
      restingHeartRate: 'noData',
      exercise: 'error',
      calories: 'noPermission',
    })
    expect(result.status).toBe('partial')
  })

  it('calorías sin permiso aparte del ejercicio quedan noPermission aunque las sesiones entren', async () => {
    const h = makeHarness({
      status: { available: true, granted: { ...ALL, calories: false } },
    })
    const result = await h.service.refresh()
    expect(result.outcomes.exercise).toBe('ok')
    expect(result.outcomes.calories).toBe('noPermission')
    expect(h.sessionStore.get('com.reloj:ex1')?.calories).toBeNull()
  })

  it('un lector que responde granted:false no borra lo guardado', async () => {
    const h = makeHarness()
    await h.service.refresh()
    const storedDay = h.dayStore.get('2026-12-22')
    const storedHr = h.heartStore.get('w-uid-1')
    const storedSession = h.sessionStore.get('com.reloj:ex1')

    h.state.status = { available: true, granted: ALL }
    h.state.readSleepGranted = false
    h.state.readRestingGranted = false
    h.state.readHeartRateGranted = false
    h.state.readExerciseGranted = false
    vi.mocked(h.repo.upsertDays).mockClear()
    vi.mocked(h.repo.upsertSessions).mockClear()
    vi.mocked(h.repo.upsertHeartRates).mockClear()
    const result = await h.service.refresh()
    expect(result.outcomes).toMatchObject({
      sleep: 'noPermission',
      restingHeartRate: 'noPermission',
      heartRate: 'noPermission',
      exercise: 'noPermission',
      calories: 'noPermission',
    })
    expect(h.dayStore.get('2026-12-22')).toEqual(storedDay)
    expect(h.heartStore.get('w-uid-1')).toEqual(storedHr)
    expect(h.sessionStore.get('com.reloj:ex1')).toEqual(storedSession)
    expect(h.repo.deleteHeartRateByWorkoutUid).not.toHaveBeenCalled()
    expect(h.repo.upsertDays).not.toHaveBeenCalled()
  })

  it('lecturas vacías con permiso tampoco borran datos previos', async () => {
    const h = makeHarness()
    await h.service.refresh()
    h.state.samples = []
    h.state.sleep = []
    h.state.resting = []
    h.state.exercise = []
    const result = await h.service.refresh()
    expect(result.outcomes).toEqual({
      heartRate: 'noData',
      sleep: 'noData',
      restingHeartRate: 'noData',
      exercise: 'noData',
      calories: 'noData',
    })
    expect(h.dayStore.get('2026-12-22')?.sleepAsleepMinutes).toBe(430)
    expect(h.heartStore.get('w-uid-1')).toBeDefined()
    expect(h.sessionStore.get('com.reloj:ex1')).toBeDefined()
  })
})

describe('pulso de sesiones terminadas y relectura tardía', () => {
  it('solo lee pulso de workouts terminados dentro del rango, no de abiertos ni fuera de rango', async () => {
    const h = makeHarness({
      workouts: [
        workout({ id: 1, uid: 'w-in' }),
        workout({ id: 2, uid: 'w-open', finishedAt: null }),
        workout({
          id: 3,
          uid: 'w-old',
          startedAt: new Date(NOW - 45 * DAY).toISOString(),
          finishedAt: new Date(NOW - 44 * DAY).toISOString(),
          localDate: '2026-11-08',
        }),
      ],
    })
    await h.service.refresh()
    expect(h.repo.upsertHeartRates).toHaveBeenCalledTimes(1)
    expect(vi.mocked(h.repo.upsertHeartRates).mock.calls[0]?.[0].map((row) => row.workoutUid)).toEqual([
      'w-in',
    ])
    expect(vi.mocked(h.repo.upsertHeartRates).mock.calls[0]?.[0][0]).toMatchObject({
      avgBpm: 140,
      maxBpm: 150,
      sampleCount: 2,
    })
  })

  it('si el reloj escribe tarde, la relectura incremental completa el pulso del workout', async () => {
    const h = makeHarness()
    h.state.samples = []
    const first = await h.service.refresh()
    expect(first.outcomes.heartRate).toBe('noData')
    expect(h.heartStore.has('w-uid-1')).toBe(false)

    h.setNow(NOW + HOUR)
    const late = NOW - 30 * 60_000
    h.state.workouts = [
      workout({
        id: 1,
        uid: 'w-uid-1',
        startedAt: new Date(late - HOUR).toISOString(),
        finishedAt: new Date(late).toISOString(),
      }),
    ]
    h.state.samples = [sample(late - 30 * 60_000, 125), sample(late - 20 * 60_000, 145)]
    const second = await h.service.refresh()
    expect(second.range?.kind).toBe('incremental')
    expect(h.heartStore.get('w-uid-1')).toMatchObject({ sampleCount: 2, maxBpm: 145 })
  })
})

describe('single flight, arranque y foreground', () => {
  it('syncs concurrentes comparten una sola ejecución', async () => {
    const h = makeHarness()
    h.state.sleepDeferred = () => {}
    const p1 = h.service.refresh()
    const p2 = h.service.refresh()
    await waitForDeferred()
    expect(h.bridge.getStatus).toHaveBeenCalledTimes(1)
    expect(h.bridge.readSleep).toHaveBeenCalledTimes(1)
    const release = h.state.sleepDeferred
    h.state.sleepDeferred = null
    release?.()
    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1).toEqual(r2)
  })

  it('interactive tras un auto en vuelo espera y vuelve a pedir permiso', async () => {
    const h = makeHarness()
    h.state.sleepDeferred = () => {}
    const auto = h.service.refresh()
    await waitForDeferred()
    const interactive = h.service.connect()
    await waitForDeferred()
    const release = h.state.sleepDeferred
    h.state.sleepDeferred = null
    release?.()
    await auto
    await interactive
    expect(h.bridge.requestPermissions).toHaveBeenCalledTimes(1)
    expect(h.bridge.getStatus).toHaveBeenCalledTimes(2)
  })

  it('runStartup y runForeground no hacen nada si el usuario nunca conectó', async () => {
    const h = makeHarness()
    await h.service.runStartup()
    await h.service.runForeground()
    expect(h.bridge.getStatus).not.toHaveBeenCalled()
    expect(h.bridge.readSleep).not.toHaveBeenCalled()
  })

  it('runStartup y runForeground sincronizan en modo auto si ya conectó, sin pedir permiso', async () => {
    const h = makeHarness()
    h.metaStore.set(WEARABLE_CONNECTED_META_KEY, true)
    await h.service.runStartup()
    expect(h.bridge.getStatus).toHaveBeenCalledTimes(1)
    expect(h.bridge.requestPermissions).not.toHaveBeenCalled()
    expect(h.repo.upsertDays).toHaveBeenCalled()

    h.setNow(NOW + HOUR)
    await h.service.runForeground()
    expect(h.bridge.getStatus).toHaveBeenCalledTimes(2)
    expect(h.bridge.requestPermissions).not.toHaveBeenCalled()
  })
})

describe('pulso por ventanas acotadas (T4 review)', () => {
  const iso = (ms: number) => new Date(ms).toISOString()
  const timed = (id: number, uid: string, startMs: number, endMs: number): Workout =>
    workout({ id, uid, startedAt: iso(startMs), finishedAt: iso(endMs) })

  it('pide una ventana acotada por workout, fusiona solapadas y las lee en orden', async () => {
    const aStart = NOW - 4 * HOUR
    const aEnd = NOW - 3 * HOUR
    const bStart = NOW - 3.5 * HOUR
    const bEnd = NOW - 2.5 * HOUR
    const cStart = NOW - 2 * HOUR
    const cEnd = NOW - HOUR
    const h = makeHarness({
      workouts: [
        timed(1, 'w-a', aStart, aEnd),
        timed(2, 'w-b', bStart, bEnd),
        timed(3, 'w-c', cStart, cEnd),
      ],
    })
    vi.mocked(h.bridge.readHeartRate).mockResolvedValue({ granted: true, samples: [] })
    await h.service.refresh()
    expect(vi.mocked(h.bridge.readHeartRate).mock.calls.map(([range]) => range)).toEqual([
      { startMs: aStart, endMs: bEnd },
      { startMs: cStart, endMs: cEnd },
    ])
  })

  it('las ventanas se leen secuencialmente (no en paralelo)', async () => {
    const aStart = NOW - 4 * HOUR
    const aEnd = NOW - 3 * HOUR
    const bStart = NOW - 2 * HOUR
    const bEnd = NOW - HOUR
    const h = makeHarness({
      workouts: [timed(1, 'w-a', aStart, aEnd), timed(2, 'w-b', bStart, bEnd)],
    })
    let releaseFirst: (() => void) | undefined
    vi.mocked(h.bridge.readHeartRate)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseFirst = () => resolve({ granted: true, samples: [] })
          }),
      )
      .mockResolvedValue({ granted: true, samples: [] })
    const pending = h.service.refresh()
    await waitForDeferred()
    expect(h.bridge.readHeartRate).toHaveBeenCalledTimes(1)
    releaseFirst?.()
    await pending
    expect(h.bridge.readHeartRate).toHaveBeenCalledTimes(2)
  })

  it('una ventana que falla no pierde las otras y deja el pulso en error sin avanzar su sync', async () => {
    const aStart = NOW - 4 * HOUR
    const aEnd = NOW - 3 * HOUR
    const bStart = NOW - 2 * HOUR
    const bEnd = NOW - HOUR
    const h = makeHarness({
      workouts: [timed(1, 'w-a', aStart, aEnd), timed(2, 'w-b', bStart, bEnd)],
    })
    vi.mocked(h.bridge.readHeartRate).mockImplementation(async (range) => {
      if (range.startMs === aStart) throw new Error('ventana rota')
      return { granted: true, samples: [sample(bStart + 60_000, 140)] }
    })
    const result = await h.service.refresh()
    expect(result.outcomes.heartRate).toBe('error')
    expect(h.heartStore.get('w-a')).toBeUndefined()
    expect(h.heartStore.get('w-b')).toMatchObject({ sampleCount: 1, maxBpm: 140 })
    expect(result.outcomes.sleep).toBe('ok')
  })

  it('si una ventana falla en la primera lectura de 30 días, el workout viejo se reintenta en la siguiente', async () => {
    const oldStart = NOW - 10 * DAY
    const oldEnd = oldStart + HOUR
    const h = makeHarness({
      workouts: [timed(1, 'w-old', oldStart, oldEnd)],
    })
    vi.mocked(h.bridge.readHeartRate).mockRejectedValueOnce(new Error('caída'))
    const first = await h.service.refresh()
    expect(first.outcomes.heartRate).toBe('error')
    expect(h.heartStore.has('w-old')).toBe(false)

    h.setNow(NOW + HOUR)
    vi.mocked(h.bridge.readHeartRate).mockResolvedValue({
      granted: true,
      samples: [sample(oldStart + 60_000, 135)],
    })
    const second = await h.service.refresh()
    expect(second.outcomes.heartRate).toBe('ok')
    expect(h.heartStore.get('w-old')).toMatchObject({ sampleCount: 1, maxBpm: 135 })
  })

  it('si el workout ya quedó fuera de la relectura de 3 días no se vuelve a consultar', async () => {
    const h = makeHarness({ workouts: [] })
    await h.service.refresh()
    const oldStart = NOW - 10 * DAY
    const recentStart = NOW - 30 * 60_000
    const recentEnd = NOW - 10 * 60_000
    h.state.workouts = [
      timed(1, 'w-old', oldStart, oldStart + HOUR),
      timed(2, 'w-recent', recentStart, recentEnd),
    ]
    h.setNow(NOW + 60 * 60_000)
    vi.mocked(h.bridge.readHeartRate).mockClear()
    vi.mocked(h.bridge.readHeartRate).mockResolvedValue({
      granted: true,
      samples: [sample(recentStart + 60_000, 130)],
    })
    await h.service.refresh()
    expect(vi.mocked(h.bridge.readHeartRate).mock.calls.map(([range]) => range)).toEqual([
      { startMs: recentStart, endMs: recentEnd },
    ])
  })
})

describe('sync por tipo (T4 review)', () => {
  it('un permiso concedido más tarde recibe su primera lectura de 30 días', async () => {
    const h = makeHarness({
      status: { available: true, granted: { ...NONE, heartRate: true } },
    })
    await h.service.refresh()
    expect(h.bridge.readSleep).not.toHaveBeenCalled()
    h.setNow(NOW + HOUR)
    h.state.status = { available: true, granted: { ...NONE, heartRate: true, sleep: true } }
    await h.service.refresh()
    expect(h.bridge.readSleep).toHaveBeenCalledWith({
      startMs: new Date(2026, 11, 22 - 29, 0, 0, 0).getTime(),
      endMs: NOW + HOUR,
    })
  })

  it('un permiso revocado y concedido de nuevo vuelve a leer 30 días', async () => {
    const h = makeHarness()
    await h.service.refresh()
    h.setNow(NOW + HOUR)
    h.state.status = { available: true, granted: { ...ALL, sleep: false } }
    await h.service.refresh()
    expect(h.bridge.readSleep).toHaveBeenCalledTimes(1)
    h.setNow(NOW + 2 * HOUR)
    h.state.status = { available: true, granted: ALL }
    await h.service.refresh()
    expect(h.bridge.readSleep).toHaveBeenCalledTimes(2)
    expect(h.bridge.readSleep).toHaveBeenLastCalledWith({
      startMs: new Date(2026, 11, 22 - 29, 0, 0, 0).getTime(),
      endMs: NOW + 2 * HOUR,
    })
  })

  it('calorías concedidas después releen ejercicio sobre 30 días y luego vuelven a 3 días', async () => {
    const h = makeHarness({
      status: { available: true, granted: { ...ALL, calories: false } },
    })
    await h.service.refresh()
    vi.mocked(h.bridge.readExerciseSessions).mockClear()
    h.setNow(NOW + HOUR)
    h.state.status = { available: true, granted: ALL }
    await h.service.refresh()
    expect(h.bridge.readExerciseSessions).toHaveBeenLastCalledWith({
      startMs: new Date(2026, 11, 22 - 29, 0, 0, 0).getTime(),
      endMs: NOW + HOUR,
    })
    h.setNow(NOW + 2 * HOUR)
    await h.service.refresh()
    expect(h.bridge.readExerciseSessions).toHaveBeenLastCalledWith({
      startMs: NOW + HOUR - 3 * DAY,
      endMs: NOW + 2 * HOUR,
    })
  })

  it('un tipo con error no frena ni saltea a los demás: cada uno avanza y el que falló reintenta 30 días', async () => {
    const h = makeHarness()
    h.state.failSleep = true
    const first = await h.service.refresh()
    expect(first.outcomes).toMatchObject({ sleep: 'error', restingHeartRate: 'ok' })
    expect(h.metaStore.get(WEARABLE_LAST_SYNC_META_KEY)).toBe(new Date(NOW).toISOString())

    h.setNow(NOW + HOUR)
    h.state.failSleep = false
    vi.mocked(h.bridge.readSleep).mockClear()
    vi.mocked(h.bridge.readRestingHeartRate).mockClear()
    vi.mocked(h.bridge.readExerciseSessions).mockClear()
    await h.service.refresh()
    expect(h.bridge.readSleep).toHaveBeenLastCalledWith({
      startMs: new Date(2026, 11, 22 - 29, 0, 0, 0).getTime(),
      endMs: NOW + HOUR,
    })
    expect(h.bridge.readRestingHeartRate).toHaveBeenLastCalledWith({
      startMs: NOW - 3 * DAY,
      endMs: NOW + HOUR,
    })
    expect(h.bridge.readExerciseSessions).toHaveBeenLastCalledWith({
      startMs: NOW - 3 * DAY,
      endMs: NOW + HOUR,
    })
  })

  it('si todos los tipos fallan no se mueve la última actualización visible', async () => {
    const h = makeHarness()
    h.state.failSleep = true
    h.state.failResting = true
    h.state.failExercise = true
    h.state.failHeartRate = true
    const result = await h.service.refresh()
    expect(result.outcomes).toEqual({
      heartRate: 'error',
      sleep: 'error',
      restingHeartRate: 'error',
      exercise: 'error',
      calories: 'error',
    })
    expect(h.metaStore.has(WEARABLE_LAST_SYNC_META_KEY)).toBe(false)
  })
})
