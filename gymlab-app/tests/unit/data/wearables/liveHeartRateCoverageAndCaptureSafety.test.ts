// Propósito: Cobertura y captura del pulso en vivo: entre fuentes gana la que cubre más minutos (ambos órdenes en repo y merge), la captura sobrevive a storage corrupto/cuota y un reloj atrasado conserva muestras sin duplicar ni minutos falsos.
// Cubre: Fase 161 T8c (S10)
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { applyIdentityMerge } from '@/data/identityMergeApply'
import { wearableRepo } from '@/data/repositories/facades/wearables'
import { summarizeWorkoutHeartRate } from '@/domain/wearables'
import {
  appendLiveSamplesToCapture,
  buildLiveHeartRateSummary,
  startLiveCapture,
  trimLiveCapture,
  LIVE_CAPTURE_MAX_BUCKETS,
} from '@/domain/liveHeartRate'
import {
  decodeLiveHeartRateCapture,
  saveLiveHeartRateCapture,
  loadLiveHeartRateCapture,
} from '@/data/liveHeartRateCapture'

const START = Date.parse('2026-12-24T10:00:00.000Z')
const END = START + 60 * 60_000
const W = { startedAt: new Date(START).toISOString(), finishedAt: new Date(END).toISOString() }

const btSummary = () => {
  // 300 muestras a 1 Hz entre el minuto 10 y el 15.
  const samples = Array.from({ length: 300 }, (_, i) => ({
    seq: i + 1,
    t: START + 10 * 60_000 + i * 1000,
    bpm: 100 + (i % 30),
  }))
  const cap = appendLiveSamplesToCapture(startLiveCapture(W.startedAt), samples)
  return buildLiveHeartRateSummary(W.startedAt, W.finishedAt, cap)!
}
const hcSummary = () =>
  summarizeWorkoutHeartRate(
    W,
    Array.from({ length: 60 }, (_, i) => ({
      t: START + i * 60_000 + 30_000,
      bpm: 90 + (i % 40),
      source: 'com.watch',
    })),
  )!

const reset = async () => {
  if (db.isOpen()) db.close()
  await Dexie.delete('GymLabDB')
}
beforeEach(async () => {
  await reset()
  await db.open()
  await db.workouts.add({
    id: 1,
    uid: 'w-1',
    startedAt: W.startedAt,
    finishedAt: W.finishedAt,
    routineId: null,
    routineDayId: null,
    localDate: '2026-12-24',
    notes: '',
    updatedAt: '2026-12-24T11:00:00.000Z',
  } as never)
})
afterEach(reset)

describe('Bluetooth 5 min/300 vs Health Connect 60 min/60', () => {
  it('los resúmenes llevan cobertura 5 vs 60', () => {
    expect(btSummary()).toMatchObject({ source: 'live:bluetooth', sampleCount: 300, coveredMinutes: 5 })
    expect(hcSummary()).toMatchObject({ source: 'com.watch', sampleCount: 60, coveredMinutes: 60 })
  })

  it('repo: BT y luego HC -> HC; HC y luego BT -> HC; nunca se mezclan', async () => {
    await wearableRepo.upsertHeartRates([{ workoutUid: 'w-1', ...btSummary() }])
    await wearableRepo.upsertHeartRates([{ workoutUid: 'w-1', ...hcSummary() }])
    const a = await wearableRepo.getHeartRateByWorkoutUid('w-1')
    expect(a).toMatchObject(hcSummary())
    await wearableRepo.upsertHeartRates([{ workoutUid: 'w-1', ...btSummary() }])
    const b = await wearableRepo.getHeartRateByWorkoutUid('w-1')
    expect(b).toMatchObject(hcSummary())
    expect(b!.points.some((p) => 'breakBefore' in p)).toBe(false)
  })

  it('merge en ambos sentidos -> HC', async () => {
    await wearableRepo.upsertHeartRates([{ workoutUid: 'w-1', ...btSummary() }])
    await applyIdentityMerge(createDexieMaintenance(db), {
      workoutHeartRates: [
        { id: 9, workoutUid: 'w-1', ...hcSummary(), updatedAt: '2026-12-20T00:00:00.000Z' },
      ],
    } as never)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-1')).toMatchObject(hcSummary())
    await applyIdentityMerge(createDexieMaintenance(db), {
      workoutHeartRates: [
        { id: 10, workoutUid: 'w-1', ...btSummary(), updatedAt: '2027-01-01T00:00:00.000Z' },
      ],
    } as never)
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-1')).toMatchObject(hcSummary())
  })

  it('una fila legacy sin coveredMinutes compara por muestras como antes', async () => {
    const legacy = { ...hcSummary() } as Record<string, unknown>
    delete legacy.coveredMinutes
    await db.table('workoutHeartRates').add({
      id: 1,
      workoutUid: 'w-1',
      ...legacy,
      updatedAt: '2026-12-24T11:00:00.000Z',
    })
    await wearableRepo.upsertHeartRates([{ workoutUid: 'w-1', ...btSummary() }])
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-1'))!.source).toBe('live:bluetooth')
  })
})

describe('captura: robustez y reloj atrasado', () => {
  it('valores corruptos de localStorage nunca lanzan y no cargan nada', () => {
    for (const raw of [
      '{',
      'null',
      '[]',
      '{"v":1,"s":5,"b":[]}',
      '{"v":1,"s":"x","b":"no"}',
      '{"v":1,"s":"' +
        W.startedAt +
        '","b":[["a",1,1,1],[1e400,1,1,1],[0,-5,1,300]]}',
    ]) {
      expect(() => decodeLiveHeartRateCapture(raw)).not.toThrow()
    }
    const mem = new Map<string, string>([
      [
        'gymlab.liveHeartRateCapture',
        '{"v":1,"s":"' + W.startedAt + '","b":[[' + START + ',-50,1,999]]}',
      ],
    ])
    const st = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    }
    const loaded = loadLiveHeartRateCapture(st, W.startedAt)
    expect(loaded === null || buildLiveHeartRateSummary(W.startedAt, W.finishedAt, loaded) === null).toBe(
      true,
    )
  })

  it('reloj atrasado 1 h a mitad del entreno: conserva las dos muestras, sin duplicados ni duración negativa y con cobertura honesta', () => {
    let cap = appendLiveSamplesToCapture(startLiveCapture(W.startedAt), [
      { seq: 1, t: START + 30 * 60_000, bpm: 120 },
    ])
    cap = appendLiveSamplesToCapture(cap, [{ seq: 2, t: START + 20 * 60_000, bpm: 130 }])
    expect(cap.buckets.reduce((a, b) => a + b.count, 0)).toBe(2)
    expect(cap.buckets).toEqual([{ t: START + 30 * 60_000, sum: 250, count: 2, max: 130 }])
    // Releer la misma muestra no duplica.
    expect(appendLiveSamplesToCapture(cap, [{ seq: 2, t: START + 20 * 60_000, bpm: 130 }])).toBe(cap)
    const summary = buildLiveHeartRateSummary(W.startedAt, W.finishedAt, cap)!
    expect(summary.sampleCount).toBe(2)
    expect(summary.coveredMinutes).toBe(1)
    const times = summary.points.map((p) => p.t)
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it('más de 12 h: ignora las muestras posteriores y acota los cubos', () => {
    const s = Array.from({ length: 50 }, (_, i) => ({
      seq: i + 1,
      t: START + 12 * 3600_000 - 25_000 + i * 1000,
      bpm: 100,
    }))
    const cap = trimLiveCapture(appendLiveSamplesToCapture(startLiveCapture(W.startedAt), s))!
    expect(cap.buckets.every((b) => b.t <= START + 12 * 3600_000)).toBe(true)
    expect(cap.buckets.length).toBeLessThanOrEqual(LIVE_CAPTURE_MAX_BUCKETS)
  })

  it('cuota agotada: guardar devuelve false y no lanza', () => {
    const st = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError')
      },
      removeItem: () => undefined,
    }
    const cap = appendLiveSamplesToCapture(startLiveCapture(W.startedAt), [
      { seq: 1, t: START + 1000, bpm: 100 },
    ])
    expect(saveLiveHeartRateCapture(st, cap)).toBe(false)
  })
})
