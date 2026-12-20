// Propósito: Regla única de disponibilidad.
// Cubre: F116
// F116: regla única de disponibilidad. Requerido ⊆ disponible, salvo «peso corporal»,
// que no es equipo: siempre está disponible aunque no se declare.
import { describe, expect, it } from 'vitest'
import { fits } from '@/domain/equipmentMatch'

describe('fits', () => {
  it('sin equipamiento declarado no filtra', () => {
    expect(fits(['barra'], [])).toBe(true)
  })

  it('exige que cada requisito real esté disponible', () => {
    expect(fits(['barra', 'banco'], ['barra'])).toBe(false)
    expect(fits(['barra', 'banco'], ['barra', 'banco'])).toBe(true)
  })

  it('el peso corporal no es un requisito: se puede usar siempre', () => {
    expect(fits(['peso corporal'], ['maquina'])).toBe(true)
    expect(fits(['peso corporal'], ['barra'])).toBe(true)
  })

  it('el peso corporal no perdona el equipo real que falta', () => {
    expect(fits(['peso corporal', 'banco'], ['maquina'])).toBe(false)
    expect(fits(['peso corporal', 'banco'], ['banco'])).toBe(true)
  })
})
