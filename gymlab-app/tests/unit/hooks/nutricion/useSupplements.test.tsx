// @vitest-environment jsdom
// Propósito: useSupplements expone acciones de suplementos y no entrega el repositorio a la UI (U07).
// Cubre: Fase 160 Ola 2 (T3/S3, 07c H5/U07)
import { describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  ensureSeeded: vi.fn(async () => undefined),
  getAll: vi.fn(async () => []),
  add: vi.fn(async () => 1),
  update: vi.fn(async () => 1),
  delete: vi.fn(async () => 1),
}))

vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => [] }))
vi.mock('@/data/repositories/facades/nutrition', () => ({
  supplementRepo: mocks,
}))

import { useSupplements } from '@/hooks/useSupplements'

describe('useSupplements (U07)', () => {
  it('devuelve acciones y no el repositorio', async () => {
    const { result } = renderHook(() => useSupplements())

    await waitFor(() => expect(mocks.ensureSeeded).toHaveBeenCalledTimes(1))
    expect(Object.keys(result.current).sort()).toEqual([
      'addSupplement',
      'deleteSupplement',
      'supplements',
      'updateSupplement',
    ])
    expect(result.current).not.toHaveProperty('supplementRepo')

    const draft = {
      name: 'Creatina',
      dose: '5 g',
      frequency: 'diario' as const,
      active: true,
    }
    await result.current.addSupplement(draft)
    expect(mocks.add).toHaveBeenCalledWith(draft)

    await result.current.updateSupplement(3, { active: false })
    expect(mocks.update).toHaveBeenCalledWith(3, { active: false })

    await result.current.deleteSupplement(3)
    expect(mocks.delete).toHaveBeenCalledWith(3)
  })
})
