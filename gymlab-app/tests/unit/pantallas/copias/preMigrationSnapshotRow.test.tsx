// @vitest-environment jsdom
// Propósito: Ajustes › Datos ofrece la copia previa a la actualización si existe.
// Cubre: F148.5
// F148.5 (a2): Ajustes › Datos ofrece la copia previa a la actualización si existe.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'

afterEach(cleanup)
import { PreMigrationSnapshotRow } from '@/components/settings/PreMigrationSnapshotRow'
import type { MigrationSnapshot } from '@/data/migrationSnapshot'

const snap: MigrationSnapshot = {
  id: 1,
  fromVersion: 22,
  toVersion: 23,
  createdAt: '2026-12-12T10:00:00.000Z',
  tableCounts: { workouts: 1 },
  fingerprint: { workouts: { count: 1, maxId: 1 } },
  tables: { workouts: [{ id: 1 }] },
}

describe('PreMigrationSnapshotRow', () => {
  it('sin copia guardada no muestra nada', async () => {
    const load = vi.fn(async () => null)
    const { container } = render(<PreMigrationSnapshotRow load={load} download={vi.fn()} />)
    await waitFor(() => expect(load).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })

  it('con copia muestra la fecha y descarga un backup importable', async () => {
    const download = vi.fn(async () => {})
    render(<PreMigrationSnapshotRow load={async () => snap} download={download} />)
    expect(await screen.findByText('Copia previa a la actualización')).toBeTruthy()
    expect(screen.getByText(/Guardada el .*12.*2026, antes de actualizar\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Descargar' }))
    await waitFor(() =>
      expect(download).toHaveBeenCalledWith({
        app: 'GymLab',
        version: 1,
        schemaVersion: 22,
        exportedAt: '2026-12-12T10:00:00.000Z',
        tables: { workouts: [{ id: 1 }] },
      }),
    )
  })

  it('sirve también para la copia previa a restaurar, con su propio título', async () => {
    render(
      <PreMigrationSnapshotRow
        load={async () => snap}
        download={vi.fn()}
        titleKey="ajustes.restoreCopy"
        descKey="ajustes.restoreCopyDesc"
      />,
    )
    expect(await screen.findByText('Copia previa a restaurar')).toBeTruthy()
    expect(screen.getByText(/antes de sobrescribir/)).toBeTruthy()
  })

  it('F5: deshabilita la descarga mientras corre y muestra un error si falla', async () => {
    const meta = {
      id: 1,
      fromVersion: 22,
      toVersion: 23,
      createdAt: '2026-12-12T10:00:00.000Z',
      tableCounts: { workouts: 1 },
      fingerprint: { workouts: { count: 1 } },
    }
    let rejectLoad!: (error: unknown) => void
    const loadFile = vi.fn(
      () =>
        new Promise<never>((_, reject) => {
          rejectLoad = reject
        }),
    )
    render(
      <PreMigrationSnapshotRow
        load={async () => meta}
        loadFile={loadFile}
        download={vi.fn()}
      />,
    )
    const button = (await screen.findByRole('button', { name: 'Descargar' })) as HTMLButtonElement
    fireEvent.click(button)
    await waitFor(() => expect(button.disabled).toBe(true))
    rejectLoad(new Error('sin red'))
    expect(await screen.findByText('No se pudo exportar el backup.')).toBeTruthy()
    await waitFor(() => expect(button.disabled).toBe(false))
  })
})
