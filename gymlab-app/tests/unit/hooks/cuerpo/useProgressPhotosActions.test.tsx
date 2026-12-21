// @vitest-environment jsdom
// Propósito: useProgressPhotos expone acciones de foto y no entrega el repositorio a la UI (U07).
// Cubre: Fase 160 Ola 2 (T3/S3, 07c H5/U07)
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(async () => 1),
  delete: vi.fn(async () => 1),
}))

vi.mock('@/data/repositories/facades/body', () => ({
  progressPhotoRepo: { upsert: mocks.upsert, delete: mocks.delete },
}))

import { useProgressPhotos } from '@/hooks/useProgressPhotos'

describe('useProgressPhotos (U07)', () => {
  it('devuelve acciones y no el repositorio', async () => {
    const { result } = renderHook(() => useProgressPhotos())

    expect(Object.keys(result.current).sort()).toEqual(['deletePhoto', 'upsertPhoto'])
    expect(result.current).not.toHaveProperty('progressPhotoRepo')

    const entry = {
      localDate: '2026-12-20',
      frontUri: 'data:image/jpeg;base64,AAA',
      sideUri: null,
      backUri: null,
    }
    await result.current.upsertPhoto(entry)
    expect(mocks.upsert).toHaveBeenCalledWith(entry)

    await result.current.deletePhoto(7)
    expect(mocks.delete).toHaveBeenCalledWith(7)
  })
})
