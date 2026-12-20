// @vitest-environment jsdom
// Propósito: Pantalla cuando no se pudo guardar la copia previa a la actualización.
// Cubre: F148.5
// F148.5 (a2): pantalla cuando no se pudo guardar la copia previa a la actualización.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

afterEach(cleanup)
import { SnapshotFailedGate } from '@/components/layout/SnapshotFailedGate'
import type { BackupFile } from '@/data/backup'

const file: BackupFile = { app: 'GymLab', version: 1, schemaVersion: 22, exportedAt: 'x', tables: {} }

const setup = (download = vi.fn(async () => {})) => {
  const onRetry = vi.fn()
  const onContinue = vi.fn()
  const exportInstalled = vi.fn(async () => file)
  render(
    <SnapshotFailedGate
      onRetry={onRetry}
      onContinue={onContinue}
      exportInstalled={exportInstalled}
      download={download}
    />,
  )
  return { onRetry, onContinue, exportInstalled, download }
}

describe('SnapshotFailedGate', () => {
  it('muestra el título, el cuerpo y los tres botones', () => {
    setup()
    expect(screen.getByText('No pudimos guardar una copia de seguridad')).toBeTruthy()
    expect(screen.getByText(/casi siempre por falta de espacio/)).toBeTruthy()
    expect(screen.getByText('Tus datos siguen intactos.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Descargar mis datos' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Continuar sin copia' })).toBeTruthy()
  })

  it('«Continuar sin copia» está deshabilitado hasta descargar', async () => {
    const { onContinue, exportInstalled, download } = setup()
    const cont = screen.getByRole('button', { name: 'Continuar sin copia' }) as HTMLButtonElement
    expect(cont.disabled).toBe(true)
    fireEvent.click(cont)
    expect(onContinue).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Descargar mis datos' }))
    await screen.findByText('Ya descargaste tus datos: puedes continuar.')
    expect(exportInstalled).toHaveBeenCalledTimes(1)
    expect(download).toHaveBeenCalledWith(file)
    expect(cont.disabled).toBe(false)
    fireEvent.click(cont)
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('si la descarga falla avisa y no habilita continuar', async () => {
    setup(vi.fn(async () => {
      throw new Error('sin espacio')
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Descargar mis datos' }))
    await screen.findByText('No se pudieron descargar los datos. Vuelve a intentarlo.')
    const cont = screen.getByRole('button', { name: 'Continuar sin copia' }) as HTMLButtonElement
    expect(cont.disabled).toBe(true)
  })

  it('«Reintentar» llama a onRetry', async () => {
    const { onRetry } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1))
  })
})
