// Propósito: reglas puras de la bajada U5: comparación de timestamps con microsegundos, conflicto C7 con empate a borrado/remoto, validación de filas del cable, orden por dependencia y remapeo de snapshots por slug.
// Cubre: F150 U5 (S5, diseño §3.5, §4.4, §5, §8 fila U5) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/syncPull.test.ts
import { describe, expect, it } from 'vitest'
import {
  compareSyncTimestamps,
  decideSyncPullConflict,
  normalizeSyncPullRow,
  parseSyncTimestampMicros,
  remapSnapshotExerciseIds,
  sortSyncPullRowsForApply,
  type SyncPullRow,
} from '@/domain/syncPull'

const row = (over: Partial<SyncPullRow> = {}): SyncPullRow => ({
  table_name: 'workouts',
  record_key: '0193b0c4-7a11-7c3e-9a10-000000000001',
  uid: '0193b0c4-7a11-7c3e-9a10-000000000001',
  data: { uid: '0193b0c4-7a11-7c3e-9a10-000000000001' },
  deleted: false,
  deleted_at: null,
  client_updated_at: '2026-12-22T10:00:00.000Z',
  server_updated_at: '2026-12-22T10:00:01.000Z',
  revision: 10,
  ...over,
})

describe('timestamps de Postgres en microsegundos', () => {
  it('conserva microsegundos y zona horaria al comparar', () => {
    expect(parseSyncTimestampMicros('2026-12-22T10:00:00.123456Z')).toBe(
      parseSyncTimestampMicros('2026-12-22T10:00:00.123456+00:00'),
    )
    expect(parseSyncTimestampMicros('2026-12-22T10:00:00.123456Z')).toBeGreaterThan(
      parseSyncTimestampMicros('2026-12-22T10:00:00.123455Z')!,
    )
    expect(parseSyncTimestampMicros('2026-12-22T11:00:00+01:00')).toBe(
      parseSyncTimestampMicros('2026-12-22T10:00:00Z'),
    )
    expect(parseSyncTimestampMicros('no-es-fecha')).toBeNull()
    expect(compareSyncTimestamps('2026-12-22T10:00:00.123456Z', '2026-12-22T10:00:00.123457Z')).toBeLessThan(0)
  })
})

describe('conflicto de la bajada (C7)', () => {
  const remoteEdit = { deleted: false, timestamp: '2026-12-22T10:00:01.000Z' }
  const remoteDelete = { deleted: true, timestamp: '2026-12-22T10:00:01.000Z' }

  it('sin cambio local vivo gana siempre el remoto', () => {
    expect(decideSyncPullConflict(null, remoteEdit)).toBe('apply')
    expect(decideSyncPullConflict(null, remoteDelete)).toBe('apply')
  })

  it('local más nuevo se conserva y remoto más nuevo gana', () => {
    expect(
      decideSyncPullConflict(
        { deleted: false, timestamp: '2026-12-22T10:00:02.000Z' },
        remoteEdit,
      ),
    ).toBe('keep_local')
    expect(
      decideSyncPullConflict(
        { deleted: false, timestamp: '2026-12-22T10:00:00.000Z' },
        remoteEdit,
      ),
    ).toBe('apply')
  })

  it('empate: gana el borrado; dos ediciones o dos borrados gana el remoto', () => {
    const t = '2026-12-22T10:00:01.000Z'
    expect(decideSyncPullConflict({ deleted: false, timestamp: t }, { deleted: true, timestamp: t })).toBe('apply')
    expect(decideSyncPullConflict({ deleted: true, timestamp: t }, { deleted: false, timestamp: t })).toBe('keep_local')
    expect(decideSyncPullConflict({ deleted: false, timestamp: t }, { deleted: false, timestamp: t })).toBe('apply')
    expect(decideSyncPullConflict({ deleted: true, timestamp: t }, { deleted: true, timestamp: t })).toBe('apply')
  })
})

describe('validación y orden del cable', () => {
  it('normaliza una fila válida y rechaza tabla desconocida, data dañada o campos inválidos', () => {
    const ok = normalizeSyncPullRow(row())
    expect(ok.ok).toBe(true)
    if (ok.ok) {
      expect(ok.row).toMatchObject({
        tableName: 'workouts',
        recordKey: row().record_key,
        revision: 10,
        deleted: false,
      })
    }
    expect(normalizeSyncPullRow(row({ table_name: 'desconocida' }))).toMatchObject({
      ok: false,
      reason: 'unknown_table',
    })
    expect(normalizeSyncPullRow(row({ data: 'no-objeto' as unknown as Record<string, unknown> }))).toMatchObject({
      ok: false,
      reason: 'invalid_data',
    })
    expect(normalizeSyncPullRow(row({ deleted: true, deleted_at: null }))).toMatchObject({
      ok: false,
      reason: 'invalid_fields',
    })
    expect(normalizeSyncPullRow(row({ revision: 0 }))).toMatchObject({ ok: false, reason: 'invalid_fields' })
    expect(normalizeSyncPullRow(row({ record_key: '' }))).toMatchObject({ ok: false, reason: 'invalid_fields' })
    expect(normalizeSyncPullRow(row({ client_updated_at: 'bad' }))).toMatchObject({
      ok: false,
      reason: 'invalid_fields',
    })
  })

  it('ordena padres antes que hijos aunque la página venga por revisión', () => {
    const rows = [
      normalizeSyncPullRow(row({ table_name: 'workoutSets', revision: 5, record_key: 's1' })),
      normalizeSyncPullRow(row({ table_name: 'routines', revision: 8, record_key: 'r1' })),
      normalizeSyncPullRow(row({ table_name: 'workouts', revision: 6, record_key: 'w1' })),
      normalizeSyncPullRow(row({ table_name: 'routineDays', revision: 9, record_key: 'd1' })),
      normalizeSyncPullRow(row({ table_name: 'routineItems', revision: 1, record_key: 'i1' })),
    ].flatMap((r) => (r.ok ? [r.row] : []))
    expect(sortSyncPullRowsForApply(rows).map((r) => r.tableName)).toEqual([
      'routines',
      'routineDays',
      'routineItems',
      'workouts',
      'workoutSets',
    ])
  })
})

describe('remapeo de snapshots por slug', () => {
  it('remapea las claves de exerciseId por slug y conserva las desconocidas', () => {
    const remapped = remapSnapshotExerciseIds(
      { 10: { pecho: 1 }, 99: { espalda: 0.5 } },
      { 10: 'press-banca' },
      { 'press-banca': 7 },
    )
    expect(remapped).toEqual({
      snapshot: { 7: { pecho: 1 }, 99: { espalda: 0.5 } },
      missingSlugs: [],
    })
    expect(
      remapSnapshotExerciseIds({ 10: { pecho: 1 } }, { 10: 'press-banca' }, { 'press-banca': 7 }),
    ).toEqual({
      snapshot: { 7: { pecho: 1 } },
      missingSlugs: [],
    })
    expect(
      remapSnapshotExerciseIds({ 10: { pecho: 1 } }, { 10: 'slug-nuevo' }, {}),
    ).toEqual({
      snapshot: { 10: { pecho: 1 } },
      missingSlugs: ['slug-nuevo'],
    })
  })
})
