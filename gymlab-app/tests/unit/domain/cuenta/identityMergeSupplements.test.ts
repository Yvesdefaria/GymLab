// Propósito: El merge de suplementos seed empareja por descriptor seed (nombre, dosis y frecuencia) y por uid: no bloquea con duplicados previos, no pisa suplementos propios homónimos y no colapsa filas propias de la copia.
// Cubre: Fase 160 T2 (S5)
import { describe, expect, it } from 'vitest'
import { planIdentityMerge, type Row, type TableRows } from '@/domain/identityMerge'
import { SUPPLEMENT_SEED } from '@/domain/supplements'

const OLD = '2026-01-01T00:00:00.000Z'
const NEW = '2026-06-01T00:00:00.000Z'

const seedByName = (name: string) => {
  const seed = SUPPLEMENT_SEED.find((s) => s.name === name)
  if (!seed) throw new Error(`Seed no encontrado: ${name}`)
  return seed
}

const seedRow = (name: string, uid: string, over: Row = {}): Row => ({
  id: 1,
  uid,
  ...seedByName(name),
  createdAt: OLD,
  updatedAt: OLD,
  ...over,
})

const customCaffeine400 = (over: Row = {}): Row => ({
  id: 2,
  uid: 'src-custom',
  name: 'Cafeína',
  dose: '400mg',
  frequency: 'pre_entreno',
  active: true,
  createdAt: OLD,
  updatedAt: NEW,
  ...over,
})

describe('planIdentityMerge — suplementos seed y propios', () => {
  // A: la base destino ya quedó con duplicados seed del bug anterior; re-añadir la
  // misma copia debe reconocer la fila por uid y no bloquear ni insertar otra.
  it('si el destino ya tiene seeds duplicados, el uid manda y no bloquea ni agrega otra copia', () => {
    const target: TableRows = {
      supplements: [
        seedRow('Cafeína', 'dst-uid', { id: 1 }),
        seedRow('Cafeína', 'src-uid', { id: 9 }),
      ],
    }

    const plan = planIdentityMerge(
      { supplements: [seedRow('Cafeína', 'src-uid', { id: 1 })] },
      target,
    )

    expect(plan.blockers).toEqual([])
    expect(plan.writes.supplements ?? []).toEqual([])
    expect(plan.counts.supplements).toEqual({ inserted: 0, replaced: 0, kept: 1 })
  })

  // B: mismo nombre que un seed pero otra dosis/frecuencia = suplemento propio.
  it('un suplemento propio con nombre de seed pero otra dosis se inserta por uid', () => {
    const target: TableRows = {
      supplements: [seedRow('Cafeína', 'dst-seed', { id: 1 })],
    }
    const custom = customCaffeine400({ id: 1, updatedAt: NEW })

    const plan = planIdentityMerge({ supplements: [custom] }, target)

    expect(plan.blockers).toEqual([])
    expect(plan.writes.supplements).toEqual([{ ...custom, id: 2 }])
    expect(plan.counts.supplements).toEqual({ inserted: 1, replaced: 0, kept: 0 })
  })

  // C: la propia copia puede traer el seed y un suplemento propio homónimo; el merge
  // no debe colapsarlos por nombre.
  it('una copia con seed Caféina 200mg y propio Caféina 400mg conserva ambas filas', () => {
    const plan = planIdentityMerge(
      { supplements: [seedRow('Cafeína', 'src-seed', { id: 1 }), customCaffeine400()] },
      {},
    )

    expect(plan.blockers).toEqual([])
    expect((plan.writes.supplements ?? []).map(({ uid, dose }) => [uid, dose])).toEqual([
      ['src-seed', '200mg'],
      ['src-custom', '400mg'],
    ])
    expect(plan.counts.supplements).toEqual({ inserted: 2, replaced: 0, kept: 0 })
  })

  it('una copia con seeds duplicados (bug previo) no bloquea el merge ni duplica más', () => {
    const target = { supplements: [seedRow('Cafeína', 'b', { id: 1 })] }
    const sources = [
      [seedRow('Cafeína', 'a', { id: 1 }), seedRow('Cafeína', 'b', { id: 2 })],
      [seedRow('Cafeína', 'b', { id: 2 }), seedRow('Cafeína', 'a', { id: 1 })],
      [seedRow('Cafeína', 'a', { id: 1 }), seedRow('Cafeína', 'c', { id: 2 })],
    ]
    for (const supplements of sources) {
      const plan = planIdentityMerge({ supplements }, target)
      expect(plan.blockers).toEqual([])
      // Una fila por fuente: la que coincide (uid o seed) se conserva, la otra se inserta como estaba en la copia.
      const c = plan.counts.supplements
      expect(c.inserted + c.replaced + c.kept).toBe(2)
    }
  })
})
