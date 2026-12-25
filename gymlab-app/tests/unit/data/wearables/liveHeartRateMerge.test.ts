// Propósito: Pulso guardado y fusionado por minutos cubiertos: el resumen de Health Connect elige origen por cobertura (no por muestras), el repo y el merge de identidad comparan cobertura en ambos sentidos con filas viejas sensatas, y la importación valida el campo opcional.
// Cubre: Fase 161 T8b (S10) · Ejecutar: npx vitest run tests/unit/data/wearables/liveHeartRateMerge.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { exportBackup, importBackup, type BackupFile } from '@/data/backup'
import { applyIdentityMerge } from '@/data/identityMergeApply'
import { wearableRepo } from '@/data/repositories/facades/wearables'
import { summarizeWorkoutHeartRate } from '@/domain/wearables'
import { LIVE_HEART_RATE_SOURCE } from '@/domain/liveHeartRate'

const START = Date.parse('2026-12-24T10:00:00.000Z')
const END = START + 60 * 60_000
const WORKOUT = { startedAt: new Date(START).toISOString(), finishedAt: new Date(END).toISOString() }
const MIN = 60_000

const samplesInMinutes = (source: string, minutes: number[], perMinute = 1) =>
  minutes.flatMap((minute) =>
    Array.from({ length: perMinute }, (_, i) => ({
      t: START + minute * MIN + i * 1000,
      bpm: 120 + i,
      source,
    })),
  )

const hrRow = (over: Record<string, unknown> = {}) => ({
  workoutUid: 'w-1',
  source: LIVE_HEART_RATE_SOURCE,
  avgBpm: 130,
  maxBpm: 170,
  sampleCount: 100,
  curveKind: 'curve' as const,
  points: [{ t: START, bpm: 130 }],
  ...over,
})

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}

beforeEach(async () => {
  await reset()
  await db.open()
})

afterEach(async () => {
  await reset()
})

describe('resumen Health Connect por minutos cubiertos', () => {
  it('gana el origen que cubre más minutos distintos aunque tenga menos muestras', () => {
    const summary = summarizeWorkoutHeartRate(WORKOUT, [
      ...samplesInMinutes('com.muchas', [0], 200),
      ...samplesInMinutes('com.cobertura', [0, 5, 10, 15, 20, 25, 30, 35, 40, 45], 1),
    ])
    expect(summary).toMatchObject({
      source: 'com.cobertura',
      sampleCount: 10,
      coveredMinutes: 10,
    })
  })

  it('en empate de minutos cubiertos gana el de más muestras y luego el paquete alfabético', () => {
    const many = summarizeWorkoutHeartRate(WORKOUT, [
      ...samplesInMinutes('com.a', [0, 5, 10], 1),
      ...samplesInMinutes('com.b', [0, 5, 10], 3),
    ])
    expect(many?.source).toBe('com.b')
    const tie = summarizeWorkoutHeartRate(WORKOUT, [
      ...samplesInMinutes('com.zeta', [0, 5], 2),
      ...samplesInMinutes('com.alfa', [0, 5], 2),
    ])
    expect(tie?.source).toBe('com.alfa')
  })
})

describe('upsert del repositorio por minutos cubiertos', () => {
  it('una relectura de Health Connect con más muestras pero menos cobertura no pisa el pulso en vivo', async () => {
    await wearableRepo.upsertHeartRates([
      hrRow({ source: LIVE_HEART_RATE_SOURCE, sampleCount: 100, coveredMinutes: 30 }),
    ])
    expect(
      await wearableRepo.upsertHeartRates([
        hrRow({ source: 'com.reloj', sampleCount: 500, coveredMinutes: 20, maxBpm: 150 }),
      ]),
    ).toBe(0)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-1')).toMatchObject({
      source: LIVE_HEART_RATE_SOURCE,
      maxBpm: 170,
      coveredMinutes: 30,
    })
  })

  it('en sentido inverso una fuente con más cobertura reemplaza aunque tenga menos muestras', async () => {
    await wearableRepo.upsertHeartRates([
      hrRow({ source: 'com.reloj', sampleCount: 500, coveredMinutes: 20 }),
    ])
    expect(
      await wearableRepo.upsertHeartRates([
        hrRow({ source: LIVE_HEART_RATE_SOURCE, sampleCount: 100, coveredMinutes: 30, maxBpm: 165 }),
      ]),
    ).toBe(1)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-1')).toMatchObject({
      source: LIVE_HEART_RATE_SOURCE,
      sampleCount: 100,
      coveredMinutes: 30,
      maxBpm: 165,
    })
  })

  it('empate de cobertura decide por muestras; filas viejas sin el campo siguen comparando por muestras', async () => {
    await wearableRepo.upsertHeartRates([hrRow({ sampleCount: 100, coveredMinutes: 20, maxBpm: 140 })])
    expect(
      await wearableRepo.upsertHeartRates([hrRow({ sampleCount: 150, coveredMinutes: 20, maxBpm: 145 })]),
    ).toBe(1)
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-1'))?.maxBpm).toBe(145)

    // Fila legacy sin coveredMinutes: la relectura legacy con menos muestras no pisa.
    await db.table('workoutHeartRates').toCollection().modify({ coveredMinutes: undefined })
    const legacy = (await db.workoutHeartRates.toArray())[0]!
    await db.table('workoutHeartRates').put({ ...legacy, sampleCount: 200 })
    expect(await wearableRepo.upsertHeartRates([hrRow({ sampleCount: 150, coveredMinutes: 40 })])).toBe(0)
    expect(await wearableRepo.upsertHeartRates([hrRow({ sampleCount: 250 })])).toBe(1)
  })
})

describe('merge de identidad entre dispositivos', () => {
  const seedWorkout = async (uid: string) => {
    await db.workouts.add({
      id: 1,
      uid,
      startedAt: WORKOUT.startedAt,
      finishedAt: WORKOUT.finishedAt,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-24',
      notes: '',
      updatedAt: '2026-12-24T11:00:00.000Z',
    })
  }

  it('mantiene la fuente con más cobertura aunque la copia sea más reciente (y al revés)', async () => {
    await seedWorkout('w-1')
    await wearableRepo.upsertHeartRates([
      hrRow({ workoutUid: 'w-1', source: LIVE_HEART_RATE_SOURCE, coveredMinutes: 30, sampleCount: 100 }),
    ])
    await db.table('workoutHeartRates').toCollection().modify({ updatedAt: '2026-12-24T12:00:00.000Z' })

    // La copia trae más muestras pero menos minutos: no reemplaza.
    await applyIdentityMerge(createDexieMaintenance(db), {
      workoutHeartRates: [
        {
          id: 9,
          ...hrRow({
            workoutUid: 'w-1',
            source: 'com.reloj',
            coveredMinutes: 20,
            sampleCount: 500,
            maxBpm: 150,
          }),
          updatedAt: '2026-12-25T12:00:00.000Z',
        },
      ],
    })
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-1')).toMatchObject({
      source: LIVE_HEART_RATE_SOURCE,
      coveredMinutes: 30,
      maxBpm: 170,
    })

    // En el otro sentido, la copia con más cobertura reemplaza aunque su updatedAt sea viejo.
    await applyIdentityMerge(createDexieMaintenance(db), {
      workoutHeartRates: [
        {
          id: 10,
          ...hrRow({
            workoutUid: 'w-1',
            source: 'com.reloj',
            coveredMinutes: 40,
            sampleCount: 90,
            maxBpm: 180,
          }),
          updatedAt: '2026-12-20T00:00:00.000Z',
        },
      ],
    })
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-1')).toMatchObject({
      source: 'com.reloj',
      coveredMinutes: 40,
      maxBpm: 180,
    })
  })

  it('filas legacy sin cobertura se fusionan por muestras como antes', async () => {
    await seedWorkout('w-1')
    await wearableRepo.upsertHeartRates([
      hrRow({ workoutUid: 'w-1', source: 'com.a', sampleCount: 20 }),
    ])
    await db.table('workoutHeartRates').toCollection().modify({ updatedAt: '2026-12-24T12:00:00.000Z' })
    await applyIdentityMerge(createDexieMaintenance(db), {
      workoutHeartRates: [
        {
          id: 11,
          ...hrRow({ workoutUid: 'w-1', source: 'com.b', sampleCount: 5 }),
          updatedAt: '2026-12-25T12:00:00.000Z',
        },
      ],
    })
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-1'))?.sampleCount).toBe(20)
  })
})

describe('importación valida coveredMinutes', () => {
  it('una copia con coveredMinutes inválido lo quita, y el válido se conserva', async () => {
    const backup: BackupFile = {
      app: 'GymLab',
      version: 1,
      schemaVersion: 27,
      exportedAt: '2026-12-24T12:00:00.000Z',
      tables: {
        workouts: [
          {
            id: 1,
            uid: 'w-1',
            startedAt: WORKOUT.startedAt,
            finishedAt: WORKOUT.finishedAt,
            routineId: null,
            routineDayId: null,
            localDate: '2026-12-24',
            notes: '',
            updatedAt: '2026-12-24T11:00:00.000Z',
          },
        ],
        workoutHeartRates: [
          { id: 1, ...hrRow({ workoutUid: 'w-1', coveredMinutes: 'no-numero' }), updatedAt: '2026-12-24T11:00:00.000Z' },
          { id: 2, ...hrRow({ workoutUid: 'w-2', coveredMinutes: -3 }), updatedAt: '2026-12-24T11:00:00.000Z' },
        ],
      },
    }
    // w-2 no existe: se poda como huérfano; w-1 queda saneado.
    await importBackup(backup)
    const row = await wearableRepo.getHeartRateByWorkoutUid('w-1')
    expect(row).toBeDefined()
    expect(row).not.toHaveProperty('coveredMinutes')

    await importBackup({
      ...backup,
      tables: {
        ...backup.tables,
        workoutHeartRates: [
          { id: 1, ...hrRow({ workoutUid: 'w-1', coveredMinutes: 12.5 }), updatedAt: '2026-12-24T11:00:00.000Z' },
        ],
      },
    })
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-1'))?.coveredMinutes).toBe(12.5)
  })

  it('export → import conserva coveredMinutes', async () => {
    await db.workouts.add({
      id: 1,
      uid: 'w-1',
      startedAt: WORKOUT.startedAt,
      finishedAt: WORKOUT.finishedAt,
      routineId: null,
      routineDayId: null,
      localDate: '2026-12-24',
      notes: '',
      updatedAt: '2026-12-24T11:00:00.000Z',
    })
    await wearableRepo.upsertHeartRates([
      hrRow({ workoutUid: 'w-1', coveredMinutes: 25, source: LIVE_HEART_RATE_SOURCE }),
    ])
    const exported = await exportBackup()
    await db.workoutHeartRates.clear()
    await importBackup(exported)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-1')).toMatchObject({
      coveredMinutes: 25,
      source: LIVE_HEART_RATE_SOURCE,
    })
  })
})
