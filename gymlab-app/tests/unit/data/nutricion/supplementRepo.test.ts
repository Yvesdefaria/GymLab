// Propósito: La siembra de suplementos vive en el repo, no en el hook.
// Cubre: F144.5
// F144.5 — la siembra de suplementos vive en el repo, no en el hook.
// Caracteriza: siembra solo con la tabla vacía, deduplica llamadas concurrentes
// y reintenta después de un fallo (la promesa cacheada se limpia).
import { beforeEach, describe, expect, it, vi } from 'vitest'

const dbMock = vi.hoisted(() => {
  const state = {
    count: vi.fn(),
    add: vi.fn(),
  }
  return {
    state,
    db: {
      supplements: {
        count: state.count,
        add: state.add,
        orderBy: () => ({ last: async () => null }),
      },
    },
  }
})
const nextIdMock = vi.hoisted(() => vi.fn())

vi.mock('@/data/repositories/dexie/db', () => ({ db: dbMock.db }))
vi.mock('@/data/repositories/dexie/base', () => ({ nextId: nextIdMock }))

const loadRepo = async () => {
  vi.resetModules()
  const mod = await import('@/data/repositories/dexie/supplementRepo')
  return mod.supplementRepo
}

describe('supplementRepo.ensureSeeded (F144.5)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    let id = 0
    nextIdMock.mockImplementation(async () => ++id)
  })

  it('siembra la tabla vacía y deduplica llamadas posteriores', async () => {
    const { SUPPLEMENT_SEED } = await import('@/domain/supplements')
    const repo = await loadRepo()
    dbMock.state.count.mockResolvedValue(0)

    await repo.ensureSeeded()
    expect(dbMock.state.count).toHaveBeenCalledTimes(1)
    expect(dbMock.state.add).toHaveBeenCalledTimes(SUPPLEMENT_SEED.length)

    await repo.ensureSeeded()
    expect(dbMock.state.count).toHaveBeenCalledTimes(1)
    expect(dbMock.state.add).toHaveBeenCalledTimes(SUPPLEMENT_SEED.length)
  })

  it('no escribe si la tabla ya tiene filas', async () => {
    const repo = await loadRepo()
    dbMock.state.count.mockResolvedValue(2)

    await repo.ensureSeeded()
    expect(dbMock.state.count).toHaveBeenCalledTimes(1)
    expect(dbMock.state.add).not.toHaveBeenCalled()
  })

  it('reintenta después de un fallo y no rechaza', async () => {
    const repo = await loadRepo()
    dbMock.state.count.mockResolvedValue(0)
    dbMock.state.add.mockRejectedValueOnce(new Error('boom')).mockResolvedValue(undefined)

    await expect(repo.ensureSeeded()).resolves.toBeUndefined()
    expect(dbMock.state.count).toHaveBeenCalledTimes(1)

    await repo.ensureSeeded()
    expect(dbMock.state.count).toHaveBeenCalledTimes(2)
  })
})
