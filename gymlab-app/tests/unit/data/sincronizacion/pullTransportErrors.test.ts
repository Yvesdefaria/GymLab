// Propósito: Errores de transporte de la bajada U5: red caída/offline deja estado y no toca cursor ni datos; 5xx reintenta; 401 deja needs_reauth; respuesta inválida reintenta; al volver la red el siguiente ciclo aplica.
// Cubre: F150 U5 (S1, S5, S8, diseño §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/pullTransportErrors.test.ts
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import type { SyncPullRow, SyncPullTransport } from '@/domain/syncPull'
import {
  cursorOf,
  openAccount,
  pullTo,
  pushRemote,
  rowsOf,
  server,
  workoutWire,
  nextUid,
} from '../../../helpers/sincronizacion/pullFixtures'
import { closeOpened } from '../../../helpers/sincronizacion/syncDb'

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  setAccountsUiEnabledForTests(false)
  await closeOpened()
})

const failing = (error: unknown): SyncPullTransport => ({
  async pull() {
    throw error
  },
})

describe('errores de red y autorización en pull', () => {
  it('sin respuesta de red queda offline, sin tocar datos ni cursores, y luego se recupera', async () => {
    const db = await openAccount()
    const srv = server()
    const uid = nextUid()
    pushRemote(srv, [workoutWire(uid, { uid })])
    const result = await pullTo(srv, {
      db,
      transport: failing(new TypeError('Failed to fetch')),
    }).pull()
    expect(result.status).toBe('offline')
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await cursorOf(db, 'workouts')).toBe(0)
    expect(await db.table('syncState').get('state')).toMatchObject({
      status: 'offline',
      lastError: 'network',
    })
    const ok = await pullTo(srv, { db }).pull()
    expect(ok.status).toBe('done')
    expect(await rowsOf(db, 'workouts')).toHaveLength(1)
  })

  it('5xx y respuesta inválida reintentan sin avanzar cursor', async () => {
    const db = await openAccount()
    const srv = server()
    const uid = nextUid()
    pushRemote(srv, [workoutWire(uid, { uid })])
    const retry = await pullTo(srv, {
      db,
      transport: failing({ status: 503, message: 'Service Unavailable' }),
    }).pull()
    expect(retry.status).toBe('retry')
    expect(retry.errorCode).toBe('http_503')
    expect(await db.table('syncState').get('state')).toMatchObject({
      status: 'retry',
      lastError: 'http_503',
    })
    const invalid = await pullTo(srv, {
      db,
      transport: { async pull() { return 'no-array' as unknown as SyncPullRow[] } },
    }).pull()
    expect(invalid.status).toBe('retry')
    expect(await cursorOf(db, 'workouts')).toBe(0)
  })

  it('401 queda needs_reauth con datos y cursores intactos', async () => {
    const db = await openAccount()
    const srv = server()
    const uid = nextUid()
    pushRemote(srv, [workoutWire(uid, { uid })])
    const result = await pullTo(srv, {
      db,
      transport: failing({ status: 401, message: 'Unauthorized' }),
    }).pull()
    expect(result.status).toBe('needs_reauth')
    expect(result.errorCode).toBe('unauthorized')
    expect(await rowsOf(db, 'workouts')).toEqual([])
    expect(await cursorOf(db, 'workouts')).toBe(0)
    expect(await db.table('syncState').get('state')).toMatchObject({
      status: 'needs_reauth',
      lastError: 'unauthorized',
    })
  })

  it('sin cuenta/sesión válida no llama al transporte ni escribe', async () => {
    const db = await openAccount()
    const srv = server()
    const uid = nextUid()
    pushRemote(srv, [workoutWire(uid, { uid })])
    let calls = 0
    const transport: SyncPullTransport = {
      async pull() {
        calls += 1
        return []
      },
    }
    const noSession = await pullTo(srv, {
      db,
      transport,
      getSession: async () => null,
    }).pull()
    expect(noSession).toMatchObject({ status: 'deferred', reason: 'session_missing' })
    const expired = await pullTo(srv, { db, transport, isSessionValid: () => false }).pull()
    expect(expired).toMatchObject({ status: 'deferred', reason: 'session_expired' })
    expect(calls).toBe(0)
    expect(await cursorOf(db, 'workouts')).toBe(0)
  })
})
