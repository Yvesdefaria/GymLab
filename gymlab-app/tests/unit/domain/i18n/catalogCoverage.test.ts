// Propósito: La cobertura i18n del catálogo de rutinas exige título, descripción y días en inglés sin claves huérfanas.
// Cubre: F114.1
import { describe, expect, it } from 'vitest'
import { seedRoutines } from '@/data/seed/routines/routines'
import { seedRoutineDays } from '@/data/seed/routines/days'
import { ROUTINES_EN, ROUTINE_DAYS_EN } from '@/i18n/catalog/routinesEn'

describe('cobertura i18n del catálogo de rutinas (F114)', () => {
  it('todas las rutinas tienen título y descripción EN', () => {
    const missing = seedRoutines
      .filter((r) => !ROUTINES_EN[r.slug]?.title?.trim() || !ROUTINES_EN[r.slug]?.description?.trim())
      .map((r) => r.slug)
    expect(missing).toEqual([])
  })

  it('todos los días tienen nombre EN', () => {
    const missing = seedRoutineDays
      .filter((d) => !ROUTINE_DAYS_EN[d.id]?.trim())
      .map((d) => `${d.id}:${d.name}`)
    expect(missing).toEqual([])
  })

  it('no hay claves huérfanas en los overlays EN', () => {
    const slugs = new Set(seedRoutines.map((r) => r.slug))
    const dayIds = new Set(seedRoutineDays.map((d) => d.id))
    expect(Object.keys(ROUTINES_EN).filter((k) => !slugs.has(k))).toEqual([])
    expect(Object.keys(ROUTINE_DAYS_EN).filter((k) => !dayIds.has(Number(k)))).toEqual([])
  })
})
