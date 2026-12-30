// Propósito: Efectos secundarios de aplicar remoto (S8): no re-encola en la outbox, no evalúa/celebra logros localmente (solo aplica achievementClaims remotos), no llama a notificaciones y avanza la época de supresión de efectos derivados.
// Cubre: F150 U5 (S5, S8, diseño §4.2, §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullSideEffects.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { getRemoteApplyEpoch } from '@/data/repositories/dexie/syncMarks'
import {
  T0,
  T1,
  nextUid,
  openAccount,
  outboxRows,
  pullTo,
  pushRemote,
  retryRows,
  rowsOf,
  server,
  setWire,
  tombstoneRows,
  workoutWire,
  makeWire,
} from '../../../helpers/sincronizacion/pullFixtures'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

describe('efectos derivados de aplicar remoto', () => {
  it('aplica claims remotos y no crea claims, outbox, tombstones ni reintentos por su cuenta', async () => {
    const db = await openAccount()
    const srv = server()
    const workoutUid = nextUid()
    const setUid = nextUid()
    const claimKey = 'primer-ano:once'
    pushRemote(srv, [
      workoutWire(workoutUid, { uid: workoutUid }),
      setWire(setUid, workoutUid, 5, { uid: setUid }, { weightKg: 120, reps: 5 }),
      makeWire('achievementClaims', claimKey, {
        uid: nextUid(),
        achievementId: 'primer-ano',
        claimKey,
        cycleKey: 'once',
        earnedLocalDate: '2026-12-01',
        criteriaVersion: 'v1',
        createdAt: T0,
        updatedAt: T0,
      }),
    ])
    const beforeEpoch = getRemoteApplyEpoch()
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    expect(getRemoteApplyEpoch()).toBeGreaterThan(beforeEpoch)
    const claims = await rowsOf(db, 'achievementClaims')
    expect(claims.map((c) => c.claimKey)).toEqual([claimKey])
    expect(await outboxRows(db)).toEqual([])
    expect(await tombstoneRows(db)).toEqual([])
    expect(await retryRows(db)).toEqual([])
    // Los PRs derivados sí se reconstruyen por la bajada.
    expect((await rowsOf(db, 'prs')).some((pr) => pr.exerciseId === 5)).toBe(true)
  })

  it('aplicar remoto marca el origen de las filas de actividad y no crea claims locales', async () => {
    const db = await openAccount()
    const srv = server()
    const workoutUid = nextUid()
    const setUid = nextUid()
    pushRemote(srv, [
      workoutWire(workoutUid, { uid: workoutUid }),
      setWire(setUid, workoutUid, 5, { uid: setUid }),
    ])
    const result = await pullTo(srv, { db }).pull()
    expect(result.status).toBe('done')
    const state = await rowsOf(db, 'syncState')
    const origins = state
      .map((row) => String(row.key ?? ''))
      .filter((key) => key.startsWith('origin:'))
    expect(origins).toContain(`origin:workouts:${encodeURIComponent(workoutUid)}`)
    expect(origins).toContain(`origin:workoutSets:${encodeURIComponent(setUid)}`)
    expect(await rowsOf(db, 'achievementClaims')).toEqual([])
    expect(await outboxRows(db)).toEqual([])
  })

  it('una fila remota con tombstone se aplica sin crear outbox nuevo', async () => {
    const db = await openAccount()
    const uid = nextUid()
    const srv = server()
    pushRemote(srv, [workoutWire(uid, { uid, client_updated_at: T0 })])
    await pullTo(srv, { db }).pull()
    pushRemote(srv, [
      workoutWire(uid, {
        uid,
        client_updated_at: T1,
        deleted: true,
        deleted_at: T1,
        data: {},
      }),
    ])
    await pullTo(srv, { db }).pull()
    expect(await outboxRows(db)).toEqual([])
    expect((await tombstoneRows(db)).map((s) => s.recordKey)).toContain(uid)
  })
})
