// Fase 160 Ola 2 (07a D5): la orquestación de copias vive en data/maintenance.
// Este módulo conserva la ruta pública histórica para consumidores externos.
export { ALL_TABLES } from '@/domain/tableRegistry'
export type { BackupFile } from './maintenance/backupFormat'
export { parseBackup } from './maintenance/backupFormat'
export { exportBackup } from './maintenance/exportBackup'
export { importBackup } from './maintenance/importBackup'
export { downloadBackup } from './maintenance/delivery'
