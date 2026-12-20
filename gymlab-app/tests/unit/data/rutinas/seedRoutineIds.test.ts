// Propósito: Los entrenos guardan el id Y el slug de la rutina del catálogo.
// Cubre: F148.5
// F148.5 (d): los entrenos guardan el id Y el slug de la rutina del catálogo. Si una
// edición del seed cambiara qué slug tiene un id (o borrara un id), el historial quedaría
// mal etiquetado. Este snapshot congela el mapa id → slug: cambiarlo exige revisar la
// migración de referencias (C2) antes de actualizar el snapshot. Agregar ids nuevos sí
// está permitido (actualizar el snapshot es seguro en ese caso).
import { describe, expect, it } from 'vitest'
import { seedRoutines } from '@/data/seed/routines/routines'
import { CUSTOM_ID_BASE } from '@/domain/catalogRefs'

describe('ids del catálogo de rutinas', () => {
  it('el mapa id → slug no cambia', () => {
    const map = Object.fromEntries([...seedRoutines].sort((a, b) => a.id - b.id).map((r) => [r.id, r.slug]))
    expect(map).toMatchSnapshot()
  })

  it('todas las rutinas sembradas usan ids por debajo de CUSTOM_ID_BASE y slugs únicos', () => {
    expect(seedRoutines.every((r) => r.id < CUSTOM_ID_BASE)).toBe(true)
    expect(new Set(seedRoutines.map((r) => r.slug)).size).toBe(seedRoutines.length)
  })
})
