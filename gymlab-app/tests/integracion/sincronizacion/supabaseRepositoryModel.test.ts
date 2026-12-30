// Propósito: modelo de convergencia S10–S11 con repositorios reales de tres teléfonos contra el SQL real local de Supabase: 60 semillas x 40+ operaciones (borrar/recrear entreno, rutina, editar rutina/días/ítems, alimentos, metas, programa activo, vínculos), cola vacía en 4 ciclos, sin huérfanas ni resurrecciones.
// Cubre: F150 T4f (S3, S10, S11, L12–L13) · Ejecutar: CONV_SQL_LARGE=1 npx vitest run tests/integracion/sincronizacion/supabaseRepositoryModel.test.ts
import 'fake-indexeddb/auto'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/data/repositories/dexie/db', async () => {
  const { activeDeviceDb } = await import('../../helpers/sincronizacion/activeDeviceDb')
  const proxy = new Proxy({} as Record<PropertyKey, unknown>, {
    get(_target, prop) {
      const db = activeDeviceDb() as unknown as Record<PropertyKey, unknown>
      const value = Reflect.get(db, prop, db)
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(db) : value
    },
  })
  return { db: proxy, SEED_VERSION: '34' }
})

import { createSupabaseAuthRepository } from '@/data/repositories/authRepo'
import { runConvergenceModel } from '../../helpers/sincronizacion/convergenceModel'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../../../..')
const HEALTH_URL = 'http://127.0.0.1:54321/auth/v1/health'

interface StackConfig { url: string; anonKey: string }

const parseStatusEnv = (output: string): StackConfig | null => {
  let url = ''
  let anonKey = ''
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim()
    const match = /^([A-Z0-9_]+)="([^"]*)"$/.exec(line)
    if (!match) continue
    if (match[1] === 'API_URL') url = match[2]
    if (match[1] === 'ANON_KEY') anonKey = match[2]
  }
  return url && anonKey ? { url, anonKey } : null
}

const readLocalStack = async (): Promise<StackConfig | null> => {
  try {
    const health = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(600) })
    if (!health.ok) return null
  } catch {
    return null
  }
  try {
    const output = execSync('npx --yes supabase@3.8.0 status -o env', {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 20_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return parseStatusEnv(output)
  } catch {
    return null
  }
}

const stack = await readLocalStack()
const localIt = stack ? describe : describe.skip

const memoryStorage = (initial: { key: string; value: string }) => {
  const values = new Map<string, string>([[initial.key, initial.value]])
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() { return values.size },
  }
}

const sessionStorageKey = (url: string): string =>
  'sb-' + new URL(url).hostname.split('.')[0] + '-auth-token'

interface TestUser { session: Session; client: SupabaseClient }

const makeUser = async (label: string): Promise<TestUser> => {
  const cfg = stack!
  const client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const email = 'repo-' + label + '-' + randomUUID().slice(0, 8) + '@ejemplo.test'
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
  return { session, client }
}

const authRepoFor = (user: TestUser) => {
  const cfg = stack!
  return createSupabaseAuthRepository({
    readEnv: () => ({ url: cfg.url, anonKey: cfg.anonKey }),
    redirectTo: () => 'http://127.0.0.1:3000/',
    storage: memoryStorage({
      key: sessionStorageKey(cfg.url),
      value: JSON.stringify(user.session),
    }),
  })
}

localIt('modelo con repositorios reales contra Supabase local', () => {
  it.skipIf(process.env.CONV_SQL_LARGE !== '1')(
    'env CONV_SQL_LARGE=1: 60 semillas x 40+ operaciones convergen contra el SQL real (páginas 1, 7 y 500)',
    async () => {
      const pageSizes = [1, 7, 500] as const
      for (let index = 0; index < 60; index += 1) {
        const user = await makeUser('repo' + index)
        const authRepo = authRepoFor(user)
        const userId = user.session.user.id
        const pageSize = pageSizes[index % pageSizes.length]
        try {
          const result = await runConvergenceModel({
            seed: 1322 + index * 37,
            accountId: userId,
            operationsPerDevice: 14,
            pageSize,
            baseClockMs: Date.now(),
            maxRounds: 160,
            repositories: true,
            server: {
              async push(uid, rows) { return authRepo.pushSyncRows(rows, uid) },
              async pull(_uid, cursors, limit) { return authRepo.pullSyncRows(cursors, limit, userId) },
            },
          })
          expect(result.operations, `seed=${1322 + index * 37}`).toBeGreaterThanOrEqual(40)
        } catch (error) {
          throw new Error(`index=${index}: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
    },
    260_000,
  )
})
