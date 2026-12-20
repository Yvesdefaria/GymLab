// Propósito: Read model de logros derivado de claims (F158/T5): la UI ya no lee `unlockedAchievements`/`achievementCounts` como fuente de verdad.
// Cubre: F158/T5
// Read model de logros derivado de claims (F158/T5): la UI ya no lee
// `unlockedAchievements`/`achievementCounts` como fuente de verdad. Un claim =
// un logro conseguido una vez; el contador sale de contar claims.
import { describe, expect, it } from 'vitest'
import { readModelFromClaims } from '@/domain/achievementClaimReadModel'

const claim = (achievementId: string) => ({ achievementId })

describe('readModelFromClaims', () => {
  it('sin claims devuelve vacío y conserva las variantes legacy', () => {
    expect(readModelFromClaims([], [{ achievementId: 'primer-paso', variantId: 'polished' }])).toEqual({
      savedIds: [],
      counts: {},
      collectibles: [{ achievementId: 'primer-paso', variantId: 'polished' }],
    })
  })

  it('deriva ids únicos y el contador por número de claims', () => {
    const model = readModelFromClaims([
      claim('volumen-semanal'),
      claim('volumen-semanal'),
      claim('primer-paso'),
    ])

    expect(model.savedIds.sort()).toEqual(['primer-paso', 'volumen-semanal'])
    expect(model.counts).toEqual({ 'volumen-semanal': 2, 'primer-paso': 1 })
  })

  it('concede las variantes que justifican los counts y no duplica las legacy', () => {
    const legacy = [{ achievementId: 'volumen-semanal', variantId: 'polished' }]
    const model = readModelFromClaims(
      [claim('volumen-semanal'), claim('volumen-semanal'), claim('volumen-semanal')],
      legacy,
    )

    // count 3 ⇒ polished + radiant; polished ya estaba en el meta legacy.
    expect(model.collectibles).toEqual([
      { achievementId: 'volumen-semanal', variantId: 'polished' },
      { achievementId: 'volumen-semanal', variantId: 'radiant' },
    ])
  })
})
