// Propósito: Derivación pura del estado visible de sync (S5–S7): sin ciclo propio, sincronizado con tiempo relativo, cambios pendientes sin contar enviados/sobrescritos/renacimientos, sin conexión, error con última vez, cuota llena como error con cambios guardados, fallidos, en curso, oculto durante entreno y sesión caducada, y sin estado propio cuando cuentas está apagado.
// Cubre: F150 U6 (S5–S7, diseño §4.7) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/syncStatus.test.ts
import { describe, expect, it } from 'vitest'
import type { SyncOutboxRow, SyncStateRow } from '@/domain/sync'
import {
  computeSyncStatus,
  countFailedChanges,
  countPendingChanges,
  earliestRetryAtMs,
  lastSyncAtMsOf,
  relativeSyncTime,
  syncLastSeen,
  type SyncStatusEnv,
} from '@/domain/syncStatus'

const NOW = new Date(2026, 11, 30, 12, 0, 0).getTime()

const env = (over: Partial<SyncStatusEnv> = {}): SyncStatusEnv => ({
  nowMs: NOW,
  online: true,
  running: false,
  manualDeferred: false,
  activeWorkout: false,
  sessionExpired: false,
  accountsEnabled: true,
  ...over,
})

const outboxRow = (over: Partial<SyncOutboxRow> = {}): SyncOutboxRow => ({
  tableName: 'workouts',
  recordKey: 'k',
  op: 'upsert',
  clientUpdatedAt: '2026-12-30T09:00:00.000Z',
  status: 'pending',
  attempts: 0,
  createdAt: '2026-12-30T09:00:00.000Z',
  ...over,
})

const state = (over: Partial<SyncStateRow> = {}): SyncStateRow => ({
  key: 'state',
  ...over,
})

describe('S5 · primera vez y todo subido', () => {
  it('sin ciclo todavía el estado es propio y no afirma que está sincronizado', () => {
    const view = computeSyncStatus({ outbox: [] }, env())
    expect(view).toMatchObject({
      kind: 'never',
      pendingCount: 0,
      failedCount: 0,
      lastSyncAtMs: null,
      relative: null,
      lastSeen: null,
    })
  })

  it('sin cambios pendientes con último ciclo exitoso queda sincronizado con tiempo relativo', () => {
    const lastSyncAt = new Date(NOW - 4 * 60_000).toISOString()
    const view = computeSyncStatus(
      { state: state({ status: 'idle', lastSyncAt }), outbox: [] },
      env(),
    )
    expect(view).toMatchObject({ kind: 'synced', relative: { unit: 'minutes', count: 4 } })
    expect(view?.lastSyncAtMs).toBe(Date.parse(lastSyncAt))
  })

  it('el tiempo relativo cubre menos de 1 min, minutos, horas y días', () => {
    expect(relativeSyncTime(NOW - 30_000, NOW)).toEqual({ unit: 'now' })
    expect(relativeSyncTime(NOW - 59 * 60_000, NOW)).toEqual({ unit: 'minutes', count: 59 })
    expect(relativeSyncTime(NOW - 60 * 60_000, NOW)).toEqual({ unit: 'hours', count: 1 })
    expect(relativeSyncTime(NOW - 23 * 3600_000, NOW)).toEqual({ unit: 'hours', count: 23 })
    expect(relativeSyncTime(NOW - 24 * 3600_000, NOW)).toEqual({ unit: 'days', count: 1 })
    expect(relativeSyncTime(NOW - 50 * 3600_000, NOW)).toEqual({ unit: 'days', count: 2 })
  })

  it('el recuento de pendientes excluye enviados, sobrescritos y renacimientos internos', () => {
    const rows = [
      outboxRow({ recordKey: 'a', status: 'pending' }),
      outboxRow({ recordKey: 'b', status: 'pending', revival: true }),
      outboxRow({ recordKey: 'c', status: 'sent' }),
      outboxRow({ recordKey: 'd', status: 'superseded' }),
      outboxRow({ recordKey: 'e', status: 'failed' }),
      outboxRow({ recordKey: 'f', status: 'failed', lastError: 'parent_failed' }),
    ]
    expect(countPendingChanges(rows)).toBe(1)
    expect(countFailedChanges(rows)).toBe(2)
    const view = computeSyncStatus(
      { state: state({ lastSyncAt: new Date(NOW - 60_000).toISOString() }), outbox: rows },
      env(),
    )
    expect(view).toMatchObject({ kind: 'failed', pendingCount: 1, failedCount: 2 })
  })

  it('con cambios del usuario en cola no dice que está sincronizado', () => {
    const lastSyncAt = new Date(NOW - 4 * 60_000).toISOString()
    const view = computeSyncStatus(
      { state: state({ lastSyncAt }), outbox: [outboxRow()] },
      env(),
    )
    expect(view).toMatchObject({ kind: 'pending', pendingCount: 1 })
  })
})

describe('S5 · sin conexión, error y fallidos', () => {
  it('sin conexión muestra el estado con los cambios guardados', () => {
    const view = computeSyncStatus(
      { outbox: [outboxRow({ recordKey: 'a' }), outboxRow({ recordKey: 'b' }), outboxRow({ recordKey: 'c' })] },
      env({ online: false }),
    )
    expect(view).toMatchObject({ kind: 'offline', pendingCount: 3 })
  })

  it('sin cambios pendientes y sin conexión el estado sigue siendo offline con 0 cambios', () => {
    const view = computeSyncStatus({ outbox: [] }, env({ online: false }))
    expect(view).toMatchObject({ kind: 'offline', pendingCount: 0 })
  })

  it('un error del motor queda como error con su código y la última vez', () => {
    const lastSyncAt = new Date(2026, 11, 30, 9, 12, 0).toISOString()
    const view = computeSyncStatus(
      {
        state: state({ status: 'retry', lastError: 'http_503', lastSyncAt }),
        outbox: [outboxRow({ recordKey: 'a' }), outboxRow({ recordKey: 'b' }), outboxRow({ recordKey: 'c' })],
      },
      env(),
    )
    expect(view).toMatchObject({
      kind: 'error',
      errorCode: 'http_503',
      quotaExceeded: false,
      pendingCount: 3,
      lastSeen: { day: 'today' },
    })
    expect(syncLastSeen(Date.parse(lastSyncAt), NOW)?.day).toBe('today')
    expect(syncLastSeen(new Date(2026, 11, 29, 22, 0, 0).getTime(), NOW)?.day).toBe('yesterday')
    expect(syncLastSeen(new Date(2026, 11, 20, 8, 0, 0).getTime(), NOW)?.day).toBe('earlier')
  })

  it('un estado offline del motor con navegador en línea también es error (el servidor no respondió)', () => {
    const view = computeSyncStatus(
      { state: state({ status: 'offline', lastError: 'network' }), outbox: [outboxRow()] },
      env(),
    )
    expect(view?.kind).toBe('error')
  })

  it('S7 · cuota llena se muestra como error con los cambios guardados, sin promesa de arreglo solo', () => {
    const view = computeSyncStatus(
      {
        state: state({ status: 'retry', lastError: 'quota_exceeded', lastSyncAt: new Date(NOW - 60_000).toISOString() }),
        outbox: [outboxRow({ recordKey: 'a' }), outboxRow({ recordKey: 'b' })],
      },
      env(),
    )
    expect(view).toMatchObject({
      kind: 'error',
      quotaExceeded: true,
      errorCode: 'quota_exceeded',
      pendingCount: 2,
    })
  })

  it('filas failed mandan sobre el error y nunca se ocultan', () => {
    const view = computeSyncStatus(
      {
        state: state({ status: 'retry', lastError: 'http_503' }),
        outbox: [outboxRow({ status: 'failed', lastError: 'invalid_data' }), outboxRow()],
      },
      env(),
    )
    expect(view).toMatchObject({ kind: 'failed', failedCount: 1, pendingCount: 1 })
  })

  it('un ciclo en curso muestra sincronizando por encima del resto', () => {
    const view = computeSyncStatus(
      { state: state({ status: 'retry', lastError: 'http_503' }), outbox: [outboxRow({ status: 'failed' })] },
      env({ running: true }),
    )
    expect(view?.kind).toBe('syncing')
  })
})

describe('S2/S6/S4 · estados ocultos y guards', () => {
  it('durante un entreno activo el estado nunca aparece (solo el aviso manual diferido)', () => {
    const snapshot = {
      state: state({ lastSyncAt: new Date(NOW - 60_000).toISOString() }),
      outbox: [outboxRow()],
    }
    expect(computeSyncStatus(snapshot, env({ activeWorkout: true }))).toBeNull()
    expect(
      computeSyncStatus(snapshot, env({ activeWorkout: true, manualDeferred: true }))?.kind,
    ).toBe('workout_deferred')
  })

  it('con sesión caducada no hay estado propio (manda el aviso de Reconectar)', () => {
    const snapshot = {
      state: state({ lastSyncAt: new Date(NOW - 60_000).toISOString() }),
      outbox: [],
    }
    expect(computeSyncStatus(snapshot, env({ sessionExpired: true }))).toBeNull()
  })

  it('con el interruptor de cuentas apagado no hay estado', () => {
    expect(computeSyncStatus({ outbox: [] }, env({ accountsEnabled: false }))).toBeNull()
  })
})

describe('lecturas auxiliares del snapshot', () => {
  it('lee lastSyncAt válido y el primer nextAttemptAt de la outbox', () => {
    expect(lastSyncAtMsOf(state({ lastSyncAt: 'no-es-fecha' }))).toBeNull()
    expect(lastSyncAtMsOf(undefined)).toBeNull()
    const rows = [
      outboxRow({ recordKey: 'a', nextAttemptAt: '2026-12-30T12:05:00.000Z' }),
      outboxRow({ recordKey: 'b', status: 'failed', nextAttemptAt: '2026-12-30T12:02:00.000Z' }),
      outboxRow({ recordKey: 'c', nextAttemptAt: '2026-12-30T12:01:00.000Z' }),
      outboxRow({ recordKey: 'd', status: 'sent', nextAttemptAt: '2026-12-30T11:00:00.000Z' }),
      outboxRow({ recordKey: 'e', nextAttemptAt: 'basura' }),
    ]
    expect(earliestRetryAtMs(rows)).toBe(Date.parse('2026-12-30T12:01:00.000Z'))
    expect(earliestRetryAtMs([outboxRow({ recordKey: 'z' })])).toBeNull()
  })
})
