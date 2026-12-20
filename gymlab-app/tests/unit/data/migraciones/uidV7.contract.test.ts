// Propósito: F147 S1 — contrato del UUID v7: layout RFC 9562, orden por creación y unicidad.
// Cubre: F147 S1
// F147 S1 — contrato del UUID v7: layout RFC 9562, orden por creación y unicidad.
import { describe, expect, it } from 'vitest'
import { createUidGenerator, isUidV7 } from '@/data/repositories/dexie/uid'

const hex = (uid: string): string => uid.replace(/-/g, '')
const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('uid v7 contract (F147 S1)', () => {
  it('codifica el reloj en los primeros 48 bits, versión 7 y variante 8-b', () => {
    for (const ms of [1_760_000_000_000, 1_760_000_000_001, 1_999_999_999_999]) {
      const uid = createUidGenerator(() => ms)()

      expect(uid).toHaveLength(36)
      expect(hex(uid).slice(0, 12)).toBe(ms.toString(16).padStart(12, '0'))
      expect(uid[14]).toBe('7')
      expect('89ab').toContain(uid[19])
      expect(uid).toMatch(V7)
      expect(isUidV7(uid)).toBe(true)
    }
  })

  it('ordena por creación dentro de un milisegundo (500 ids)', () => {
    const gen = createUidGenerator(() => 1_760_000_000_000)
    const uids = Array.from({ length: 500 }, () => gen())

    expect(new Set(uids).size).toBe(500)
    expect([...uids].sort()).toEqual(uids)
  })

  it('ordena entre milisegundos distintos', () => {
    let ms = 1_760_000_000_000
    const gen = createUidGenerator(() => ms)
    const a = gen()
    ms += 1
    const b = gen()
    ms += 7
    const c = gen()

    expect(a < b && b < c).toBe(true)
  })

  it('no retrocede si el reloj va hacia atrás', () => {
    let ms = 1_760_000_000_500
    const gen = createUidGenerator(() => ms)
    const before = gen()
    ms -= 60_000

    expect(gen() > before).toBe(true)
  })

  it('sobrevive al desborde del contador (4200 ids en un milisegundo)', () => {
    const gen = createUidGenerator(() => 1_760_000_000_000)
    const uids = Array.from({ length: 4200 }, () => gen())

    expect(new Set(uids).size).toBe(4200)
    expect([...uids].sort()).toEqual(uids)
    expect(uids.every(isUidV7)).toBe(true)
  })

  it('es único y ordenado con un reloj ruidoso (10k ids)', () => {
    let t = 1_760_000_000_000
    const gen = createUidGenerator(() => t + (Math.random() < 0.5 ? -3 : 3))
    const uids = Array.from({ length: 10_000 }, () => gen())

    expect(new Set(uids).size).toBe(uids.length)
    expect([...uids].sort()).toEqual(uids)
  })

  it('isUidV7 rechaza v4, vacío, variante inválida y truncados', () => {
    expect(isUidV7('3f6a1b2c-4d5e-4f60-8a1b-2c3d4e5f6a7b')).toBe(false)
    expect(isUidV7('')).toBe(false)
    expect(isUidV7('0199c3b4-a800-7000-c000-000000000000')).toBe(false)
    expect(isUidV7('0199c3b4-a800-7000-8000-00000000000')).toBe(false)
  })
})
