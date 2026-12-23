// Propósito: La identidad de cada registro que viaja es única y estable por tabla (uid, localDate, claimKey, singleton, nota, meta o seed de suplemento) y la allowlist de tablas cubre las 21 fuentes del servidor.
// Cubre: F150 U2 (S4, C3/C4/C8) · Ejecutar: npx vitest run tests/unit/domain/cuenta/recordIdentity.test.ts
import { describe, expect, it } from 'vitest'
import {
  SYNC_TABLE_IDENTITIES,
  identityKindOf,
  recordIdentity,
  supplementSeedKey,
} from '@/domain/recordIdentity'
import { SYNCABLE_TABLES } from '@/domain/syncableTables'
import { PER_DAY_TABLES } from '@/domain/perDayTables'
import { SUPPLEMENT_SEED } from '@/domain/supplements'

describe('recordIdentity', () => {
  it('usa uid en las tablas con uid y localDate en las tablas por día', () => {
    expect(recordIdentity('workouts', { uid: 'w-1', id: 1 })).toBe('w-1')
    expect(recordIdentity('workouts', { id: 1 })).toBeUndefined()
    expect(recordIdentity('bodyWeight', { uid: 'bw-1', localDate: '2026-12-22' })).toBe('2026-12-22')
    expect(recordIdentity('dailySteps', { localDate: '2026-12-22' })).toBe('2026-12-22')
  })

  it('usa claimKey en logros y clave natural 1 en singletons', () => {
    expect(recordIdentity('achievementClaims', { claimKey: 'a:day:2026-12-22' })).toBe('a:day:2026-12-22')
    expect(recordIdentity('achievementClaims', {})).toBeUndefined()
    expect(recordIdentity('profile', { id: 1 })).toBe('1')
    expect(recordIdentity('activeProgram', { id: 1 })).toBe('1')
  })

  it('usa ex:<exerciseId> en notas, la clave en meta y undefined en tablas fuera de sync', () => {
    expect(recordIdentity('exerciseNotes', { exerciseId: 5, note: 'x' })).toBe('ex:5')
    expect(recordIdentity('exerciseNotes', { exerciseId: null })).toBeUndefined()
    expect(recordIdentity('meta', { key: 'profileName', value: 'Ana' })).toBe('profileName')
    expect(recordIdentity('meta', { key: '' })).toBeUndefined()
    expect(recordIdentity('progressPhotos', { id: 1 })).toBeUndefined()
    expect(recordIdentity('prs', { uid: 'p' })).toBeUndefined()
  })

  it('los 8 suplementos sembrados tienen clave seed:<slug> válida y estable, y los propios usan uid', () => {
    const keys = SUPPLEMENT_SEED.map((seed, index) =>
      recordIdentity('supplements', { ...seed, id: index + 1, uid: `uid-${index + 1}` }),
    )
    expect(new Set(keys).size).toBe(SUPPLEMENT_SEED.length)
    for (const key of keys) expect(key).toMatch(/^seed:[a-z0-9-]{1,60}$/)
    // Mismo suplemento sembrado con otro uid en otro dispositivo: misma identidad natural.
    const again = SUPPLEMENT_SEED.map((seed) => recordIdentity('supplements', { ...seed, uid: 'otro-uid' }))
    expect(again).toEqual(keys)
    // Un suplemento propio homónimo con otra dosis no es seed: usa su uid.
    const custom = { ...SUPPLEMENT_SEED[0], dose: '10g', uid: 'propio-uid' }
    expect(supplementSeedKey(custom)).toBeUndefined()
    expect(recordIdentity('supplements', custom)).toBe('propio-uid')
  })

  it('la allowlist de identidades cubre las 18 SYNCABLE_TABLES más los 3 singletons/meta', () => {
    expect(SYNC_TABLE_IDENTITIES).toHaveLength(21)
    expect(identityKindOf('workouts')).toBe('uid')
    expect(identityKindOf('bodyWeight')).toBe('local_date')
    expect(identityKindOf('achievementClaims')).toBe('claim_key')
    expect(identityKindOf('profile')).toBe('singleton')
    expect(identityKindOf('activeProgram')).toBe('singleton')
    expect(identityKindOf('exerciseNotes')).toBe('exercise_note')
    expect(identityKindOf('meta')).toBe('meta_key')
    expect(identityKindOf('supplements')).toBe('supplement')
    expect(identityKindOf('progressPhotos')).toBeUndefined()

    const listTables = SYNC_TABLE_IDENTITIES.map((entry) => entry.table)
    for (const table of SYNCABLE_TABLES) expect(listTables, table).toContain(table)
    for (const table of PER_DAY_TABLES) expect(identityKindOf(table)).toBe('local_date')
    expect(listTables).toEqual(expect.arrayContaining(['activeProgram', 'exerciseNotes', 'meta']))
    const kinds = new Set(SYNC_TABLE_IDENTITIES.map((entry) => entry.kind))
    expect([...kinds].sort()).toEqual(
      ['claim_key', 'exercise_note', 'local_date', 'meta_key', 'singleton', 'supplement', 'uid'].sort(),
    )
  })
})
