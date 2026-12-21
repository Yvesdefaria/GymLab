// @vitest-environment jsdom
// Propósito: La foto restaurada se guarda con la fecha local del día (no UTC) y conserva el registro existente de esa fecha.
// Cubre: Fase 160 T1 (S5)
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'

const ORIGINAL_TZ = process.env.TZ
process.env.TZ = 'America/Argentina/Buenos_Aires'
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ
  else process.env.TZ = ORIGINAL_TZ
})

const mocks = vi.hoisted(() => ({
  addListener: vi.fn(),
  getPendingPhotoAngle: vi.fn(),
  clearPendingPhotoAngle: vi.fn(),
  resizeImageToDataUrl: vi.fn(),
  getByDate: vi.fn(),
  upsert: vi.fn(),
}))

vi.mock('@/platform', () => ({
  onAppRestoredResult: (cb: (result: unknown) => void) =>
    mocks.addListener('appRestoredResult', cb),
}))
vi.mock('@/lib/photoCapture', () => ({
  getPendingPhotoAngle: mocks.getPendingPhotoAngle,
  clearPendingPhotoAngle: mocks.clearPendingPhotoAngle,
  resizeImageToDataUrl: mocks.resizeImageToDataUrl,
}))
vi.mock('@/data/repositories/facades/body', () => ({
  progressPhotoRepo: { getByDate: mocks.getByDate, upsert: mocks.upsert },
}))

import { usePhotoRestore } from '@/hooks/usePhotoRestore'

let restoredCallback: ((result: unknown) => void) | undefined

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 18, 23, 30))
  vi.clearAllMocks()
  restoredCallback = undefined
  mocks.addListener.mockImplementation(async (_event: string, cb: (result: unknown) => void) => {
    restoredCallback = cb
    return { remove: vi.fn(async () => undefined) }
  })
  mocks.getPendingPhotoAngle.mockReturnValue('frontUri')
  mocks.clearPendingPhotoAngle.mockReturnValue(undefined)
  mocks.resizeImageToDataUrl.mockResolvedValue('data:image/jpeg;base64,AAA')
  mocks.getByDate.mockResolvedValue(undefined)
  mocks.upsert.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const restoreFrontPhoto = async () => {
  renderHook(() => usePhotoRestore())
  await waitFor(() => expect(mocks.addListener).toHaveBeenCalledTimes(1))
  await act(async () => {
    restoredCallback?.({ pluginId: 'Camera', success: true, data: { webPath: 'file:///photo.jpg' } })
  })
  await waitFor(() => expect(mocks.upsert).toHaveBeenCalledTimes(1))
}

describe('usePhotoRestore — fecha local', () => {
  it('guarda la foto con la fecha local aunque en UTC ya sea el día siguiente', async () => {
    // 2026-12-18 23:30 en -03 ya es 2026-12-19 en UTC: el borde reproduce el bug.
    expect(new Date(2026, 11, 18, 23, 30).toISOString().slice(0, 10)).toBe('2026-12-19')

    await restoreFrontPhoto()

    expect(mocks.getByDate).toHaveBeenCalledWith('2026-12-18')
    expect(mocks.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        localDate: '2026-12-18',
        frontUri: 'data:image/jpeg;base64,AAA',
      }),
    )
    expect(mocks.upsert.mock.calls[0][0].localDate).not.toBe('2026-12-19')
  })

  it('conserva el registro existente del día al restaurar la foto', async () => {
    const existing = {
      id: 9,
      localDate: '2026-12-18',
      frontUri: null,
      sideUri: 'data:image/jpeg;base64,SIDE',
      backUri: 'data:image/jpeg;base64,BACK',
    }
    mocks.getByDate.mockResolvedValue(existing)

    await restoreFrontPhoto()

    expect(mocks.upsert).toHaveBeenCalledWith({
      ...existing,
      frontUri: 'data:image/jpeg;base64,AAA',
    })
  })
})
