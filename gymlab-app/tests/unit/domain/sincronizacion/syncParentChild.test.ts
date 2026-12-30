// Propósito: Resolutor puro de cascada derivada (S10): versión propia por fila, visibilidad solo con toda la cadena de padres viva, hijos apartados ocultos y a lo sumo un renacimiento por ancestro muerto con la hora exacta del descendiente vivo más nuevo; propiedad de orden independiente e idempotencia.
// Cubre: F150 T4d (S10, L8, diseño §3.2, §3.6, §4.4) · Ejecutar: npx vitest run tests/unit/domain/sincronizacion/syncParentChild.test.ts
import { describe, expect, it } from 'vitest'
import { compareSyncTimestamps } from '@/domain/syncPull'
import {
  cascadeIdOf,
  resolveSyncCascade,
  type SyncCascadeRecord,
} from '@/domain/syncParentChild'

const T = (n: number): string => `2026-12-01T10:00:${String(n).padStart(2, '0')}.000Z`
const rec = (
  tableName: string,
  recordKey: string,
  timestamp: string,
  deleted = false,
  parent?: { tableName: string; recordKey: string },
): SyncCascadeRecord => ({
  tableName,
  recordKey,
  timestamp,
  deleted,
  ...(parent ? { parent } : {}),
})

const rng = (seed: number) => {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0xffffffff
  }
}

describe('resolutor de cascada S10', () => {
  it('comparar timestamps cruza bien segundos y minutos (+00:00 vs Z) en el resolutor', () => {
    expect(compareSyncTimestamps('2026-12-30T02:00:08.553Z', '2026-12-30T01:59:48.553+00:00')).toBeGreaterThan(0)
    expect(compareSyncTimestamps('2026-12-30T01:59:48.553+00:00', '2026-12-30T02:00:08.553Z')).toBeLessThan(0)
    expect(compareSyncTimestamps('2026-12-30T02:00:08.553+00:00', '2026-12-30T02:00:08.553Z')).toBe(0)
  })

  it('un padre borrado oculta a sus hijos vivos; un hijo vivo más nuevo revive al padre con la hora exacta del hijo', () => {
    const records = [
      rec('routines', 'R', T(10), true),
      rec('routineDays', 'D', T(2), false, { tableName: 'routines', recordKey: 'R' }),
      rec('routineItems', 'I', T(30), false, { tableName: 'routineDays', recordKey: 'D' }),
    ]
    const result = resolveSyncCascade(records)
    expect([...result.visible].sort()).toEqual([cascadeIdOf('routineDays', 'D'), cascadeIdOf('routineItems', 'I'), cascadeIdOf('routines', 'R')])
    expect(result.parked).toEqual([])
    expect(result.revivals).toEqual([{ tableName: 'routines', recordKey: 'R', timestamp: T(30) }])
  })

  it('empate hijo = borrado del padre: gana el borrado y el hijo queda apartado', () => {
    const records = [
      rec('workouts', 'W', T(20), true),
      rec('workoutSets', 'S', T(20), false, { tableName: 'workouts', recordKey: 'W' }),
    ]
    const result = resolveSyncCascade(records)
    expect(result.visible).toEqual([])
    expect(result.parked).toEqual([cascadeIdOf('workoutSets', 'S')])
    expect(result.revivals).toEqual([])
  })

  it('un hijo borrado por separado no revive al padre; un nieto vivo más nuevo sí revive la cadena con una sola subida por ancestro', () => {
    const records = [
      rec('routines', 'R', T(10), true),
      rec('routineDays', 'D', T(15), true, { tableName: 'routines', recordKey: 'R' }),
      rec('routineItems', 'I1', T(14), true, { tableName: 'routineDays', recordKey: 'D' }),
      rec('routineItems', 'I2', T(30), false, { tableName: 'routineDays', recordKey: 'D' }),
    ]
    const result = resolveSyncCascade(records)
    expect(result.parked).toEqual([])
    expect(result.visible).not.toContain(cascadeIdOf('routineItems', 'I1'))
    expect(result.revivals).toEqual([
      { tableName: 'routineDays', recordKey: 'D', timestamp: T(30) },
      { tableName: 'routines', recordKey: 'R', timestamp: T(30) },
    ])
  })

  it('un padre ausente deja al hijo vivo apartado; el padre no se inventa', () => {
    const records = [rec('workoutSets', 'S', T(5), false, { tableName: 'workouts', recordKey: 'W' })]
    const result = resolveSyncCascade(records)
    expect(result.visible).toEqual([])
    expect(result.parked).toEqual([cascadeIdOf('workoutSets', 'S')])
    expect(result.revivals).toEqual([])
  })

  it('propiedad: orden independiente e idempotencia (200 casos aleatorios con hijos, nietos y borrados)', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const random = rng(seed)
      const records: SyncCascadeRecord[] = []
      const parentKeys = new Map<string, string[]>()
      const tables = [
        ['routines', []],
        ['routineDays', ['routines']],
        ['routineItems', ['routineDays']],
        ['workouts', []],
        ['workoutSets', ['workouts']],
        ['sessionJournals', ['workouts']],
      ] as const
      let counter = 0
      for (const [table, parents] of tables) {
        const count = 1 + Math.floor(random() * 3)
        const keys: string[] = []
        for (let i = 0; i < count; i += 1) {
          counter += 1
          const key = `K${counter}`
          keys.push(key)
          const parentTable = parents[0]
          const parentPool = parentTable ? parentKeys.get(parentTable) ?? [] : []
          const parentKey =
            parentPool.length > 0 && random() < 0.85
              ? parentPool[Math.floor(random() * parentPool.length)]
              : undefined
          const parent =
            parentTable && parentKey ? { tableName: parentTable, recordKey: parentKey } : undefined
          records.push(
            rec(
              table,
              key,
              T(Math.floor(random() * 40)),
              random() < 0.35,
              parent,
            ),
          )
        }
        parentKeys.set(table, keys)
      }
      const base = resolveSyncCascade(records)
      // Orden independiente.
      for (let p = 0; p < 5; p += 1) {
        const shuffled = [...records].sort(() => random() - 0.5)
        expect(resolveSyncCascade(shuffled)).toEqual(base)
      }
      // Idempotencia: aplicar los renacimientos como filas vivas con su hora exacta
      // produce la misma visibilidad y no emite nuevos renacimientos.
      const applied = records.map((record) => {
        const revival = base.revivals.find(
          (item) => item.tableName === record.tableName && item.recordKey === record.recordKey,
        )
        return revival
          ? { ...record, deleted: false, timestamp: revival.timestamp }
          : record
      })
      const second = resolveSyncCascade(applied)
      expect(second.revivals).toEqual([])
      expect(second.visible).toEqual(base.visible)
      expect(second.parked).toEqual(base.parked)
      // Cada ancestro muerto renacido aparece a lo sumo una vez.
      const keys = base.revivals.map((r) => `${r.tableName}:${r.recordKey}`)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })
})
