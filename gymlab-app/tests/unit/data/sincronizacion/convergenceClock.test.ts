// Propósito: El modelo de convergencia detecta un reloj del servidor que retrocede (muestras de reloj o `server_updated_at` con revisión creciente) y reporta el fallo como del entorno con el fallo original incluido; con el reloj sano reporta la divergencia tal cual (nunca la tapa).
// Cubre: F150 U5/U7 T3c (S8, semilla 1433) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/convergenceClock.test.ts
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import {
  runConvergenceModel,
  type ServerClockSample,
} from '../../../helpers/sincronizacion/convergenceModel'
import { ConvergenceLedger } from '../../../helpers/sincronizacion/convergenceLedger'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { ACCOUNT_A, SERVER_NOW } from '../../../helpers/sincronizacion/pullFixtures'
import { SyncPushTransportError, type SyncPushResponse } from '@/domain/sync'
import type { SyncPullRow } from '@/domain/syncPull'

const t = (offsetMs: number): string => new Date(SERVER_NOW.getTime() + offsetMs).toISOString()

const pullRow = (revision: number, serverUpdatedAt: string): SyncPullRow =>
  ({
    table_name: 'bodyWeight',
    record_key: '2026-12-01',
    uid: null,
    data: { localDate: '2026-12-01', weightKg: 80, createdAt: t(0), updatedAt: t(0) },
    deleted: false,
    deleted_at: null,
    client_updated_at: t(0),
    server_updated_at: serverUpdatedAt,
    revision,
  }) as unknown as SyncPullRow

const failingServer: { push: () => Promise<SyncPushResponse>; pull: () => Promise<SyncPullRow[]> } = {
  async push() {
    throw new SyncPushTransportError('server', 'unavailable')
  },
  async pull() {
    return []
  },
}

const runWithClock = (serverClock: () => ServerClockSample) =>
  runConvergenceModel({
    seed: 1433,
    accountId: ACCOUNT_A,
    server: failingServer,
    operationsPerDevice: 1,
    pageSize: 1,
    baseClockMs: SERVER_NOW.getTime(),
    maxRounds: 2,
    serverClock,
  })

describe('F150 U7 T3c · reloj del servidor en el modelo de convergencia', () => {
  it('un reloj del servidor que retrocede reporta el fallo como entorno y conserva el fallo original', async () => {
    let calls = 0
    const samples: ServerClockSample[] = [
      { serverNowMs: SERVER_NOW.getTime(), hostNowMs: SERVER_NOW.getTime() },
      { serverNowMs: SERVER_NOW.getTime() - 7_000, hostNowMs: SERVER_NOW.getTime() + 5_000 },
    ]
    const run = runWithClock(() => samples[Math.min(calls++, samples.length - 1)])
    await expect(run).rejects.toThrow(
      /reloj del servidor retrocedido \(entorno, no divergencia del modelo\).*(retrocedió 7000 ms).*fallo original: .*cola no quedó vacía/,
    )
  }, 60_000)

  it('con el reloj sano (hacia delante) el fallo sale tal cual, sin atribuirlo al reloj', async () => {
    let calls = 0
    const run = runWithClock(() => ({
      serverNowMs: SERVER_NOW.getTime() + calls++ * 100,
      hostNowMs: SERVER_NOW.getTime(),
    }))
    await expect(run).rejects.toThrow(/la cola no quedó vacía en 4 ciclos/)
    await expect(run).rejects.not.toThrow(/reloj del servidor/)
  }, 60_000)

  it('las filas bajadas con revisión creciente y server_updated_at anterior delatan el retroceso', async () => {
    const ledger = new ConvergenceLedger()
    let rows: SyncPullRow[] = [pullRow(10, t(0)), pullRow(11, t(-5_000))]
    const observed = ledger.observe({
      async push() {
        return { results: [] }
      },
      async pull() {
        return rows
      },
    })
    await observed.pull('u1', {}, 10)
    expect(ledger.clockRegressions()).toHaveLength(1)
    expect(ledger.clockRegressions()[0]).toMatchObject({
      previousRevision: 10,
      revision: 11,
      backMs: 5_000,
    })
    // Repetir la misma página (cursor que no avanza) no duplica el aviso, y un
    // reloj ya establecido en el valor nuevo no vuelve a avisar hasta otro salto.
    await observed.pull('u1', {}, 10)
    rows = [pullRow(12, t(-3_000))]
    await observed.pull('u1', {}, 10)
    expect(ledger.clockRegressions()).toHaveLength(1)
    rows = [pullRow(13, t(-8_000))]
    await observed.pull('u1', {}, 10)
    expect(ledger.clockRegressions()).toHaveLength(2)
  })

  it('una corrida sana contra el servidor falso reporta el reloj sin retrocesos', async () => {
    const fake = new FakeSyncServer({ now: () => SERVER_NOW })
    const result = await runConvergenceModel({
      seed: 1322,
      accountId: ACCOUNT_A,
      server: {
        async push(userId, rows) {
          return fake.push(userId, rows)
        },
        async pull(userId, cursors, limit) {
          return fake.pull(userId, cursors, limit)
        },
      },
      operationsPerDevice: 4,
      pageSize: 1,
      baseClockMs: SERVER_NOW.getTime(),
      maxRounds: 60,
      serverClock: () => ({ serverNowMs: SERVER_NOW.getTime(), hostNowMs: SERVER_NOW.getTime() }),
    })
    expect(result.clock.backwards).toEqual([])
    expect(result.clock.samples.length).toBeGreaterThan(0)
  }, 60_000)

  it('filas con server_updated_at que retrocede en la corrida quedan reportadas como fuente revision', async () => {
    const fake = new FakeSyncServer({ now: () => SERVER_NOW })
    const result = await runConvergenceModel({
      seed: 1322,
      accountId: ACCOUNT_A,
      server: {
        async push(userId, rows) {
          return fake.push(userId, rows)
        },
        async pull(userId, cursors, limit) {
          const rows = await fake.pull(userId, cursors, limit)
          return rows.map((row) => ({
            ...row,
            server_updated_at: new Date(SERVER_NOW.getTime() - Number(row.revision) * 1_000).toISOString(),
          })) as SyncPullRow[]
        },
      },
      operationsPerDevice: 4,
      pageSize: 1,
      baseClockMs: SERVER_NOW.getTime(),
      maxRounds: 60,
    })
    expect(result.clock.backwards.length).toBeGreaterThan(0)
    expect(result.clock.backwards.every((entry) => entry.source === 'revision')).toBe(true)
  }, 60_000)
})
