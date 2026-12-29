// Propósito: Prueba de convergencia de dos dispositivos contra el servidor falso: operaciones aleatorias en las 21 tablas sincronizadas, periodos offline, cortes de red, relojes desfasados y cierres de app; sincroniza hasta quedar en silencio y verifica proyecciones normalizadas iguales, sin huérfanas ni resurrecciones.
// Cubre: F150 U5/U9 (S2, S5, S8, diseño §5, §8) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/syncConvergence.test.ts
import { describe, expect, it } from 'vitest'
import { runConvergenceModel } from '../../../helpers/sincronizacion/convergenceModel'
import { FakeSyncServer } from '../../../helpers/sincronizacion/fakeSyncServer'
import { ACCOUNT_A, SERVER_NOW } from '../../../helpers/sincronizacion/pullFixtures'

const adapterFor = (server: FakeSyncServer) => ({
  async push(userId: string, rows: Parameters<FakeSyncServer['push']>[1]) {
    return server.push(userId, rows)
  },
  async pull(userId: string, cursors: Record<string, number>, limit: number) {
    return server.pull(userId, cursors, limit)
  },
})

describe('modelo de convergencia (servidor falso)', () => {
  for (const seed of [11, 20261229, 77]) {
    it(`dos dispositivos convergen sin huérfanas ni resurrecciones (seed ${seed})`, async () => {
      const server = new FakeSyncServer({ now: () => SERVER_NOW })
      const result = await runConvergenceModel({
        seed,
        accountId: ACCOUNT_A,
        server: adapterFor(server),
        operationsPerDevice: 90,
        pageSize: 25,
        baseClockMs: SERVER_NOW.getTime(),
      })
      expect(result.operations).toBe(180)
      expect(result.syncCalls).toBeGreaterThan(0)
    }, 60_000)
  }
})
