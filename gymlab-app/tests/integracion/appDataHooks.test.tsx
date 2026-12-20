// @vitest-environment jsdom
// Propósito: Los hooks globales que escriben en Dexie (restauración de fotos de la cámara) viven dentro de Providers: con la copia previa fallida no se montan y no abren la base.
// Cubre: F148.5
// F148.5 (a): los hooks globales que escriben en Dexie (restauración de fotos de la cámara)
// viven dentro de Providers: con la copia previa fallida no se montan y no abren la base.
// El evento nativo `appRestoredResult` se retiene hasta que haya listener
// (AppPlugin.java: notifyListeners(..., true)), así que montarlo después no pierde la foto.
import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.doUnmock('@/data/migrationSnapshot')
  vi.doUnmock('@/hooks/usePhotoRestore')
  vi.doUnmock('@/app/router')
  vi.resetModules()
})

const renderApp = async (outcome: 'failed' | 'none') => {
  vi.resetModules()
  const photoRestore = vi.fn()
  vi.doMock('@/hooks/usePhotoRestore', () => ({ usePhotoRestore: photoRestore }))
  vi.doMock('@/app/router', () => ({ AppRouter: () => null }))
  vi.doMock('@/data/migrationSnapshot', () => ({
    APP_DB_NAME: 'GymLabDB',
    BACKUP_DB_NAME: 'GymLabBackup',
    MAX_SNAPSHOTS: 2,
    ensurePreMigrationSnapshot: async () => outcome,
    listSnapshots: async () => [],
    latestSnapshot: async () => null,
    exportInstalledDatabase: async () => ({ app: 'GymLab', version: 1, exportedAt: 'x', tables: {} }),
    snapshotToBackupFile: () => ({ app: 'GymLab', version: 1, exportedAt: 'x', tables: {} }),
  }))
  const React = await import('react')
  const { render, screen, cleanup } = await import('@testing-library/react')
  await import('@/i18n')
  const { default: App } = await import('@/App')
  render(React.createElement(App))
  return { photoRestore, screen, cleanup }
}

it('con la copia previa fallida no monta la restauración de fotos', async () => {
  const { photoRestore, screen, cleanup } = await renderApp('failed')
  expect(await screen.findAllByRole('button')).toHaveLength(3)
  expect(photoRestore).not.toHaveBeenCalled()
  cleanup()
})

it('con la copia en regla la restauración de fotos se monta', async () => {
  const { photoRestore, cleanup } = await renderApp('none')
  await vi.waitFor(() => expect(photoRestore).toHaveBeenCalled(), { timeout: 5000 })
  cleanup()
})
