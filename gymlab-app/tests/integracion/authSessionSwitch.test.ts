// @vitest-environment jsdom
// Propósito: Integración onSessionChange → accountSession.applySession (F148.4 T1/S6): otra cuenta guarda el id y recarga, la misma cuenta no recarga, y cerrar sesión vuelve a la anónima sin borrar la base de la cuenta.
// Cubre: F148.4 T1 (S2, S6) · Ejecutar: npx vitest run tests/integracion/authSessionSwitch.test.ts
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }))

vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args: unknown[]) => createClientMock(...args),
}))

const UUID_A = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'
const UUID_B = '11111111-2222-4333-8444-555555555555'
const ACTIVE_KEY = 'gymlab.activeAccountId'

const supaSession = (userId: string, token = 'token-secreto') => ({
  access_token: token,
  refresh_token: 'refresh-secreto',
  expires_at: 1893456000,
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: userId, email: `${userId.slice(0, 4)}@ejemplo.com` },
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('F148.4 T1 · sesión de Supabase → base activa', () => {
  it('cambia de cuenta con recarga, ignora la misma cuenta y al salir vuelve a la anónima sin borrar datos', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    }
    const reload = vi.fn()
    const deps = {
      currentAccountId: () => {
        const value = storage.getItem(ACTIVE_KEY)
        return value ? value.toLowerCase() : null
      },
      writeActiveAccountId: (id: string | null) => {
        if (id !== null && !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Id inválido')
        if (id === null) storage.removeItem(ACTIVE_KEY)
        else storage.setItem(ACTIVE_KEY, id.toLowerCase())
      },
      reload,
    }

    let callback: ((event: string, session: unknown) => void) | null = null
    createClientMock.mockReturnValue({
      auth: {
        onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
          callback = cb
          return { data: { subscription: { unsubscribe: vi.fn() } } }
        }),
      },
    })

    const { dbNameFor } = await import('@/domain/accountDb')
    const accountDbName = dbNameFor(UUID_A)
    const accountDb = new Dexie(accountDbName)
    accountDb.version(1).stores({ meta: 'key' })
    await accountDb.open()
    await accountDb.table('meta').put({ key: 'dato', value: 'no-borrar' })
    accountDb.close()

    const { applySession } = await import('@/data/accountSession')
    const { createSupabaseAuthRepository } = await import('@/data/repositories/authRepo')
    const repo = createSupabaseAuthRepository({
      readEnv: () => ({ url: 'https://ejemplo.supabase.co', anonKey: 'sb_publishable_prueba' }),
      redirectTo: () => 'https://app.ejemplo/',
    })

    const results: string[] = []
    const stop = repo.onSessionChange((session) => {
      results.push(applySession(session, deps))
    })
    await vi.waitFor(() => expect(callback).not.toBeNull())

    // 1) Login sin cuenta activa: guarda el id y recarga.
    callback!('SIGNED_IN', supaSession(UUID_A))
    await vi.waitFor(() => expect(results).toEqual(['switched']))
    expect(storage.getItem(ACTIVE_KEY)).toBe(UUID_A)
    expect(reload).toHaveBeenCalledTimes(1)

    // 2) La misma cuenta (renovación del token) no recarga.
    callback!('TOKEN_REFRESHED', supaSession(UUID_A, 'otro-token'))
    expect(results).toEqual(['switched', 'unchanged'])
    expect(storage.getItem(ACTIVE_KEY)).toBe(UUID_A)
    expect(reload).toHaveBeenCalledTimes(1)

    // 3) Otra cuenta: guarda el nuevo id y recarga.
    callback!('SIGNED_IN', supaSession(UUID_B))
    expect(results).toEqual(['switched', 'unchanged', 'switched'])
    expect(storage.getItem(ACTIVE_KEY)).toBe(UUID_B)
    expect(reload).toHaveBeenCalledTimes(2)

    // 4) Logout: vuelve a la base anónima (sin id) y recarga.
    callback!('SIGNED_OUT', null)
    expect(results).toEqual(['switched', 'unchanged', 'switched', 'switched'])
    expect(storage.getItem(ACTIVE_KEY)).toBeNull()
    expect(reload).toHaveBeenCalledTimes(3)
    stop()

    // La base de la cuenta sigue con sus datos: cerrar sesión no borra nada.
    const reopened = new Dexie(accountDbName)
    reopened.version(1).stores({ meta: 'key' })
    await reopened.open()
    expect(await reopened.table('meta').count()).toBe(1)
    expect(await reopened.table('meta').get('dato')).toEqual({ key: 'dato', value: 'no-borrar' })
    reopened.close()
    await Dexie.delete(accountDbName)
  })
})
