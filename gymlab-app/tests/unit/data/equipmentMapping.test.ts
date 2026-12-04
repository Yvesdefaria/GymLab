import { describe, expect, it } from 'vitest'
import { EQUIPMENT_LABELS_EN, EQUIPMENT_LABELS_ES, EQUIPMENT_OPTIONS } from '@/domain/catalog'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import { localizeEquipment } from '@/i18n/catalog/en'

const approved: Record<string, number[]> = {
  fitball: [1147, 1242, 1243, 1504, 1529],
  'balón medicinal': [1030, 1431, 1432, 1433, 1469],
  trineo: [1061, 1524, 1648, 1649, 1650, 1651, 1652, 1653],
  disco: [1272, 1414, 1415, 1507, 1508, 1559, 1727],
  banda: [1033, 1581, 1801],
}

const approvedIds = new Set(Object.values(approved).flat())
const byId = new Map(seedExercisesExtra.map((exercise) => [exercise.id, exercise]))

describe('F115 approved equipment mapping', () => {
  it('maps exactly the approved IDs to their token', () => {
    for (const [token, ids] of Object.entries(approved)) {
      for (const id of ids) {
        expect(byId.get(id)?.equipment).toEqual([token])
      }
    }
  })

  it('keeps exactly the other 209 rows under otro', () => {
    const others = seedExercisesExtra.filter((exercise) => exercise.equipment.includes('otro'))
    expect(others).toHaveLength(209)
    expect(others.some((exercise) => approvedIds.has(exercise.id))).toBe(false)
  })

  it('includes the approved tokens with labels in both languages', () => {
    for (const token of Object.keys(approved)) {
      expect(EQUIPMENT_OPTIONS).toContain(token)
      expect(EQUIPMENT_LABELS_EN[token as keyof typeof EQUIPMENT_LABELS_EN]).toBeTruthy()
      expect(EQUIPMENT_LABELS_ES[token as keyof typeof EQUIPMENT_LABELS_ES]).toBeTruthy()
    }
    expect(localizeEquipment('fitball', 'es')).toBe('Pelota de estabilidad')
    expect(localizeEquipment('trineo', 'en')).toBe('Sled')
  })

  it('preserves the existing Spanish output for the old tokens', () => {
    expect(localizeEquipment('barra', 'es')).toBe('barra')
    expect(localizeEquipment('banda', 'es')).toBe('banda')
  })
})
