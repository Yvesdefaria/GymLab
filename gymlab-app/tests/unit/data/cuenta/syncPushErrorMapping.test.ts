// Propósito: El transporte real de sync_push traduce el estado HTTP y el cuerpo del RPC a los códigos propios: 5xx/429 reintento, 413 partir el lote, 401 needs_reauth, sin respuesta red, quota/invalid_batch por código.
// Cubre: F150 U4 (S6 D3/D4) · Ejecutar: npx vitest run tests/unit/data/cuenta/syncPushErrorMapping.test.ts
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SyncPushRow } from '@/domain/sync'

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}))

const UUID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const SESSION = {
  access_token: 'access',
  refresh_token: 'refresh',
  expires_at: 1893456000,
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: UUID_A, email: 'a@ejemplo.com' },
}

const ROW: SyncPushRow = {
  table: 'workouts',
  record_key: UUID_A,
  uid: UUID_A,
  data: { uid: UUID_A, localDate: '2026-12-22' },
  deleted: false,
  client_updated_at: '2026-12-22T10:00:00.000Z',
  send_id: 'send-1',
}

const makeRepo = async (rpcResult: Record<string, unknown>) => {
  const rpc = vi.fn().mockResolvedValue(rpcResult)
  createClientMock.mockReturnValue({
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: SESSION }, error: null }) },
    rpc,
  })
  const { createSupabaseAuthRepository } = await import('@/data/repositories/authRepo')
  return {
    repo: createSupabaseAuthRepository({
      readEnv: () => ({ url: 'https://ejemplo.supabase.co', anonKey: 'sb_publishable_prueba' }),
      redirectTo: () => 'https://ejemplo.test/',
    }),
    rpc,
  }
}

beforeEach(() => {
  vi.resetModules()
  createClientMock.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('pushSyncRows traduce por estado HTTP del RPC', () => {
  it.each([
    ['500', 500, { message: 'boom', code: '' }, 'server', 'http_500'],
    ['502', 502, { message: 'boom', code: '' }, 'server', 'http_502'],
    ['429', 429, { message: 'slow down', code: '' }, 'server', 'rate_limit'],
    ['413', 413, { message: 'Payload Too Large', code: '' }, 'too_large', 'batch_too_large'],
    ['401', 401, { message: 'nope', code: '' }, 'unauthorized', 'unauthorized'],
    ['403', 403, { message: 'nope', code: '' }, 'unauthorized', 'unauthorized'],
  ])('%s se mapea como %s', async (_label, status, error, kind, code) => {
    const { repo } = await makeRepo({ data: null, error, status, statusText: '' })
    await expect(repo.pushSyncRows([ROW], UUID_A)).rejects.toMatchObject({ name: 'SyncPushTransportError', kind, code })
  })

  it('400 con quota_exceeded/invalid_batch/batch_too_large usa el código del servidor', async () => {
    for (const [error, kind, code] of [
      [{ message: 'quota_exceeded', code: '54000' }, 'quota_exceeded', 'quota_exceeded'],
      [{ message: 'invalid_batch', code: '22023' }, 'invalid_batch', 'invalid_batch'],
      [{ message: 'batch_too_large', code: '22023' }, 'too_large', 'batch_too_large'],
    ] as const) {
      const { repo } = await makeRepo({ data: null, error, status: 400, statusText: '' })
      await expect(repo.pushSyncRows([ROW], UUID_A)).rejects.toMatchObject({ kind, code })
    }
  })

  it('sin respuesta (status 0 del SDK) se mapea como red', async () => {
    const { repo } = await makeRepo({
      data: null,
      error: { message: 'TypeError: Failed to fetch', code: '', details: '', hint: '' },
      status: 0,
      statusText: '',
    })
    await expect(repo.pushSyncRows([ROW], UUID_A)).rejects.toMatchObject({
      name: 'SyncPushTransportError',
      kind: 'network',
      code: 'network',
    })
  })
})
