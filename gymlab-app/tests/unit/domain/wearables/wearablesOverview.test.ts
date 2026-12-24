// Propósito: Armado puro del resumen de wearables: última sesión con pulso, último sueño, pulso en reposo, entrenos del reloj sin pareja, etiquetas de origen y última actualización.
// Cubre: Fase 161 T4 (S4, S6, S7, S9) · Ejecutar: npx vitest run tests/unit/domain/wearables/wearablesOverview.test.ts
import { describe, expect, it } from 'vitest'
import {
  buildWearablesOverview,
  type WearableDayRecord,
  type WearableSessionRecord,
  type WorkoutHeartRateRecord,
} from '@/domain/wearables'
import type { Workout } from '@/domain/types'

const workout = (over: Partial<Workout> & { id: number; uid: string }): Workout => ({
  startedAt: '2026-12-21T10:00:00.000Z',
  finishedAt: '2026-12-21T11:00:00.000Z',
  routineId: null,
  routineDayId: null,
  localDate: '2026-12-21',
  notes: '',
  ...over,
})

const hr = (over: Partial<WorkoutHeartRateRecord> & { workoutUid: string }): WorkoutHeartRateRecord => ({
  id: 1,
  source: 'com.reloj',
  avgBpm: 128,
  maxBpm: 160,
  sampleCount: 12,
  curveKind: 'curve',
  points: [{ t: 1, bpm: 128 }],
  updatedAt: '2026-12-21T11:00:00.000Z',
  ...over,
})

const day = (over: Partial<WearableDayRecord> & { localDate: string }): WearableDayRecord => ({
  id: 1,
  sleepStartMs: 1_000,
  sleepEndMs: 2_000,
  sleepAsleepMinutes: 430,
  sleepSource: 'com.reloj',
  restingHeartRate: 56,
  restingHeartRateAt: 1_500,
  restingHeartRateSource: 'com.reloj',
  updatedAt: '2026-12-21T08:00:00.000Z',
  ...over,
})

const session = (over: Partial<WearableSessionRecord> & { id: number }): WearableSessionRecord => ({
  externalId: 's1',
  sessionKey: 'com.reloj:s1',
  startMs: Date.parse('2026-12-21T10:15:00.000Z'),
  endMs: Date.parse('2026-12-21T10:45:00.000Z'),
  localDate: '2026-12-21',
  type: 'strength_training',
  title: 'Pesas',
  calories: 210,
  source: 'com.reloj',
  updatedAt: '2026-12-21T11:00:00.000Z',
  ...over,
})

describe('buildWearablesOverview', () => {
  it('sin datos devuelve un resumen vacío honesto', () => {
    const overview = buildWearablesOverview({
      workouts: [],
      heartRates: [],
      days: [],
      sessions: [],
      labels: {},
      lastUpdatedAt: null,
    })
    expect(overview).toEqual({
      latestSession: null,
      lastSleep: null,
      restingHeartRate: null,
      unmatchedWatchSessions: [],
      sourceLabel: null,
      lastUpdatedAt: null,
    })
  })

  it('elige la última sesión terminada con pulso y le asocia las calorías del reloj', () => {
    const older = workout({ id: 1, uid: 'w-1' })
    const latest = workout({
      id: 2,
      uid: 'w-2',
      startedAt: '2026-12-22T10:00:00.000Z',
      finishedAt: '2026-12-22T11:00:00.000Z',
      localDate: '2026-12-22',
    })
    const overview = buildWearablesOverview({
      workouts: [older, latest],
      heartRates: [hr({ workoutUid: 'w-1' }), hr({ workoutUid: 'w-2', source: 'com.otro' })],
      days: [],
      sessions: [
        session({ id: 1, sessionKey: 'com.reloj:s1' }),
        session({
          id: 2,
          externalId: 's2',
          sessionKey: 'com.otro:s2',
          source: 'com.otro',
          startMs: Date.parse('2026-12-22T10:10:00.000Z'),
          endMs: Date.parse('2026-12-22T10:50:00.000Z'),
          calories: 260,
          localDate: '2026-12-22',
        }),
      ],
      labels: { 'com.otro': 'Reloj Otro' },
      lastUpdatedAt: '2026-12-22T12:00:00.000Z',
    })
    expect(overview.latestSession).toMatchObject({
      workout: { id: 2, uid: 'w-2' },
      heartRate: { workoutUid: 'w-2', avgBpm: 128 },
      sourceLabel: 'Reloj Otro',
      watchCalories: 260,
    })
    expect(overview.sourceLabel).toBe('Reloj Otro')
    expect(overview.lastUpdatedAt).toBe('2026-12-22T12:00:00.000Z')
  })

  it('toma el sueño y pulso en reposo más recientes y lista solo entrenos sin pareja', () => {
    const overview = buildWearablesOverview({
      workouts: [workout({ id: 1, uid: 'w-1' })],
      heartRates: [],
      days: [
        day({ id: 1, localDate: '2026-12-20', sleepAsleepMinutes: 400, restingHeartRate: 55 }),
        day({ id: 2, localDate: '2026-12-21', sleepAsleepMinutes: 460, restingHeartRate: 58, sleepSource: 'com.reloj' }),
      ],
      sessions: [
        session({ id: 1, sessionKey: 'com.reloj:paired' }),
        session({
          id: 2,
          externalId: 'solo',
          sessionKey: 'com.reloj:solo',
          startMs: Date.parse('2026-12-20T15:00:00.000Z'),
          endMs: Date.parse('2026-12-20T16:00:00.000Z'),
          localDate: '2026-12-20',
          calories: 90,
        }),
      ],
      labels: { 'com.reloj': 'FitCloudPro' },
      lastUpdatedAt: null,
    })
    expect(overview.lastSleep).toEqual({
      localDate: '2026-12-21',
      startMs: 1_000,
      endMs: 2_000,
      asleepMinutes: 460,
      source: 'com.reloj',
      sourceLabel: 'FitCloudPro',
    })
    expect(overview.restingHeartRate).toEqual({
      localDate: '2026-12-21',
      t: 1_500,
      bpm: 58,
      source: 'com.reloj',
      sourceLabel: 'FitCloudPro',
    })
    expect(overview.unmatchedWatchSessions).toHaveLength(1)
    expect(overview.unmatchedWatchSessions[0]).toMatchObject({
      id: 'solo',
      calories: 90,
      sourceLabel: 'FitCloudPro',
    })
  })

  it('sin etiqueta del plugin muestra el paquete tal cual (sin lógica por marca)', () => {
    const overview = buildWearablesOverview({
      workouts: [],
      heartRates: [],
      days: [day({ localDate: '2026-12-21', sleepSource: 'com.desconocido.watch' })],
      sessions: [],
      labels: {},
      lastUpdatedAt: null,
    })
    expect(overview.lastSleep?.sourceLabel).toBe('com.desconocido.watch')
  })
})
