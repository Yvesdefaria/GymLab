// Propósito: La calidad del seed de rutinas no agrega defectos por encima del baseline.
// Cubre: F114.1
import { describe, expect, it } from 'vitest'
import { collectSeedQualityDefects } from '../../../helpers/seedQuality.rules'
import { SEED_QUALITY_BASELINE } from '../../../helpers/seedQuality.baseline'

describe('calidad del seed de rutinas (F114)', () => {
  it('no agrega defectos por encima del baseline', () => {
    const current = collectSeedQualityDefects()
    expect(current.filter((d) => !SEED_QUALITY_BASELINE.includes(d))).toEqual([])
  })

  it('el baseline no conserva defectos ya resueltos', () => {
    const current = new Set(collectSeedQualityDefects())
    expect(SEED_QUALITY_BASELINE.filter((d) => !current.has(d))).toEqual([])
  })
})
