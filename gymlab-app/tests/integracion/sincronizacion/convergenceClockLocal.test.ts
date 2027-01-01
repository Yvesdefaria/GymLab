// Propósito: Repetir la semilla 1433 del modelo de convergencia contra el SQL real registrando el reloj del servidor frente al del host: cada corrida debe converger (30 operaciones) y, si el reloj de Docker/WSL retrocede, se reporta como entorno con su evidencia y no como divergencia aleatoria (el modelo envuelve cualquier fallo con el reloj retrocedido e incluye el fallo original). Solo corre con CONVERGENCE_REPEAT definido: la suite normal no depende del reloj del stack local.
// Cubre: F150 U5/U7 (S2, S8, S9, T3c) · Ejecutar: CONVERGENCE_REPEAT=30 npx vitest run tests/integracion/sincronizacion/convergenceClockLocal.test.ts (se saltea si el stack local no está arriba o si falta CONVERGENCE_REPEAT)
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import { createClient, type Session } from '@supabase/supabase-js'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setAccountsUiEnabledForTests } from '@/contracts/featureFlags'
import { createSupabaseAuthRepository } from '@/data/repositories/authRepo'
import { closeOpened } from '../../helpers/sincronizacion/syncDb'
import { runConvergenceModel } from '../../helpers/sincronizacion/convergenceModel'
import { readLocalStack, readServerClock } from '../../helpers/sincronizacion/localStack'

const stack = await readLocalStack()
const REPEAT_ENV = (process.env.CONVERGENCE_REPEAT ?? '').trim()
const localIt = stack && REPEAT_ENV !== '' ? describe : describe.skip
const REPEAT = Math.max(1, Number(REPEAT_ENV || '1') || 1)
const SEED = Number(process.env.CONVERGENCE_SEED ?? '1433') || 1433

const memoryStorage = (initial: { key: string; value: string }) => {
  const values = new Map<string, string>([[initial.key, initial.value]])
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size
    },
  }
}

const sessionStorageKey = (url: string): string =>
  'sb-' + new URL(url).hostname.split('.')[0] + '-auth-token'

const makeUser = async (label: string): Promise<{ session: Session }> => {
  const cfg = stack!
  const client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const email = 'clock-' + label + '-' + randomUUID().slice(0, 8) + '@ejemplo.test'
  const password = 'secreto-local-123456'
  const signedUp = await client.auth.signUp({ email, password })
  if (signedUp.error) throw signedUp.error
  let session = signedUp.data.session
  if (!session) {
    const signedIn = await client.auth.signInWithPassword({ email, password })
    if (signedIn.error) throw signedIn.error
    session = signedIn.data.session
  }
  if (!session) throw new Error('sin sesion local')
  return { session }
}

beforeEach(() => {
  setAccountsUiEnabledForTests(true)
})

afterEach(async () => {
  await closeOpened()
})

afterAll(() => {
  setAccountsUiEnabledForTests(false)
})

localIt(`convergencia real semilla ${SEED} con reloj del servidor registrado (T3c)`, () => {
  it(`repite ${REPEAT} vez/veces sin divergencia ni reloj del servidor hacia atrás`, async () => {
    const cfg = stack!
    const drifts: number[] = []
    const backwards: Array<{ iteration: number; source: string; backMs: number; detail: string }> = []
    for (let iteration = 0; iteration < REPEAT; iteration += 1) {
      const before = readServerClock()
      const user = await makeUser(`r${iteration}`)
      const storage = memoryStorage({
        key: sessionStorageKey(cfg.url),
        value: JSON.stringify(user.session),
      })
      const authRepo = createSupabaseAuthRepository({
        readEnv: () => ({ url: cfg.url, anonKey: cfg.anonKey }),
        redirectTo: () => 'http://127.0.0.1:3000/',
        storage,
      })
      const userId = user.session.user.id
      const result = await runConvergenceModel({
        seed: SEED,
        accountId: userId,
        operationsPerDevice: 10,
        pageSize: 500,
        baseClockMs: Date.now(),
        maxRounds: 120,
        serverClock: readServerClock,
        server: {
          async push(uid, rows) {
            return authRepo.pushSyncRows(rows, uid)
          },
          async pull(_uid, cursors, limit) {
            return authRepo.pullSyncRows(cursors, limit, userId)
          },
        },
      })
      const after = readServerClock()
      expect(result.operations, `seed=${SEED} iter=${iteration}`).toBe(30)
      for (const entry of result.clock?.backwards ?? []) {
        backwards.push({ iteration, source: entry.source, backMs: entry.backMs, detail: entry.detail })
      }
      for (const sample of result.clock?.samples ?? []) {
        drifts.push(sample.serverNowMs - sample.hostNowMs)
      }
      if (before && after) drifts.push(after.serverNowMs - after.hostNowMs)
    }
    const min = drifts.length > 0 ? Math.min(...drifts) : 0
    const max = drifts.length > 0 ? Math.max(...drifts) : 0
    console.log(
      `[clock] seed=${SEED} repeticiones=${REPEAT} convergencia=OK deriva servidor-host ms: min=${min} max=${max} muestras=${drifts.length} retrocesos=${backwards.length}`,
    )
    expect(drifts.length).toBeGreaterThan(0)
    // El reloj que retrocede es del entorno (Docker/WSL): se reporta como tal, con
    // la evidencia, y nunca se cuenta como divergencia del modelo (las REPEAT
    // corridas ya convergieron arriba).
    if (backwards.length > 0) {
      throw new Error(
        `reloj del servidor retrocedido (entorno Docker/WSL, no divergencia): ${backwards.length} retrocesos en ${REPEAT} corridas convergentes de la semilla ${SEED}; primeros: ${JSON.stringify(backwards.slice(0, 4))}`,
      )
    }
  }, 280_000)
})
