// Propósito: El mapeo aprobado de equipamiento F115 asigna tokens exactos y conserva el resto en «otro».
// Cubre: F115
import { describe, expect, it } from 'vitest'
import { EQUIPMENT_LABELS_EN, EQUIPMENT_LABELS_ES, EQUIPMENT_OPTIONS } from '@/domain/catalog'
import type { Equipment } from '@/domain/types'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'
import { localizeEquipment } from '@/i18n/catalog/en'
import { EMPTY_FILTERS, filterExercises } from '@/hooks/useExerciseCatalog'

const approved: Record<string, number[]> = {
  fitball: [1147, 1242, 1243, 1504, 1529],
  'balón medicinal': [1030, 1431, 1432, 1433, 1469],
  trineo: [1061, 1524, 1648, 1649, 1650, 1651, 1652, 1653],
  disco: [1272, 1414, 1415, 1507, 1508, 1559, 1727],
  banda: [1033, 1581, 1801],
}

const approvedIds = new Set(Object.values(approved).flat())
const byId = new Map(seedExercisesExtra.map((exercise) => [exercise.id, exercise]))
const bodyweightCorrections: Record<number, string[]> = {
  5: ['peso corporal', 'barras paralelas'],
  7: ['peso corporal', 'barra de dominadas'],
  38: ['peso corporal', 'barra de dominadas'],
  1064: ['peso corporal', 'banco'],
  1149: ['peso corporal', 'barra de dominadas'],
  1196: ['peso corporal', 'barras paralelas'],
  1252: ['peso corporal', 'banco'],
  1283: ['peso corporal', 'barra de dominadas'],
  1296: ['peso corporal', 'barra de dominadas'],
  1742: ['peso corporal', 'cajón'],
  1792: ['peso corporal', 'barra de dominadas'],
  1807: ['peso corporal', 'barra de dominadas'],
}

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

describe('equipment that bodyweight exercises require', () => {
  it('records the real support equipment for the 12 misclassified exercises', () => {
    const allSeeded = [...seedExercises, ...seedExercisesExtra]
    const byId = new Map(allSeeded.map((exercise) => [exercise.id, exercise]))

    for (const [id, equipment] of Object.entries(bodyweightCorrections)) {
      expect(byId.get(Number(id))?.equipment, `exercise ${id}`).toEqual(equipment)
    }
  })

  it('does not offer those exercises without their support equipment', () => {
    const allSeeded = [...seedExercises, ...seedExercisesExtra]
    const byId = new Map(allSeeded.map((exercise) => [exercise.id, exercise]))

    for (const [idText, required] of Object.entries(bodyweightCorrections)) {
      const exercise = byId.get(Number(idText))!
      const id = Number(idText)
      const withoutSupport = filterExercises(
        [exercise],
        EMPTY_FILTERS,
        new Set(),
        ['peso corporal'] as Equipment[],
      )
      const withSupport = filterExercises(
        [exercise],
        EMPTY_FILTERS,
        new Set(),
        required as Equipment[],
      )

      expect(withoutSupport.map((row) => row.id), `exercise ${id} without support`).toEqual([])
      expect(withSupport.map((row) => row.id), `exercise ${id} with support`).toEqual([id])
    }
  })
})
