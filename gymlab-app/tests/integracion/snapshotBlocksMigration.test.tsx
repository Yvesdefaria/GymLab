// @vitest-environment jsdom
// Propósito: Si la copia previa falla, ningún hijo del provider se monta, así nada abre `db` ni corre la migración (bloqueante hallado por el verificador independiente).
// Cubre: F148.5
// F148.5 (a): si la copia previa falla, ningún hijo del provider se monta, así nada
// abre `db` ni corre la migración (bloqueante hallado por el verificador independiente).
import 'fake-indexeddb/auto'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.doUnmock('@/data/migrationSnapshot')
  vi.doUnmock('@/data/repositories/dexie/migrations')
  vi.resetModules()
})

it('sin copia previa no se abre db ni corre la migración', async () => {
  const real = await import('@/data/repositories/dexie/db')
  await real.db.open()
  await real.db.table('meta').put({ key: 'settings', value: '{}' })
  real.db.close()
  vi.resetModules()

  let migrated = false
  vi.doMock('@/data/migrationSnapshot', () => ({
    APP_DB_NAME: 'GymLabDB',
    BACKUP_DB_NAME: 'GymLabBackup',
    MAX_SNAPSHOTS: 2,
    ensurePreMigrationSnapshot: async () => 'failed',
    listSnapshots: async () => [],
    latestSnapshot: async () => null,
    exportInstalledDatabase: async () => ({ app: 'GymLab', version: 1, exportedAt: 'x', tables: {} }),
    snapshotToBackupFile: () => ({ app: 'GymLab', version: 1, exportedAt: 'x', tables: {} }),
  }))
  vi.doMock('@/data/repositories/dexie/migrations', async () => {
    const actual = await vi.importActual<typeof import('@/data/repositories/dexie/migrations')>(
      '@/data/repositories/dexie/migrations',
    )
    return {
      ...actual,
      applyMigrations: (d: Parameters<typeof actual.applyMigrations>[0]) => {
        actual.applyMigrations(d)
        d.version(d.verno + 1).upgrade(async () => {
          migrated = true
        })
      },
    }
  })

  const { db } = await import('@/data/repositories/dexie/db')
  const React = await import('react')
  const { render, screen } = await import('@testing-library/react')
  await import('@/i18n')
  const { Providers } = await import('@/app/providers')
  const { useSettings } = await import('@/hooks/useSettings')
  const Shell = () => {
    useSettings()
    return React.createElement('p', null, 'shell')
  }
  render(React.createElement(Providers, null, React.createElement(Shell)))

  expect(await screen.findAllByRole('button')).toHaveLength(3)
  expect(screen.queryByText('shell')).toBeNull()
  expect(db.isOpen()).toBe(false)
  expect(migrated).toBe(false)
})
