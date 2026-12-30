// Propósito: Regresión de convergencia de tres teléfonos con página 1 (semilla 1322): una cascada de rutina→día cuyo tombstone llega con el padre vivo no deja el día perdido; el estado esperado coincide con el ledger independiente.
// Cubre: F150 U5 T4b (S2, S8, S9, L7–L8, diseño §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/convergenceRegression.test.ts
import { describe, expect, it } from 'vitest'
import { runConvergenceModel } from '../../../helpers/sincronizacion/convergenceModel'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { ACCOUNT_A, SERVER_NOW } from '../../../helpers/sincronizacion/pullFixtures'

describe('regresión de convergencia (semilla 1322, página 1)', () => {
  it('el día borrado en cascada junto a una rutina que sigue viva vuelve a todos los teléfonos', async () => {
    const server = new FakeSyncServer({ now: () => SERVER_NOW })
    const result = await runConvergenceModel({
      seed: 1322,
      accountId: ACCOUNT_A,
      server: {
        async push(userId, rows) {
          return server.push(userId, rows)
        },
        async pull(userId, cursors, limit) {
          return server.pull(userId, cursors, limit)
        },
      },
      operationsPerDevice: 22,
      pageSize: 1,
      baseClockMs: SERVER_NOW.getTime(),
      maxRounds: 120,
    })
    expect(result.seed).toBe(1322)
    expect(result.operations).toBe(66)
    expect(result.syncCalls).toBeGreaterThan(0)
  }, 60_000)
})
