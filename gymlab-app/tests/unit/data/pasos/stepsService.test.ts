// Propósito: stepsService es la única vía de pasos diarios: lecturas, alta manual, upsert de sync, meta/zancada y notificación única por escritura.
// Cubre: Fase 160 Ola 2 (T5/S3, 07c H2)
import { describe, expect, it, vi } from 'vitest'
import type { StepRepository } from '@/data/repositories/dexie/stepRepo'
import type { StepsHealthPort } from '@/data/steps/stepsService'
import { createStepsService } from '@/data/steps/stepsService'
import type { SyncResult } from '@/data/stepsSync'
import { toLocalDateStr } from '@/domain/dates'
import { calculateCalories, calculateDistance } from '@/domain/stepsTracker'
import type { DailyStepsEntry, StepSource } from '@/domain/types'

const write = (localDate: string, steps: number, source: StepSource = 'phone') => ({
  localDate,
  steps,
  distanceKm: 1,
  calories: 2,
  source,
})

const makeRepo = (overrides: Partial<StepRepository> = {}): StepRepository => ({
  getAll: vi.fn(async (): Promise<DailyStepsEntry[]> => []),
  getByDate: vi.fn(async () => undefined),
  getRange: vi.fn(async (): Promise<DailyStepsEntry[]> => []),
  upsert: vi.fn(async () => 7),
  bulkUpsert: vi.fn(async (entries) => entries.length),
  delete: vi.fn(async () => undefined),
  getGoal: vi.fn(async () => 8_000),
  setGoal: vi.fn(async () => undefined),
  getStrideLengthCm: vi.fn(async () => 70),
  ...overrides,
})

const makeHealth = (): StepsHealthPort => ({
  getStatus: vi.fn(() => 'idle' as const),
  subscribe: vi.fn(() => () => undefined),
  refresh: vi.fn(async () => undefined),
  connect: vi.fn(async () => undefined),
  runStartup: vi.fn(async () => undefined),
  reset: vi.fn(),
})

describe('stepsService — alta manual', () => {
  it('calcula distancia/calorías con la zancada, persiste y notifica una sola vez', async () => {
    const repo = makeRepo()
    const track = vi.fn()
    const listener = vi.fn()
    const service = createStepsService({
      repo,
      track,
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })
    service.subscribe(listener)

    const id = await service.recordSteps(4_321, 'manual')

    expect(id).toBe(7)
    expect(repo.getStrideLengthCm).toHaveBeenCalledTimes(1)
    expect(repo.upsert).toHaveBeenCalledWith({
      localDate: toLocalDateStr(),
      steps: 4_321,
      distanceKm: calculateDistance(4_321, 70),
      calories: calculateCalories(4_321, 0),
      source: 'manual',
    })
    expect(track).toHaveBeenCalledWith('steps_recorded', { source: 'manual' })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('un fallo de lectura de zancada no escribe ni notifica', async () => {
    const repo = makeRepo({
      getStrideLengthCm: vi.fn(async () => {
        throw new Error('meta caída')
      }),
    })
    const listener = vi.fn()
    const service = createStepsService({
      repo,
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })
    service.subscribe(listener)

    await expect(service.recordSteps(1_000)).rejects.toThrow('meta caída')
    expect(repo.upsert).not.toHaveBeenCalled()
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('stepsService — upsert de sync y suscripción', () => {
  it('bulkUpsert del lote de sync notifica una sola vez (la escritura es el lote entero)', async () => {
    const repo = makeRepo({ bulkUpsert: vi.fn(async () => 2) })
    const listener = vi.fn()
    const service = createStepsService({
      repo,
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })
    service.subscribe(listener)

    const entries = [write('2026-12-18', 6_000), write('2026-12-19', 7_000)]
    const written = await service.bulkUpsert(entries)

    expect(written).toBe(2)
    expect(repo.bulkUpsert).toHaveBeenCalledWith(entries)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('un lote sin días escritos no notifica', async () => {
    const repo = makeRepo({ bulkUpsert: vi.fn(async () => 0) })
    const listener = vi.fn()
    const service = createStepsService({
      repo,
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })
    service.subscribe(listener)

    expect(await service.bulkUpsert([write('2026-12-19', 1_000)])).toBe(0)
    expect(listener).not.toHaveBeenCalled()
  })

  it('syncFromHealth delega en stepsSync y notifica una sola vez si escribió días', async () => {
    const repo = makeRepo()
    const sync = vi.fn(async (): Promise<SyncResult> => ({ status: 'synced', days: 2 }))
    const listener = vi.fn()
    const service = createStepsService({
      repo,
      syncFromHealth: sync,
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })
    service.subscribe(listener)
    const bridge = {}

    const result = await service.syncFromHealth(bridge as never, 'auto')

    expect(result).toEqual({ status: 'synced', days: 2 })
    expect(sync).toHaveBeenCalledWith(bridge, 'auto')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('syncFromHealth sin días escritos no notifica', async () => {
    const sync = vi.fn(async (): Promise<SyncResult> => ({ status: 'synced', days: 0 }))
    const listener = vi.fn()
    const service = createStepsService({
      repo: makeRepo(),
      syncFromHealth: sync,
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })
    service.subscribe(listener)

    await service.syncFromHealth(undefined, 'auto')
    expect(listener).not.toHaveBeenCalled()
  })

  it('un sync disparado por el controlador de salud notifica a los suscriptores una sola vez', () => {
    const listener = vi.fn()
    let onResult: ((result: SyncResult) => void) | undefined
    const service = createStepsService({
      repo: makeRepo(),
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: (cb) => {
        onResult = cb
        return () => undefined
      },
    })
    service.subscribe(listener)

    onResult?.({ status: 'synced', days: 3 })
    expect(listener).toHaveBeenCalledTimes(1)
    onResult?.({ status: 'synced', days: 0 })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('unsubscribe corta las notificaciones y reset limpia los suscriptores', async () => {
    const repo = makeRepo()
    const listener = vi.fn()
    const service = createStepsService({
      repo,
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })
    const unsubscribe = service.subscribe(listener)
    await service.setGoal(9_000)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    await service.setGoal(10_000)
    expect(listener).toHaveBeenCalledTimes(1)

    service.subscribe(listener)
    service.reset()
    await service.setGoal(11_000)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('stepsService — lecturas, meta y zancada', () => {
  it('expone today por rango, meta y zancada desde el repositorio', async () => {
    const today = toLocalDateStr()
    const todayEntry = { ...write(today, 5_000), id: 1, syncedAt: '2026-12-20T00:00:00.000Z' }
    const range = [todayEntry]
    const repo = makeRepo({
      getByDate: vi.fn(async () => todayEntry),
      getRange: vi.fn(async () => range),
      getGoal: vi.fn(async () => 9_500),
      getStrideLengthCm: vi.fn(async () => 74),
    })
    const service = createStepsService({
      repo,
      track: vi.fn(),
      health: makeHealth(),
      subscribeHealthSyncResults: () => () => undefined,
    })

    expect(await service.getToday()).toEqual(todayEntry)
    expect(repo.getByDate).toHaveBeenCalledWith(today)
    expect(await service.getRange('2026-12-01', today)).toEqual(range)
    expect(await service.getGoal()).toBe(9_500)
    expect(await service.getStrideLengthCm()).toBe(74)
  })

  it('delega el estado y las acciones de salud en el puerto inyectado', async () => {
    const health = makeHealth()
    const service = createStepsService({
      repo: makeRepo(),
      track: vi.fn(),
      health,
      subscribeHealthSyncResults: () => () => undefined,
    })

    expect(service.getHealthStatus()).toBe('idle')
    await service.refreshHealth()
    await service.connectHealth()
    await service.runStartupHealth()
    const listener = vi.fn()
    service.subscribeHealth(listener)
    service.resetHealth()

    expect(health.getStatus).toHaveBeenCalled()
    expect(health.refresh).toHaveBeenCalledTimes(1)
    expect(health.connect).toHaveBeenCalledTimes(1)
    expect(health.runStartup).toHaveBeenCalledTimes(1)
    expect(health.subscribe).toHaveBeenCalledTimes(1)
    expect(health.reset).toHaveBeenCalledTimes(1)
  })
})
