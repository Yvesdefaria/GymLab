// Propósito: Cableado de la puerta (F149.1): decide la cohorte una sola vez después de abrir Dexie, recalcula los datos anónimos en cada arranque sin sesión (S4), lee el flag legacyLinked y nunca decide dos veces.
// Cubre: F149.1 T1 (S2–S5) · Ejecutar: npx vitest run tests/unit/data/cuenta/bootGate.test.ts
import { describe, expect, it, vi } from 'vitest'
import { APP_VERSION } from '@/contracts/appVersion'
import { STORAGE_KEYS } from '@/contracts/storage'
import { createBootGateResolver, hasPersistedActiveWorkout, type BootGateDeps } from '@/data/bootGate'
import { LEGACY_LINKED_STORAGE_KEY, readLegacyLinked } from '@/data/bootGateLinked'
import { emptySnapshot, type StoredCohort, type UserDataSnapshot } from '@/domain/accountCohort'

const memoryStorage = (values: Record<string, string> = {}) => {
  const map = new Map(Object.entries(values))
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  }
}

const stored = (cohort: StoredCohort['cohort']): StoredCohort => ({
  cohort,
  decidedAt: '2027-01-15T10:00:00.000Z',
  appVersion: APP_VERSION,
})

const withData = (): UserDataSnapshot => ({
  ...emptySnapshot(),
  userRowCounts: { ...emptySnapshot().userRowCounts, workouts: 1 },
})

const makeDeps = (overrides: Partial<BootGateDeps> = {}) => {
  const order: string[] = []
  const deps: BootGateDeps = {
    ensureDbOpen: vi.fn(async () => {
      order.push('open')
    }),
    decideCohort: vi.fn(async () => {
      order.push('decide')
      return stored('new')
    }),
    readSnapshot: vi.fn(async () => {
      order.push('snapshot')
      return emptySnapshot()
    }),
    readLegacyLinked: vi.fn(() => false),
    hasActiveWorkout: vi.fn(() => false),
    resolveAppVersion: vi.fn(async () => '1.2.3'),
    now: () => new Date('2027-01-15T10:00:00.000Z'),
    ...overrides,
  }
  return { deps, order }
}

describe('flag legacyLinked', () => {
  it('la clave del dispositivo es gymlab.legacyLinked y solo "1" cuenta como vinculado', () => {
    expect(LEGACY_LINKED_STORAGE_KEY).toBe('gymlab.legacyLinked')
    expect(STORAGE_KEYS.legacyLinked).toBe('gymlab.legacyLinked')
    expect(readLegacyLinked(memoryStorage({ [LEGACY_LINKED_STORAGE_KEY]: '1' }))).toBe(true)
    expect(readLegacyLinked(memoryStorage({ [LEGACY_LINKED_STORAGE_KEY]: '0' }))).toBe(false)
    expect(readLegacyLinked(memoryStorage())).toBe(false)
    expect(readLegacyLinked(undefined)).toBe(false)
    expect(
      readLegacyLinked({
        getItem: () => {
          throw new Error('denied')
        },
      }),
    ).toBe(false)
  })
})

describe('hasPersistedActiveWorkout', () => {
  it('detecta un entreno activo persistido y tolera valores ausentes o corruptos', () => {
    const key = STORAGE_KEYS.activeWorkout
    expect(
      hasPersistedActiveWorkout(
        memoryStorage({
          [key]: JSON.stringify({ state: { startedAt: '2027-01-15T10:00:00.000Z' }, version: 0 }),
        }),
      ),
    ).toBe(true)
    expect(
      hasPersistedActiveWorkout(memoryStorage({ [key]: JSON.stringify({ state: { startedAt: null } }) })),
    ).toBe(false)
    expect(hasPersistedActiveWorkout(memoryStorage({ [key]: '{no json' }))).toBe(false)
    expect(hasPersistedActiveWorkout(memoryStorage())).toBe(false)
    expect(hasPersistedActiveWorkout(undefined)).toBe(false)
  })
})

describe('createBootGateResolver', () => {
  it('abre Dexie antes de decidir la cohorte, pasa la versión de la app y decide una sola vez', async () => {
    const { deps, order } = makeDeps()
    const resolver = createBootGateResolver(deps)

    await resolver.resolve(true)
    await resolver.resolve(false)
    await resolver.resolve(false)

    expect(order.slice(0, 2)).toEqual(['open', 'decide'])
    expect(deps.decideCohort).toHaveBeenCalledTimes(1)
    expect(deps.decideCohort).toHaveBeenCalledWith(new Date('2027-01-15T10:00:00.000Z'), '1.2.3')
    expect(deps.resolveAppVersion).toHaveBeenCalledTimes(1)
  })

  it('con sesión devuelve app-account sin recalcular datos anónimos', async () => {
    for (const cohort of ['new', 'legacy'] as const) {
      const { deps } = makeDeps({ decideCohort: vi.fn(async () => stored(cohort)) })
      const resolution = await createBootGateResolver(deps).resolve(true)
      expect(resolution.outcome).toBe('app-account')
      expect(resolution.cohort).toBe(cohort)
      expect(deps.readSnapshot).not.toHaveBeenCalled()
      expect(deps.readLegacyLinked).not.toHaveBeenCalled()
    }
  })

  it('sin sesión recalcula datos anónimos en cada arranque y aplica la red de seguridad S4', async () => {
    const { deps } = makeDeps({
      decideCohort: vi.fn(async () => stored('new')),
      readSnapshot: vi.fn(async () => withData()),
    })
    const resolution = await createBootGateResolver(deps).resolve(false)
    expect(resolution.outcome).toBe('app-anonymous')
    expect(resolution.anonymousHasUserData).toBe(true)
    expect(deps.readSnapshot).toHaveBeenCalledTimes(1)
  })

  it('sin sesión, cohorte legacy sin vínculo y base vacía queda en app-anonymous', async () => {
    const { deps } = makeDeps({ decideCohort: vi.fn(async () => stored('legacy')) })
    const resolution = await createBootGateResolver(deps).resolve(false)
    expect(resolution.outcome).toBe('app-anonymous')
  })

  it('sin sesión, cohorte legacy vinculada y base vacía va a login-wall', async () => {
    const { deps } = makeDeps({
      decideCohort: vi.fn(async () => stored('legacy')),
      readLegacyLinked: vi.fn(() => true),
    })
    const resolution = await createBootGateResolver(deps).resolve(false)
    expect(resolution.outcome).toBe('login-wall')
  })

  it('sin sesión, cohorte new y base vacía va a login-wall', async () => {
    const { deps } = makeDeps({ decideCohort: vi.fn(async () => stored('new')) })
    expect((await createBootGateResolver(deps).resolve(false)).outcome).toBe('login-wall')
  })

  it('un entreno activo persistido nunca se interrumpe con el muro de login', async () => {
    const { deps } = makeDeps({
      decideCohort: vi.fn(async () => stored('new')),
      hasActiveWorkout: vi.fn(() => true),
    })
    const resolution = await createBootGateResolver(deps).resolve(false)
    expect(resolution.outcome).toBe('app-anonymous')
  })

  it('sin auth configurada falla abierto a app-anonymous aunque la cohorte sea new (A4)', async () => {
    const { deps } = makeDeps({ decideCohort: vi.fn(async () => stored('new')) })
    const resolution = await createBootGateResolver(deps).resolve(false, false)
    expect(resolution.outcome).toBe('app-anonymous')
  })
})
