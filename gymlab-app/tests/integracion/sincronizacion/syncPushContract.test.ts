// Propósito: corre la suite de contrato compartida de sync_push contra el servidor falso siempre y contra el SQL real de Supabase local cuando el stack está arriba.
// Cubre: F150 U4 T2b (S6) · Ejecutar: npx vitest run tests/integracion/sincronizacion/syncPushContract.test.ts
import 'fake-indexeddb/auto'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import type { SyncPushRow } from '@/domain/sync'
import { createSupabaseAuthRepository } from '@/data/repositories/authRepo'
import { createAuthRepoSyncTransport } from '@/data/sync/supabaseTransport'
import { FakeSyncServer } from '../../helpers/sincronizacion/fakeSyncServer'
import {
  createFakeContractBackend,
  runSyncPushContract,
  type ContractBackend,
} from '../../helpers/sincronizacion/syncPushContract'
import { runSyncPullContract } from '../../helpers/sincronizacion/syncPullContract'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '../../../..')
const HEALTH_URL = 'http://127.0.0.1:54321/auth/v1/health'

interface StackConfig {
  url: string
  anonKey: string
}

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

const makeUser = async (cfg: StackConfig): Promise<{ session: Session; client: SupabaseClient }> => {
  const client = createClient(cfg.url, cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const email = 'contract-' + randomUUID().slice(0, 12) + '@ejemplo.test'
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

const createSqlBackend = async (cfg: StackConfig): Promise<ContractBackend> => {
  const { session, client } = await makeUser(cfg)
  const storage = memoryStorage({
    key: sessionStorageKey(cfg.url),
    value: JSON.stringify(session),
  })
  const authRepo = createSupabaseAuthRepository({
    readEnv: () => ({ url: cfg.url, anonKey: cfg.anonKey }),
    redirectTo: () => 'http://127.0.0.1:3000/',
    storage,
  })
  const transport = createAuthRepoSyncTransport(authRepo)
  const userId = session.user.id
  const call = async (rows: SyncPushRow[]) => {
    const response = await transport.push(rows, { userId })
    return { ok: true as const, results: response.results }
  }
  return {
    async push(rows) {
      try {
        return await call(rows)
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          (error as { name?: string }).name === 'SyncPushTransportError'
        ) {
          const typed = error as { kind: string; code?: string }
          return { ok: false, kind: typed.kind, code: typed.code ?? typed.kind }
        }
        throw error
      }
    },
    async pushRaw(rows) {
      try {
        const response = await authRepo.pushSyncRows(rows as SyncPushRow[], userId)
        return { ok: true, results: response.results }
      } catch (error) {
        if (
          typeof error === 'object' &&
          error !== null &&
          (error as { name?: string }).name === 'SyncPushTransportError'
        ) {
          const typed = error as { kind: string; code?: string }
          return { ok: false, kind: typed.kind, code: typed.code ?? typed.kind }
        }
        throw error
      }
    },
    async pull(cursors, limit = 500) {
      const { data, error } = await client.rpc('sync_pull', {
        p_cursors: cursors,
        p_limit: limit,
      })
      if (error) {
        return { ok: false, kind: 'error', code: String(error.code ?? error.message ?? 'error') }
      }
      const rows = ((Array.isArray(data) ? data : []) as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        revision: Number(row.revision),
      }))
      return { ok: true, rows: rows as never }
    },
    async record(table, recordKey) {
      const { data, error } = await client
        .from('sync_records')
        .select('table_name, record_key, data, deleted, deleted_at, client_updated_at, revision')
        .eq('table_name', table)
        .eq('record_key', recordKey)
        .maybeSingle()
      if (error) throw error
      if (!data) return undefined
      const row = data as {
        table_name: string
        record_key: string
        data: Record<string, unknown>
        deleted: boolean
        deleted_at: string | null
        client_updated_at: string
        revision: number | string
      }
      return {
        table: row.table_name,
        recordKey: row.record_key,
        data: row.data,
        deleted: row.deleted,
        deletedAt: row.deleted_at ? Date.parse(row.deleted_at) : null,
        clientUpdatedAt: Date.parse(row.client_updated_at),
        revision: Number(row.revision),
      }
    },
  }
}

runSyncPushContract('servidor falso', async () =>
  createFakeContractBackend(new FakeSyncServer()),
)
runSyncPullContract('servidor falso', async () =>
  createFakeContractBackend(new FakeSyncServer()),
)

if (stack) {
  runSyncPushContract('Supabase local', () => createSqlBackend(stack))
  runSyncPullContract('Supabase local', () => createSqlBackend(stack))
} else {
  describe.skip('contrato sync_push · Supabase local (stack no disponible)', () => {
    it('se saltea sin stack local', () => {
      expect(true).toBe(true)
    })
  })
}
