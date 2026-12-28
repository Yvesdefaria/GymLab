// @vitest-environment jsdom
// Propósito: El hook del reset evita dobles disparos (doble toque), expone el motivo de bloqueo de subida y el estado de la segunda confirmación de otra cuenta.
// Cubre: F148.8 T1 (S2, S3, S4, doble toque) · Ejecutar: npx vitest run tests/unit/hooks/ajustes/useFactoryReset.test.tsx
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const resetRun = vi.hoisted(() => ({
  runFactoryReset: vi.fn(),
}))

vi.mock('@/data/maintenance/reset', () => ({
  defaultDeps: { marker: 'deps' },
  runFactoryReset: resetRun.runFactoryReset,
}))
vi.mock('@/store/resetStores', () => ({ resetAllStores: vi.fn() }))

const { useFactoryReset } = await import('@/hooks/useFactoryReset')

let resolveRun: ((value: unknown) => void) | null = null
const deferred = () =>
  new Promise((resolve) => {
    resolveRun = resolve
  })

beforeEach(() => {
  resetRun.runFactoryReset.mockReset()
  resolveRun = null
})

describe('useFactoryReset con cuentas', () => {
  it('un doble toque no lanza dos resets concurrentes', async () => {
    resetRun.runFactoryReset.mockReturnValue(deferred())
    const { result } = renderHook(() => useFactoryReset())

    let first: Promise<void>
    let second: Promise<void>
    act(() => {
      first = result.current.run()
      second = result.current.run()
    })

    expect(resetRun.runFactoryReset).toHaveBeenCalledTimes(1)
    expect(result.current.busy).toBe(true)

    await act(async () => {
      resolveRun?.({ status: 'blocked', reason: 'upload-unavailable' })
      await Promise.all([first!, second!])
    })
    expect(result.current.busy).toBe(false)
    expect(result.current.blockedReason).toBe('upload-unavailable')
  })

  it('expone blockedReason distinto para offline y unavailable y lo limpia al cerrar', async () => {
    resetRun.runFactoryReset.mockResolvedValueOnce({ status: 'blocked', reason: 'upload-offline' })
    const { result } = renderHook(() => useFactoryReset())

    await act(async () => {
      await result.current.run()
    })
    expect(result.current.blockedReason).toBe('upload-offline')
    expect(result.current.error).toBe(false)

    act(() => result.current.clearError())
    expect(result.current.blockedReason).toBeNull()

    resetRun.runFactoryReset.mockResolvedValueOnce({ status: 'blocked', reason: 'upload-unavailable' })
    await act(async () => {
      await result.current.run()
    })
    expect(result.current.blockedReason).toBe('upload-unavailable')
  })

  it('pide segunda confirmación de otra cuenta y la reintenta con confirmOtherAccounts', async () => {
    resetRun.runFactoryReset
      .mockResolvedValueOnce({ status: 'needs-confirmation', reason: 'other-accounts-unsynced' })
      .mockResolvedValueOnce({ status: 'done' })
    const { result } = renderHook(() => useFactoryReset())

    await act(async () => {
      await result.current.run()
    })
    expect(result.current.needsOtherAccountsConfirm).toBe(true)
    expect(resetRun.runFactoryReset).toHaveBeenLastCalledWith(
      expect.objectContaining({ marker: 'deps' }),
      undefined,
    )

    await act(async () => {
      await result.current.run(true)
    })
    expect(resetRun.runFactoryReset).toHaveBeenLastCalledWith(
      expect.any(Object),
      { confirmOtherAccounts: true },
    )
    expect(result.current.needsOtherAccountsConfirm).toBe(false)
  })

  it('cancelar la segunda confirmación limpia el aviso sin borrar', async () => {
    resetRun.runFactoryReset.mockResolvedValueOnce({
      status: 'needs-confirmation',
      reason: 'other-accounts-unsynced',
    })
    const { result } = renderHook(() => useFactoryReset())

    await act(async () => {
      await result.current.run()
    })
    expect(result.current.needsOtherAccountsConfirm).toBe(true)

    act(() => result.current.cancelOtherAccounts())
    expect(result.current.needsOtherAccountsConfirm).toBe(false)
    expect(resetRun.runFactoryReset).toHaveBeenCalledTimes(1)
  })

  it('un rechazo del reset deja error reintentable y apaga busy', async () => {
    resetRun.runFactoryReset.mockRejectedValueOnce(new Error('boom'))
    const { result } = renderHook(() => useFactoryReset())

    await act(async () => {
      await result.current.run()
    })
    expect(result.current.error).toBe(true)
    expect(result.current.busy).toBe(false)
    await waitFor(() => expect(resetRun.runFactoryReset).toHaveBeenCalledTimes(1))
  })
})
