// Propósito: Prueba de convergencia de tres teléfonos contra el servidor falso con árbitro independiente (ledger de envíos aceptados + tabla de decisión padre→hijo): operaciones aleatorias en las 21 tablas sincronizadas, periodos offline, cortes de red, relojes desfasados y cierres de app; página 1, 7 y 500; al menos 40 semillas en el suite normal dentro de 60 s; imprime la semilla al fallar.
// Cubre: F150 U5/U9 T4b (S2, S5, S8, S9, L7–L8, diseño §4.4) · Ejecutar: npx vitest run tests/unit/data/sincronizacion/syncConvergence.test.ts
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

describe('modelo de convergencia (servidor falso, tres teléfonos y ledger)', () => {
  it('40 semillas convergen al estado esperado del ledger con páginas 1, 7 y 500 en menos de 60 s', async () => {
    const started = Date.now()
    const pageSizes = [1, 7, 500] as const
    const usedPageSizes = new Set<number>()
    for (let index = 0; index < 40; index += 1) {
      const seed = [11, 20261229, 77, 101, 509][index % 5] + index * 37
      const pageSize = index % 8 === 0 ? 1 : index % 2 === 0 ? 7 : 500
      usedPageSizes.add(pageSize)
      const server = new FakeSyncServer({ now: () => SERVER_NOW })
      let result: Awaited<ReturnType<typeof runConvergenceModel>>
      try {
        result = await runConvergenceModel({
          seed,
          accountId: ACCOUNT_A,
          server: adapterFor(server),
          operationsPerDevice: 10,
          pageSize,
          baseClockMs: SERVER_NOW.getTime(),
          maxRounds: 120,
        })
      } catch (error) {
        throw new Error(`semilla=${seed} pageSize=${pageSize}: ${error instanceof Error ? error.message : String(error)}`)
      }
      expect(result.seed, `semilla ${seed}`).toBe(seed)
      expect(result.operations, `semilla ${seed}`).toBe(30)
      expect(result.syncCalls, `semilla ${seed}`).toBeGreaterThan(0)
    }
    expect([...usedPageSizes].sort((a, b) => a - b)).toEqual([...pageSizes])
    expect(Date.now() - started).toBeLessThan(60_000)
  }, 60_000)

  it.skipIf(process.env.CONV_LARGE !== '1')(
    'manual/env: 150 semillas x 30 operaciones convergen al ledger con páginas 1, 7 y 500',
    async () => {
      const pageSizes = [1, 7, 500] as const
      for (let index = 0; index < 150; index += 1) {
        const seed = 5000 + index * 101
        const pageSize = pageSizes[index % 3]
        const server = new FakeSyncServer({ now: () => SERVER_NOW })
        try {
          const result = await runConvergenceModel({
            seed,
            accountId: ACCOUNT_A,
            server: adapterFor(server),
            operationsPerDevice: 10,
            pageSize,
            baseClockMs: SERVER_NOW.getTime(),
            maxRounds: 140,
          })
          expect(result.operations).toBe(30)
        } catch (error) {
          throw new Error(
            `semilla=${seed} pageSize=${pageSize}: ${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }
    },
    240_000,
  )
})
