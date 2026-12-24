// Propósito: Reglas puras de wearables: origen por sesión/noche/día, curva vs sparse con tope de 120 puntos, tope de 12 h, asociación por solape ≥ 50 %, ventanas 30 días/3 días y estados de permiso.
// Cubre: Fase 161 T4 (S4, S6, S7, S9) · Ejecutar: npx vitest run tests/unit/domain/wearables/wearables.test.ts
import { describe, expect, it } from 'vitest'
import {
  FIRST_SYNC_DAYS,
  MAX_HEART_RATE_POINTS,
  MAX_WORKOUT_HEART_RATE_MS,
  REREAD_DAYS,
  labelForSource,
  nextSyncRange,
  normalizeWatchSessions,
  selectRestingHeartRateByDay,
  selectSleepByNight,
  statusFromPermissions,
  summarizeWorkoutHeartRate,
  unmatchedWatchSessions,
  isWatchSessionAssociated,
  watchCaloriesForWorkout,
  watchSessionForWorkout,
  workoutHeartRateWindow,
} from '@/domain/wearables'

const MIN = 60_000
const DAY = 86_400_000

const workout = (
  startedAt: string,
  finishedAt: string | null,
): { startedAt: string; finishedAt: string | null } => ({ startedAt, finishedAt })

const samples = (
  src: string,
  fromMs: number,
  count: number,
  stepMs: number,
  bpmAt: (index: number) => number = (index) => 120 + index,
) =>
  Array.from({ length: count }, (_, index) => ({
    t: fromMs + index * stepMs,
    bpm: bpmAt(index),
    source: src,
  }))

describe('estado de permisos', () => {
  const none = {
    heartRate: false,
    sleep: false,
    restingHeartRate: false,
    exercise: false,
    calories: false,
  }
  const all = {
    heartRate: true,
    sleep: true,
    restingHeartRate: true,
    exercise: true,
    calories: true,
  }

  it('sin plataforma disponible → unavailable', () => {
    expect(statusFromPermissions({ available: false, granted: all })).toBe('unavailable')
  })

  it('disponible sin permisos → notConnected', () => {
    expect(statusFromPermissions({ available: true, granted: none })).toBe('notConnected')
  })

  it('disponible con algunos permisos → partial', () => {
    expect(
      statusFromPermissions({ available: true, granted: { ...none, sleep: true } }),
    ).toBe('partial')
  })

  it('disponible con todos los permisos → connected', () => {
    expect(statusFromPermissions({ available: true, granted: all })).toBe('connected')
  })
})

describe('pulso de la sesión', () => {
  const start = new Date(2026, 11, 22, 10, 0, 0).getTime()
  const end = new Date(2026, 11, 22, 11, 0, 0).getTime()
  const w = workout(new Date(start).toISOString(), new Date(end).toISOString())

  it('elige el origen con más muestras dentro de la sesión y nunca mezcla orígenes', () => {
    const all = [
      ...samples('com.a', start, 4, 5 * MIN, () => 100),
      ...samples('com.b', start + MIN, 8, 5 * MIN, () => 150),
      ...samples('com.c', start + 2 * MIN, 2, 5 * MIN, () => 200),
    ]
    const result = summarizeWorkoutHeartRate(w, all)
    expect(result).toMatchObject({
      source: 'com.b',
      sampleCount: 8,
      avgBpm: 150,
      maxBpm: 150,
      curveKind: 'sparse',
    })
    expect(result?.points).toHaveLength(8)
    expect(result?.points.every((point) => point.bpm === 150)).toBe(true)
  })

  it('en empate de cantidad gana el paquete alfabéticamente menor', () => {
    const all = [
      ...samples('com.zeta', start, 2, MIN, () => 140),
      ...samples('com.alfa', start, 2, MIN, () => 90),
    ]
    expect(summarizeWorkoutHeartRate(w, all)?.source).toBe('com.alfa')
  })

  it('solo usa muestras dentro de la ventana de la sesión terminada', () => {
    const all = [
      { t: start - 1, bpm: 60, source: 'com.a' },
      ...samples('com.a', start, 2, MIN, () => 130),
      { t: end + 1, bpm: 200, source: 'com.a' },
    ]
    const result = summarizeWorkoutHeartRate(w, all)
    expect(result).toMatchObject({ sampleCount: 2, maxBpm: 130, avgBpm: 130 })
  })

  it('sin sesión terminada o sin muestras no inventa un resumen', () => {
    expect(summarizeWorkoutHeartRate(workout(new Date(start).toISOString(), null), samples('com.a', start, 2, MIN))).toBeNull()
    expect(summarizeWorkoutHeartRate(w, [])).toBeNull()
  })

  it('calcula medio y máximo antes de reducir y guarda como mucho 120 puntos', () => {
    const all = samples('com.a', start, 200, 15_000, (index) => (index === 50 ? 185 : 120))
    const result = summarizeWorkoutHeartRate(w, all)!
    expect(result.sampleCount).toBe(200)
    expect(result.maxBpm).toBe(185)
    expect(result.avgBpm).toBe(Math.round((199 * 120 + 185) / 200))
    expect(result.points).toHaveLength(MAX_HEART_RATE_POINTS)
    expect(result.points[0]).toEqual({ t: start, bpm: 120 })
    expect(result.points.at(-1)).toEqual({ t: start + 199 * 15_000, bpm: 120 })
  })

  it('curva con ≥ 10 muestras y al menos 1 cada 5 min de media; si no, sparse', () => {
    const curveSamples = samples('com.a', start, 10, 5 * MIN, (index) => 110 + index)
    expect(summarizeWorkoutHeartRate(w, curveSamples)?.curveKind).toBe('curve')

    const sparseByCount = samples('com.a', start, 9, MIN, (index) => 110 + index)
    expect(summarizeWorkoutHeartRate(w, sparseByCount)?.curveKind).toBe('sparse')

    const sparseByGap = samples('com.a', start, 12, 6 * MIN, (index) => 110 + index)
    expect(summarizeWorkoutHeartRate(w, sparseByGap)?.curveKind).toBe('sparse')
  })

  it('cap de 12 h: un entreno absurdamente largo no suma muestras más allá del tope', () => {
    const longW = workout(
      new Date(start).toISOString(),
      new Date(start + 30 * 60 * MIN).toISOString(),
    )
    expect(workoutHeartRateWindow(longW)).toEqual({
      startMs: start,
      endMs: start + MAX_WORKOUT_HEART_RATE_MS,
    })
    const all = [
      ...samples('com.a', start, 3, MIN, () => 130),
      { t: start + MAX_WORKOUT_HEART_RATE_MS + 1, bpm: 190, source: 'com.a' },
    ]
    const result = summarizeWorkoutHeartRate(longW, all)
    expect(result).toMatchObject({ sampleCount: 3, maxBpm: 130, avgBpm: 130 })
  })
})

describe('sueño por noche', () => {
  const wake = (day: number, hour = 7) => new Date(2026, 11, day, hour, 0, 0).getTime()

  it('noche = fecha local del despertar y gana el sueño más largo', () => {
    const result = selectSleepByNight([
      { id: 'a', startMs: wake(21, 23) - DAY, endMs: wake(21), asleepMinutes: 400, source: 'com.a' },
      { id: 'b', startMs: wake(21, 23) - DAY, endMs: wake(21), asleepMinutes: 430, source: 'com.b' },
      { id: 'c', startMs: wake(22, 23) - DAY, endMs: wake(22), asleepMinutes: 450, source: 'com.a' },
    ])
    expect(result).toHaveLength(2)
    expect(result.find((night) => night.localDate === '2026-12-21')).toMatchObject({
      source: 'com.b',
      asleepMinutes: 430,
    })
    expect(result.find((night) => night.localDate === '2026-12-22')).toMatchObject({
      source: 'com.a',
      asleepMinutes: 450,
    })
  })

  it('empate de duración gana el paquete alfabéticamente menor y no suma orígenes', () => {
    const result = selectSleepByNight([
      { id: '1', startMs: wake(20, 23) - DAY, endMs: wake(20), asleepMinutes: 420, source: 'com.zeta' },
      { id: '2', startMs: wake(20, 23) - DAY, endMs: wake(20), asleepMinutes: 420, source: 'com.alfa' },
    ])
    expect(result).toEqual([
      {
        localDate: '2026-12-20',
        startMs: wake(20, 23) - DAY,
        endMs: wake(20),
        asleepMinutes: 420,
        source: 'com.alfa',
      },
    ])
  })
})

describe('pulso en reposo del día', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour, 0, 0).getTime()

  it('toma el último registro del día local, sin promediar orígenes', () => {
    const result = selectRestingHeartRateByDay([
      { t: at(21, 6), bpm: 58, source: 'com.a' },
      { t: at(21, 22), bpm: 62, source: 'com.b' },
      { t: at(22, 7), bpm: 55, source: 'com.a' },
    ])
    expect(result).toEqual([
      { localDate: '2026-12-21', t: at(21, 22), bpm: 62, source: 'com.b' },
      { localDate: '2026-12-22', t: at(22, 7), bpm: 55, source: 'com.a' },
    ])
  })

  it('empate del último instante entre orígenes gana el alfabéticamente menor', () => {
    const t = at(21, 6)
    const result = selectRestingHeartRateByDay([
      { t, bpm: 60, source: 'com.zeta' },
      { t, bpm: 59, source: 'com.alfa' },
    ])
    expect(result[0]).toMatchObject({ bpm: 59, source: 'com.alfa' })
  })
})

describe('entrenos del reloj y asociación por solape', () => {
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute, 0).getTime()
  const w = workout(
    new Date(at(22, 10)).toISOString(),
    new Date(at(22, 11)).toISOString(),
  )

  const sessions = normalizeWatchSessions([
    {
      id: 's1',
      startMs: at(22, 10, 15),
      endMs: at(22, 10, 45),
      type: 'strength_training',
      title: 'Pesas',
      calories: 220,
      source: 'com.reloj',
    },
    {
      id: 's2',
      startMs: at(22, 15),
      endMs: at(22, 15, 30),
      type: 'walking',
      title: null,
      calories: 80,
      source: 'com.reloj',
    },
  ])

  it('normaliza con clave estable origen:id y fecha local de inicio', () => {
    expect(sessions[0]).toEqual({
      id: 's1',
      sessionKey: 'com.reloj:s1',
      startMs: at(22, 10, 15),
      endMs: at(22, 10, 45),
      localDate: '2026-12-22',
      type: 'strength_training',
      title: 'Pesas',
      calories: 220,
      source: 'com.reloj',
    })
  })

  it('asocia si solapa ≥ 50 % de la duración del más corto con un Workout terminado', () => {
    const session = sessions[0] // 30 min dentro de 60 min -> 100 % del más corto
    expect(watchSessionForWorkout(w, [session!])?.sessionKey).toBe('com.reloj:s1')
    const half = normalizeWatchSessions([
      {
        id: 'half',
        startMs: at(22, 10, 30),
        endMs: at(22, 11, 30), // solapa 30 de 60 = 50 %
        type: 'other',
        title: null,
        calories: 100,
        source: 'com.reloj',
      },
    ])
    expect(watchSessionForWorkout(w, half)?.id).toBe('half')
    const lessThanHalf = normalizeWatchSessions([
      {
        id: 'less',
        startMs: at(22, 10, 31),
        endMs: at(22, 11, 31), // solapa 29 de 60 < 50 %
        type: 'other',
        title: null,
        calories: 100,
        source: 'com.reloj',
      },
    ])
    expect(watchSessionForWorkout(w, lessThanHalf)).toBeNull()
    expect(unmatchedWatchSessions(lessThanHalf, [w])).toHaveLength(1)
  })

  it('un workout sin finishedAt no asocia; los del reloj sin pareja quedan para Wearables', () => {
    const unfin = workout(new Date(at(22, 10)).toISOString(), null)
    expect(unmatchedWatchSessions(sessions, [unfin])).toHaveLength(2)
    expect(unmatchedWatchSessions(sessions, [w]).map((session) => session.id)).toEqual(['s2'])
  })

  it('las calorías del reloj salen de la sesión asociada sin sumar orígenes', () => {
    expect(watchCaloriesForWorkout(w, sessions)).toBe(220)
    expect(watchCaloriesForWorkout(w, sessions.filter((session) => session.id === 's2'))).toBeNull()
  })

  it('el tope de 12 h no recorta la asociación de un entreno del reloj', () => {
    const longWorkout = workout(
      new Date(at(16, 12)).toISOString(),
      new Date(at(17, 3)).toISOString(),
    )
    const late = normalizeWatchSessions([
      {
        id: 'late',
        startMs: at(17, 1),
        endMs: at(17, 2),
        type: 'walking',
        title: null,
        calories: 80,
        source: 'com.reloj',
      },
    ])[0]!
    expect(isWatchSessionAssociated(late, [longWorkout])).toBe(true)
    expect(watchSessionForWorkout(longWorkout, [late])?.id).toBe('late')
    expect(unmatchedWatchSessions([late], [longWorkout])).toEqual([])
  })
})

describe('entrenos del reloj repetidos por dos apps', () => {
  const at = (hour: number, minute = 0) =>
    new Date(2026, 11, 20, hour, minute, 0).getTime()
  const watch = (
    id: string,
    source: string,
    calories: number | null,
    startMs: number,
    endMs: number,
  ) =>
    normalizeWatchSessions([
      { id, startMs, endMs, type: 'walking', title: null, calories, source },
    ])[0]!

  it('lista una vez el mismo entreno de dos orígenes y prefiere el que trae calorías', () => {
    const noCalories = watch('a', 'com.alfa', null, at(10), at(11))
    const withCalories = watch('b', 'com.zeta', 120, at(10, 10), at(10, 50))
    expect(unmatchedWatchSessions([noCalories, withCalories], []).map((s) => s.sessionKey)).toEqual([
      'com.zeta:b',
    ])
  })

  it('dos entrenos separados de la misma app no se funden por un tercero de otra app', () => {
    const first = watch('1', 'com.alfa', 40, at(12), at(12, 40))
    const bridge = watch('2', 'com.zeta', null, at(12, 20), at(13))
    const second = watch('3', 'com.alfa', 45, at(12, 40), at(13, 20))
    for (const order of [[first, bridge, second], [second, bridge, first]]) {
      expect(unmatchedWatchSessions(order, []).map((s) => s.sessionKey)).toEqual([
        'com.alfa:3',
        'com.alfa:1',
      ])
    }
  })

  it('en empate gana el paquete alfabéticamente menor', () => {
    const zeta = watch('z', 'com.zeta', null, at(10), at(11))
    const alfa = watch('a', 'com.alfa', null, at(10, 15), at(10, 45))
    expect(unmatchedWatchSessions([zeta, alfa], []).map((s) => s.sessionKey)).toEqual([
      'com.alfa:a',
    ])
  })

  it('no deduplica si el solape es menor al 50 % del más corto', () => {
    const a = watch('a', 'com.alfa', 100, at(10), at(11))
    const b = watch('b', 'com.beta', 100, at(10, 31), at(11, 31))
    expect(unmatchedWatchSessions([a, b], [])).toHaveLength(2)
  })
})

describe('etiquetas de origen', () => {
  it('usa la etiqueta del plugin y cae al nombre de paquete si falta (sin lógica por marca)', () => {
    expect(labelForSource({ 'com.fitcloudpro': 'FitCloudPro' }, 'com.fitcloudpro')).toBe('FitCloudPro')
    expect(labelForSource({}, 'com.desconocido.app')).toBe('com.desconocido.app')
  })
})

describe('ventanas de sincronización', () => {
  const now = new Date(2026, 11, 22, 15, 30, 0).getTime()

  it('primera lectura: 30 días locales hasta ahora', () => {
    const range = nextSyncRange(null, now)
    const expectedStart = new Date(2026, 11, 22, 0, 0, 0)
    expectedStart.setDate(expectedStart.getDate() - (FIRST_SYNC_DAYS - 1))
    expect(range).toEqual({ startMs: expectedStart.getTime(), endMs: now, kind: 'first' })
  })

  it('incremental: relee los últimos 3 días desde la última sync', () => {
    const last = now - 60 * MIN
    expect(nextSyncRange(new Date(last).toISOString(), now)).toEqual({
      startMs: last - REREAD_DAYS * DAY,
      endMs: now,
      kind: 'incremental',
    })
  })

  it('última sync corrupta o futura no rompe la ventana', () => {
    expect(nextSyncRange('no-es-fecha', now).kind).toBe('first')
    expect(nextSyncRange(new Date(now + DAY).toISOString(), now)).toEqual({
      startMs: now - REREAD_DAYS * DAY,
      endMs: now,
      kind: 'incremental',
    })
  })
})
