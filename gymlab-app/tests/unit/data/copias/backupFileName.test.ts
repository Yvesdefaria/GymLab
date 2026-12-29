// Propósito: el archivo de la copia lleva el día local del usuario, también cerca de medianoche.
// Cubre: F160.F · Ejecutar: npm test -- backupFileName
import { describe, expect, it } from 'vitest'
import { backupFileName } from '@/data/maintenance/delivery'

describe('nombre del archivo de la copia', () => {
  it('usa el día local a ambos lados de la medianoche', () => {
    expect(backupFileName(new Date(2026, 7, 28, 0, 15))).toBe('gymlab-backup-2026-08-28.json')
    expect(backupFileName(new Date(2026, 7, 28, 23, 45))).toBe('gymlab-backup-2026-08-28.json')
  })
})
