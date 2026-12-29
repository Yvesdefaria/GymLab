// Propósito: Copy de unidades (S1): pesos de UI en ES y EN usan {{unidad}}; el copy de kg sigue idéntico y las fórmulas explicativas (ml/kg) quedan fuera.
// Cubre: Fase 160 T5 (S1) · Ejecutar: npm test -- unitsCopy
import { describe, expect, it } from 'vitest'
import { es } from '@/i18n/locales/es'
import { en } from '@/i18n/locales/en'

describe('copy de unidades en ES y EN', () => {
  it('los campos de peso interpolan la unidad y conservan el texto en kg', () => {
    expect(es.calculadoras.calorias.peso).toBe('Peso ({{unidad}})')
    expect(en.calculadoras.calorias.peso).toBe('Weight ({{unidad}})')
    expect(es.calculadoras.imc.pesoLabel).toBe('Peso ({{unidad}})')
    expect(en.calculadoras.imc.pesoLabel).toBe('Weight ({{unidad}})')
    expect(es.navy.weight).toBe('Peso ({{unidad}}, opcional)')
    expect(en.navy.weight).toBe('Weight ({{unidad}}, optional)')
    expect(es.benchmark.weight).toBe('Peso ({{unidad}})')
    expect(en.benchmark.weight).toBe('Weight ({{unidad}})')
    expect(es.benchmark.bodyWeight).toBe('Peso corporal ({{unidad}})')
    expect(en.benchmark.bodyWeight).toBe('Body weight ({{unidad}})')
    expect(es.grasa.peso).toBe('Peso ({{unidad}}, opcional)')
    expect(en.grasa.peso).toBe('Weight ({{unidad}}, optional)')
  })

  it('los textos de 1RM, discos y series sin peso llevan la unidad', () => {
    expect(es.calculadoras.oneRm.formulaBrzycki).toBe('Fórmula de Brzycki: {{valor}} {{unidad}}')
    expect(en.calculadoras.oneRm.formulaBrzycki).toBe('Brzycki formula: {{valor}} {{unidad}}')
    expect(es.calculadoras.oneRm.recordSuperado).toBe('¡Superado! Nuevo 1RM: +{{diferencia}} {{unidad}}')
    expect(en.calculadoras.oneRm.recordSuperado).toBe('Beaten! New 1RM: +{{diferencia}} {{unidad}}')
    expect(es.ajustes.discosDe).toBe('Discos de {{peso}} {{unidad}}')
    expect(en.ajustes.discosDe).toBe('{{peso}} {{unidad}} plates')
    expect(es.ajustes.discosDesc).toBe(
      'Con tu inventario, el faltante se dice en discos. Sin configurar, se dice en {{unidad}}.',
    )
    expect(en.ajustes.discosDesc).toBe(
      'With your inventory, the shortfall is shown in plates. Unset, it is shown in {{unidad}}.',
    )
    expect(es.ajustes.ajusteMasKg).toBe('+ {{unidad}}')
    expect(en.ajustes.ajusteMasKg).toBe('+ {{unidad}}')
    expect(es.session.seriesSinPesoMensaje).toContain('(0 {{unidad}})')
    expect(en.session.seriesSinPesoMensaje).toContain('(0 {{unidad}})')
    expect(es.session.seriesSinPesoMensaje_other).toContain('(0 {{unidad}})')
    expect(en.session.seriesSinPesoMensaje_other).toContain('(0 {{unidad}})')
  })

  it('las fórmulas explicativas en ml/kg siguen como estaban', () => {
    expect(es.calculadoras.agua.base).toBe('35 ml/kg')
    expect(en.calculadoras.agua.base).toBe('35 ml/kg')
    expect(es.calculadoras.agua.intro).toContain('30 ml por kg')
    expect(en.calculadoras.agua.intro).toContain('30 ml per kg')
  })
})
