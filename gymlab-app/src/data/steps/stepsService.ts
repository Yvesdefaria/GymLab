// Servicio único de pasos diarios (Fase 160 Ola 2, T5/S3; 07c H2/H10):
// única vía para dailySteps y su meta/zancada, el alta manual y el sync de salud.
// Envuelve stepRepo, stepsSync y healthSyncController sin cambiar su lógica.
import { toLocalDateStr } from '@/domain/dates'
import { calculateCalories, calculateDistance } from '@/domain/stepsTracker'
import type { DailyStepsEntry, StepSource } from '@/domain/types'
import { track } from '@/lib/telemetry'
import type { HealthBridge } from '@/data/healthBridge'
import {
  connectHealthSync,
  getHealthSyncStatus,
  refreshHealthSync,
  resetHealthSyncController,
  runStartupHealthSync,
  subscribeHealthSync,
  subscribeHealthSyncResults,
  type HealthSyncStatus,
} from '@/data/healthSyncController'
import { stepRepo, type StepRepository } from '@/data/repositories/facades/steps'
import {
  resetHealthSyncSessionCaches,
  syncStepsFromHealth,
  type SyncMode,
  type SyncResult,
} from '@/data/stepsSync'

export type { HealthSyncStatus } from '@/data/healthSyncController'

export type DailyStepsWrite = Pick<
  DailyStepsEntry,
  'localDate' | 'steps' | 'distanceKm' | 'calories' | 'source'
>

export interface StepsHealthPort {
  getStatus(): HealthSyncStatus
  subscribe(listener: (status: HealthSyncStatus) => void): () => void
  refresh(): Promise<void>
  connect(): Promise<void>
  runStartup(): Promise<void>
  reset(): void
}

export interface StepsServiceDeps {
  repo?: StepRepository
  syncFromHealth?: (bridge?: HealthBridge, mode?: SyncMode) => Promise<SyncResult>
  track?: typeof track
  health?: StepsHealthPort
  resetSessionCaches?: () => void
  subscribeHealthSyncResults?: (listener: (result: SyncResult) => void) => () => void
}

export interface StepsService {
  getAll(): Promise<DailyStepsEntry[]>
  getByDate(localDate: string): Promise<DailyStepsEntry | undefined>
  getToday(localDate?: string): Promise<DailyStepsEntry | undefined>
  getRange(from: string, to: string): Promise<DailyStepsEntry[]>
  getGoal(): Promise<number>
  getStrideLengthCm(): Promise<number>
  recordSteps(steps: number, source?: StepSource, localDate?: string): Promise<number>
  upsert(entry: DailyStepsWrite): Promise<number>
  bulkUpsert(entries: DailyStepsWrite[]): Promise<number>
  delete(id: number): Promise<unknown>
  setGoal(steps: number): Promise<unknown>
  syncFromHealth(bridge?: HealthBridge, mode?: SyncMode): Promise<SyncResult>
  resetHealthSyncSessionCaches(): void
  getHealthStatus(): HealthSyncStatus
  subscribeHealth(listener: (status: HealthSyncStatus) => void): () => void
  refreshHealth(): Promise<void>
  connectHealth(): Promise<void>
  runStartupHealth(): Promise<void>
  resetHealth(): void
  subscribe(listener: () => void): () => void
  reset(): void
}

const defaultHealthPort: StepsHealthPort = {
  getStatus: () => getHealthSyncStatus(),
  subscribe: (listener) => subscribeHealthSync(listener),
  refresh: () => refreshHealthSync(),
  connect: () => connectHealthSync(),
  runStartup: () => runStartupHealthSync(),
  reset: () => resetHealthSyncController(),
}

export const createStepsService = (overrides: StepsServiceDeps = {}): StepsService => {
  const repo = overrides.repo ?? stepRepo
  const health = overrides.health ?? defaultHealthPort
  const runHealthSync = overrides.syncFromHealth ?? syncStepsFromHealth
  const trackEvent = overrides.track ?? track
  const resetSessionCaches = overrides.resetSessionCaches ?? resetHealthSyncSessionCaches
  const listeners = new Set<() => void>()

  const notify = (): void => {
    for (const listener of listeners) listener()
  }

  const subscribeResults =
    overrides.subscribeHealthSyncResults ?? (overrides.health ? undefined : subscribeHealthSyncResults)
  if (subscribeResults) {
    subscribeResults((result) => {
      if ((result.days ?? 0) > 0) notify()
    })
  }

  const syncFromHealth = async (
    bridge?: HealthBridge,
    mode: SyncMode = 'interactive',
  ): Promise<SyncResult> => {
    const result = await runHealthSync(bridge, mode)
    if ((result.days ?? 0) > 0) notify()
    return result
  }

  return {
    getAll: () => repo.getAll(),
    getByDate: (localDate) => repo.getByDate(localDate),
    getToday: (localDate = toLocalDateStr()) => repo.getByDate(localDate),
    getRange: (from, to) => repo.getRange(from, to),
    getGoal: () => repo.getGoal(),
    getStrideLengthCm: () => repo.getStrideLengthCm(),

    recordSteps: async (steps, source = 'manual', localDate = toLocalDateStr()) => {
      const strideLengthCm = await repo.getStrideLengthCm()
      const distanceKm = calculateDistance(steps, strideLengthCm)
      const calories = calculateCalories(steps, 0)
      const id = await repo.upsert({ localDate, steps, distanceKm, calories, source })
      trackEvent('steps_recorded', { source })
      notify()
      return id
    },
    upsert: async (entry) => {
      const id = await repo.upsert(entry)
      notify()
      return id
    },
    bulkUpsert: async (entries) => {
      const written = await repo.bulkUpsert(entries)
      if (written > 0) notify()
      return written
    },
    delete: async (id) => {
      const result = await repo.delete(id)
      notify()
      return result
    },
    setGoal: async (steps) => {
      const result = await repo.setGoal(steps)
      notify()
      return result
    },

    syncFromHealth,
    resetHealthSyncSessionCaches: () => resetSessionCaches(),
    getHealthStatus: () => health.getStatus(),
    subscribeHealth: (listener) => health.subscribe(listener),
    refreshHealth: () => health.refresh(),
    connectHealth: () => health.connect(),
    runStartupHealth: () => health.runStartup(),
    resetHealth: () => health.reset(),

    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    reset: () => {
      listeners.clear()
    },
  }
}

export const stepsService: StepsService = createStepsService()
