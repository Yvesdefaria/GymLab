// Propósito: Efectos secundarios de aplicar remoto (S8): no re-encola en la outbox, no evalúa/celebra logros localmente (solo aplica achievementClaims remotos), no llama a notificaciones y avanza la época de supresión de efectos derivados.
// Cubre: F150 U5 (S5, S8, diseño §4.2, §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullSideEffects.test.ts
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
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

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../src')
const readSource = (relative: string): string =>
  readFileSync(path.join(SRC, relative), 'utf8')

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

  it('el motor de bajada no toca evaluación de logros ni notificaciones y los hooks respetan la época remota', () => {
    const pull = readSource('data/sync/pull.ts')
    expect(pull).toContain('markRemoteApplyTransaction')
    expect(pull).not.toContain('evaluateAchievementClaims')
    expect(pull).not.toContain('claimIfAbsent')
    expect(pull).not.toContain('localNotifications')
    expect(pull).not.toContain('scheduleRestAlert')
    expect(readSource('data/achievements/claimsWriter.ts')).toContain('getRemoteApplyEpoch')
    expect(readSource('domain/notifications.ts')).toContain('getRemoteApplyEpoch')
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
