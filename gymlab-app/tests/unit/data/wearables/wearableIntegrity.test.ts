// Propósito: Integridad de wearables entre copia, merge de identidad, outbox y reglas de datos: nada de salud sincroniza, el pulso huérfano no entra al fusionar, los grupos de sueño/reposo y calorías no se borran, duplicados de dos apps se muestran una vez y la asociación usa el intervalo real.
// Cubre: Fase 161 T7b (S4, S6) · Ejecutar: npx vitest run tests/unit/data/wearables/wearableIntegrity.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/data/repositories/dexie/db'
import { createDexieMaintenance } from '@/data/repositories/dexie/maintenanceDexie'
import { exportBackup, importBackup, type BackupFile } from '@/data/backup'
import { applyIdentityMerge } from '@/data/identityMergeApply'
import { wearableRepo } from '@/data/repositories/facades/wearables'
import { loadWearablesOverview } from '@/data/wearableQueries'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { syncWearableData } from '@/data/wearableSync'
import type { WearableBridge } from '@/data/wearableBridge'
import { isWatchSessionAssociated } from '@/domain/wearables'
import { closeOpened, openAccountDb } from '../../../helpers/sincronizacion/syncDb'

const T0 = '2026-12-01T10:00:00.000Z'
const T1 = '2026-12-21T10:00:00.000Z'
const workout = (id: number, uid: string, startedAt: string, finishedAt: string) => ({
  id, uid, startedAt, finishedAt, routineId: null, routineDayId: null,
  localDate: startedAt.slice(0, 10), notes: '', updatedAt: T1,
})
const hr = (workoutUid: string, n = 12) => ({
  workoutUid, source: 'com.a', avgBpm: 120, maxBpm: 150, sampleCount: n,
  curveKind: 'curve' as const, points: [{ t: 1, bpm: 120 }],
})
const reset = async () => { if (db.isOpen()) db.close(); await Dexie.delete('GymLabDB') }
beforeEach(async () => { await reset(); await db.open() })
afterEach(async () => { await reset(); await closeOpened(); setAccountsUiEnabledForTests(false) })

describe('P-outbox: wearable rows and meta never enter syncOutbox', () => {
  it('account db with capture on: wearable tables + wearable meta enqueue nothing', async () => {
    setAccountsUiEnabledForTests(true)
    const acc = await openAccountDb()
    await acc.table('wearableDays').add({ id: 1, localDate: '2026-12-20', sleepStartMs: 1, sleepEndMs: 2, sleepAsleepMinutes: 400, sleepSource: 'com.a', restingHeartRate: null, restingHeartRateAt: null, restingHeartRateSource: null, updatedAt: T1 })
    await acc.table('wearableSessions').add({ id: 1, externalId: 'x', sessionKey: 'com.a:x', startMs: 1, endMs: 2, localDate: '2026-12-20', type: 'walking', title: null, calories: 10, source: 'com.a', updatedAt: T1 })
    await acc.table('workoutHeartRates').add({ id: 1, ...hr('w1'), updatedAt: T1 })
    for (const key of ['wearableConnected', 'wearableLastSyncAt', 'wearableLastSyncByType']) {
      await acc.table('meta').put({ key, value: JSON.stringify(key === 'wearableConnected' ? true : 'x') })
    }
    await acc.table('wearableDays').update(1, { sleepAsleepMinutes: 410 })
    await acc.table('workoutHeartRates').delete(1)
    expect(await acc.table('syncOutbox').count()).toBe(0)
    expect(await acc.table('syncTombstones').count()).toBe(0)
    // control: a workout does enqueue
    await acc.table('workouts').add(workout(1, 'w1', T0, T1))
    expect(await acc.table('syncOutbox').count()).toBeGreaterThan(0)
  })
})

describe('P-backup', () => {
  const seed = async () => {
    await db.workouts.add(workout(1, 'w1', '2026-12-20T10:00:00.000Z', '2026-12-20T11:00:00.000Z'))
    await wearableRepo.upsertDays([{ localDate: '2026-12-20', sleepStartMs: 1, sleepEndMs: 2, sleepAsleepMinutes: 400, sleepSource: 'com.a' }])
    await wearableRepo.upsertSessions([{ externalId: 's', sessionKey: 'com.a:s', startMs: 1, endMs: 2, localDate: '2026-12-20', type: 'walking', title: null, calories: 99, source: 'com.a' }])
    await wearableRepo.upsertHeartRates([hr('w1'), hr('w-gone')])
  }
  const dump = async () => ({
    d: await db.table('wearableDays').toArray(),
    s: await db.table('wearableSessions').toArray(),
    h: await db.table('workoutHeartRates').toArray(),
  })
  it('export -> wipe -> overwrite restore is byte-identical for the three tables (orphan HR pruned)', async () => {
    await seed()
    const before = await dump()
    const file = JSON.parse(JSON.stringify(await exportBackup())) as BackupFile
    await db.table('wearableDays').clear(); await db.table('wearableSessions').clear(); await db.table('workoutHeartRates').clear()
    await wearableRepo.upsertDays([{ localDate: '2026-01-01', restingHeartRate: 50, restingHeartRateAt: 5, restingHeartRateSource: 'z' }])
    await importBackup(file)
    const after = await dump()
    expect(after.d).toEqual(before.d)
    expect(after.s).toEqual(before.s)
    expect(after.h).toEqual(before.h.filter((r) => r.workoutUid === 'w1'))
  })
  it('older backup (v26 file with workouts, no wearable tables): days/sessions kept, HR of restored workout kept', async () => {
    await seed()
    const old: BackupFile = { app: 'GymLab', version: 1, schemaVersion: 26, exportedAt: T1, tables: {
      workouts: [workout(7, 'w1', '2026-12-20T10:00:00.000Z', '2026-12-20T11:00:00.000Z')], workoutSets: [] } } as never
    await importBackup(old)
    expect(await db.table('wearableDays').count()).toBe(1)
    expect(await db.table('wearableSessions').count()).toBe(1)
    expect((await db.table('workoutHeartRates').toArray()).map((r) => r.workoutUid)).toEqual(['w1'])
  })
})

describe('P-merge', () => {
  it('merge keeps target sleep when the source day only brings resting HR (newer)', async () => {
    await wearableRepo.upsertDays([{ localDate: '2026-12-20', sleepStartMs: 1, sleepEndMs: 2, sleepAsleepMinutes: 480, sleepSource: 'com.a' }])
    await db.table('wearableDays').toCollection().modify({ updatedAt: T0 })
    await applyIdentityMerge(createDexieMaintenance(db), {
      wearableDays: [{ id: 9, localDate: '2026-12-20', sleepStartMs: null, sleepEndMs: null, sleepAsleepMinutes: null, sleepSource: null, restingHeartRate: 55, restingHeartRateAt: 3, restingHeartRateSource: 'com.a', updatedAt: T1 }],
    })
    const day = await wearableRepo.getDay('2026-12-20')
    expect({ sleep: day?.sleepAsleepMinutes, rhr: day?.restingHeartRate }).toEqual({ sleep: 480, rhr: 55 })
  })
  it('merge keeps source sleep when the target day only brings resting HR (newer)', async () => {
    await wearableRepo.upsertDays([{ localDate: '2026-12-20', restingHeartRate: 55, restingHeartRateAt: 3, restingHeartRateSource: 'com.a' }])
    await db.table('wearableDays').toCollection().modify({ updatedAt: T1 })
    await applyIdentityMerge(createDexieMaintenance(db), {
      wearableDays: [{ id: 9, localDate: '2026-12-20', sleepStartMs: 1, sleepEndMs: 2, sleepAsleepMinutes: 420, sleepSource: 'com.b', restingHeartRate: null, restingHeartRateAt: null, restingHeartRateSource: null, updatedAt: T0 }],
    })
    const day = await wearableRepo.getDay('2026-12-20')
    expect({ sleep: day?.sleepAsleepMinutes, sleepSource: day?.sleepSource, rhr: day?.restingHeartRate }).toEqual({ sleep: 420, sleepSource: 'com.b', rhr: 55 })
  })
  it('merge keeps session calories when a newer source row brings null (and the reverse)', async () => {
    const session = (over: Record<string, unknown> = {}) => ({
      externalId: 's1', sessionKey: 'com.a:s1', startMs: 1, endMs: 2, localDate: '2026-12-20',
      type: 'walking', title: null, calories: 210, source: 'com.a', ...over,
    })
    await wearableRepo.upsertSessions([session()])
    await db.table('wearableSessions').toCollection().modify({ updatedAt: T0 })
    await applyIdentityMerge(createDexieMaintenance(db), {
      wearableSessions: [{ id: 4, ...session({ calories: null, updatedAt: T1 }) }],
    })
    expect((await wearableRepo.getSessionByKey('com.a:s1'))?.calories).toBe(210)

    await db.table('wearableSessions').toCollection().modify({ calories: null, updatedAt: T1 })
    await applyIdentityMerge(createDexieMaintenance(db), {
      wearableSessions: [{ id: 5, ...session({ calories: 180, updatedAt: T0 }) }],
    })
    expect((await wearableRepo.getSessionByKey('com.a:s1'))?.calories).toBe(180)
  })
  it('merge keeps a richer heart-rate summary when the newer source has fewer samples (and the reverse)', async () => {
    await wearableRepo.upsertHeartRates([hr('w-hr', 20)])
    await db.table('workoutHeartRates').toCollection().modify({ updatedAt: T0 })
    await applyIdentityMerge(createDexieMaintenance(db), {
      workouts: [workout(5, 'w-hr', T0, T1)],
      workoutHeartRates: [{ id: 6, ...hr('w-hr', 5), updatedAt: T1 }],
    })
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-hr'))?.sampleCount).toBe(20)

    await db.table('workoutHeartRates').toCollection().modify({ sampleCount: 5, updatedAt: T1 })
    await applyIdentityMerge(createDexieMaintenance(db), {
      workouts: [workout(5, 'w-hr', T0, T1)],
      workoutHeartRates: [{ id: 7, ...hr('w-hr', 20), updatedAt: T0 }],
    })
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-hr'))?.sampleCount).toBe(20)
  })
  it('merge does not import a heart-rate row whose workout exists nowhere', async () => {
    await applyIdentityMerge(createDexieMaintenance(db), {
      workouts: [workout(5, 'w-src', T0, T1)],
      workoutHeartRates: [{ id: 3, ...hr('w-missing'), updatedAt: T1 }],
    })
    expect(await wearableRepo.getHeartRateByWorkoutUid('w-missing')).toBeUndefined()
  })
  it('merge keeps a heart-rate row whose workout already exists on the device', async () => {
    await db.workouts.add(workout(1, 'w-device', T0, T1))
    await applyIdentityMerge(createDexieMaintenance(db), {
      workoutHeartRates: [{ id: 3, ...hr('w-device', 14), updatedAt: T1 }],
    })
    expect((await wearableRepo.getHeartRateByWorkoutUid('w-device'))?.sampleCount).toBe(14)
  })
})

describe('P-watch-only', () => {
  it('lists a workout duplicated by two apps once and keeps both stored rows', async () => {
    const start = Date.parse('2026-12-20T10:00:00.000Z')
    const end = Date.parse('2026-12-20T11:00:00.000Z')
    const base = {
      startMs: start, endMs: end, localDate: '2026-12-20', type: 'walking', title: null,
    }
    await wearableRepo.upsertSessions([
      { ...base, externalId: 'a', sessionKey: 'com.a:a', calories: null, source: 'com.a' },
      { ...base, externalId: 'b', sessionKey: 'com.b:b', calories: 120, source: 'com.b' },
    ])
    const overview = await loadWearablesOverview({ getLabels: async () => ({}) })
    expect(overview.unmatchedWatchSessions.map((session) => session.sessionKey)).toEqual(['com.b:b'])
    expect(await wearableRepo.getAllSessions()).toHaveLength(2)
  })
})

describe('P-sync rules', () => {
  const meta = () => { const m = new Map<string, unknown>(); return { getJson: async <T,>(k: string, f: T) => (m.has(k) ? (m.get(k) as T) : f), setJson: async (k: string, v: unknown) => { m.set(k, v) }, m } }
  const granted = { available: true, granted: { heartRate: true, sleep: false, restingHeartRate: false, exercise: false, calories: false } }
  const NOW = Date.parse('2026-12-24T18:00:00.000Z')
  const samples = (from: string, to: string, src = 'com.a') => { const out = []; for (let t = Date.parse(from); t <= Date.parse(to); t += 60000) out.push({ t, bpm: 120, source: src }); return out }
  const bridgeWith = (impl: WearableBridge['readHeartRate']): WearableBridge => ({
    getStatus: async () => granted, requestPermissions: async () => granted, readHeartRate: impl,
    readSleep: async () => ({ granted: false, sessions: [] }), readRestingHeartRate: async () => ({ granted: false, records: [] }),
    readExerciseSessions: async () => ({ granted: false, sessions: [] }), getSourceLabels: async () => ({}),
    openHealthConnectSettings: async () => undefined, showHealthConnectInPlayStore: async () => undefined })
  it('partial window failure keeps good windows, reports error, does not advance; retry fills the rest', async () => {
    const wa = workout(1, 'wa', '2026-12-20T10:00:00.000Z', '2026-12-20T11:00:00.000Z')
    const wb = workout(2, 'wb', '2026-12-22T10:00:00.000Z', '2026-12-22T11:00:00.000Z')
    const all = [...samples('2026-12-20T10:00:00.000Z', '2026-12-20T11:00:00.000Z'), ...samples('2026-12-22T10:00:00.000Z', '2026-12-22T11:00:00.000Z')]
    const m = meta()
    let calls = 0
    const r1 = await syncWearableData({ bridge: bridgeWith(async (r) => { calls++; if (calls === 2) throw new Error('boom'); return { granted: true, samples: all.filter((s) => s.t >= r.startMs && s.t <= r.endMs) } }), repo: wearableRepo, workouts: { getAll: async () => [wa, wb] }, meta: m, nowMs: NOW }, granted)
    expect(r1.outcomes.heartRate).toBe('error')
    expect((await wearableRepo.getAllHeartRates()).map((x) => x.workoutUid)).toEqual(['wa'])
    expect((m.m.get('wearableLastSyncByType') as Record<string, string> | undefined)?.heartRate).toBeUndefined()
    const r2 = await syncWearableData({ bridge: bridgeWith(async (r) => ({ granted: true, samples: all.filter((s) => s.t >= r.startMs && s.t <= r.endMs) })), repo: wearableRepo, workouts: { getAll: async () => [wa, wb] }, meta: m, nowMs: NOW }, granted)
    expect(r2.outcomes.heartRate).toBe('ok')
    expect((await wearableRepo.getAllHeartRates()).map((x) => x.workoutUid).sort()).toEqual(['wa', 'wb'])
  })
  it('overlapping workouts: each gets its own window stats from one merged read', async () => {
    const wa = workout(1, 'wa', '2026-12-22T10:00:00.000Z', '2026-12-22T11:00:00.000Z')
    const wb = workout(2, 'wb', '2026-12-22T10:30:00.000Z', '2026-12-22T11:30:00.000Z')
    const all = samples('2026-12-22T10:00:00.000Z', '2026-12-22T11:30:00.000Z')
    let calls = 0
    await syncWearableData({ bridge: bridgeWith(async (r) => { calls++; return { granted: true, samples: all.filter((s) => s.t >= r.startMs && s.t <= r.endMs) } }), repo: wearableRepo, workouts: { getAll: async () => [wa, wb] }, meta: meta(), nowMs: NOW }, granted)
    const rows = await wearableRepo.getAllHeartRates()
    expect(calls).toBe(1)
    expect(rows.map((x) => [x.workoutUid, x.sampleCount]).sort()).toEqual([['wa', 61], ['wb', 61]])
  })
  it('two sources tie on sample count -> alphabetical package wins', async () => {
    const wa = workout(1, 'wa', '2026-12-22T10:00:00.000Z', '2026-12-22T11:00:00.000Z')
    const all = [...samples('2026-12-22T10:00:00.000Z', '2026-12-22T10:09:00.000Z', 'com.z'), ...samples('2026-12-22T10:20:00.000Z', '2026-12-22T10:29:00.000Z', 'com.b')]
    await syncWearableData({ bridge: bridgeWith(async () => ({ granted: true, samples: all })), repo: wearableRepo, workouts: { getAll: async () => [wa] }, meta: meta(), nowMs: NOW }, granted)
    expect((await wearableRepo.getAllHeartRates())[0]).toMatchObject({ source: 'com.b', sampleCount: 10 })
  })
  it('watch session inside a >12 h workout counts as associated (spec: >=50% of the shorter)', () => {
    const w = { startedAt: '2026-12-16T12:00:00.000Z', finishedAt: '2026-12-17T03:00:00.000Z' }
    const session = { startMs: Date.parse('2026-12-17T01:00:00.000Z'), endMs: Date.parse('2026-12-17T02:00:00.000Z') }
    expect(isWatchSessionAssociated(session, [w])).toBe(true)
  })
})
