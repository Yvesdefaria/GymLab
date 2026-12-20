// Propósito: Una base local por cuenta.
// Cubre: F148.4 (C1)
// F148.4 (C1): una base local por cuenta. Sin cuenta, la base sigue siendo exactamente
// la de hoy ('GymLabDB'); un id inválido nunca arma un nombre de base.
import { describe, expect, it } from 'vitest'
import { ANON_BACKUP_DB_NAME, ANON_DB_NAME, backupDbNameFor, dbNameFor, isValidAccountId } from '@/domain/accountDb'

const ID = '3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'

describe('accountDb', () => {
  it('sin cuenta usa los nombres actuales', () => {
    expect(ANON_DB_NAME).toBe('GymLabDB')
    expect(ANON_BACKUP_DB_NAME).toBe('GymLabBackup')
    expect(dbNameFor(null)).toBe('GymLabDB')
    expect(backupDbNameFor(null)).toBe('GymLabBackup')
  })

  it('con cuenta usa una base y una copia propias', () => {
    expect(dbNameFor(ID)).toBe(`GymLabDB__${ID}`)
    expect(backupDbNameFor(ID)).toBe(`GymLabBackup__${ID}`)
  })

  it('acepta el formato UUID en mayúsculas y lo normaliza', () => {
    expect(dbNameFor(ID.toUpperCase())).toBe(`GymLabDB__${ID}`)
  })

  it.each(['', 'abc', '../GymLabDB', `${ID}x`, 'GymLabDB', '00000000-0000-0000-0000-00000000000g'])(
    'un id inválido (%s) vuelve a la base anónima',
    (bad) => {
      expect(isValidAccountId(bad)).toBe(false)
      expect(dbNameFor(bad)).toBe('GymLabDB')
      expect(backupDbNameFor(bad)).toBe('GymLabBackup')
    },
  )
})
