// Propósito: La clasificación Navy conserva los cortes del baseline y la concordancia de género en español (el copy se movió del dominio a i18n).
// Cubre: F132.7
// F132.7: la clasificación Navy conserva los cortes del baseline y la concordancia de
// género en español (el copy se movió del dominio a i18n).
import { describe, expect, it } from 'vitest'
import { calcNavy, classifyNavy } from '@/domain/calculators/navy'
import { es } from '@/i18n/locales/es'

describe('classifyNavy', () => {
  it('mantiene los cortes masculinos', () => {
    expect(classifyNavy(5.9, 'hombre')).toBe('essential')
    expect(classifyNavy(6, 'hombre')).toBe('athletic')
    expect(classifyNavy(14, 'hombre')).toBe('fitness')
    expect(classifyNavy(18, 'hombre')).toBe('average')
    expect(classifyNavy(25, 'hombre')).toBe('obese')
  })

  it('mantiene los cortes femeninos', () => {
    expect(classifyNavy(13.9, 'mujer')).toBe('essential')
    expect(classifyNavy(14, 'mujer')).toBe('athletic')
    expect(classifyNavy(21, 'mujer')).toBe('fitness')
    expect(classifyNavy(25, 'mujer')).toBe('average')
    expect(classifyNavy(32, 'mujer')).toBe('obese')
  })

  it('conserva las formas femeninas del copy español', () => {
    expect(es.navy.classificationsFemale.athletic).toBe('Atlética')
    expect(es.navy.classificationsFemale.obese).toBe('Obesa')
    expect(es.navy.classifications.athletic).toBe('Atlético')
  })

  it('comparte la tabla de Jackson-Pollock en los bordes', () => {
    expect(classifyNavy(17.5, 'hombre')).toBe('average')
    expect(classifyNavy(24.5, 'hombre')).toBe('obese')
    expect(classifyNavy(20.5, 'mujer')).toBe('fitness')
    expect(classifyNavy(31.5, 'mujer')).toBe('obese')
  })
})

// T7 (saneamiento): las constantes 1.0324/0.19077/0.15456 son las de la fórmula
// MÉTRICA; pasar las medidas a pulgadas subestimaba ~6 puntos. Referencias
// contrastadas con la versión imperial oficial (86.010·log10(cintura−cuello) −
// 70.041·log10(altura) + 36.76 en pulgadas).
describe('fórmula Navy en centímetros', () => {
  it('hombre 180 cm, cuello 38, cintura 85 ≈ 16,1 %', () => {
    expect(calcNavy({ sex: 'hombre', heightCm: 180, neckCm: 38, waistCm: 85 }).bodyFatPct).toBeCloseTo(16.1, 0)
  })

  it('mujer 165 cm, cuello 33, cintura 75, cadera 100 ≈ 29,5 %', () => {
    expect(
      calcNavy({ sex: 'mujer', heightCm: 165, neckCm: 33, waistCm: 75, hipCm: 100 }).bodyFatPct,
    ).toBeCloseTo(29.5, 0)
  })

  it('masa magra y grasa se derivan del % corregido', () => {
    const result = calcNavy({ sex: 'hombre', heightCm: 180, neckCm: 38, waistCm: 85 }, 80)
    expect(result.fatMassKg).toBeCloseTo(12.9, 0)
    expect(result.leanMassKg).toBeCloseTo(67.1, 0)
  })

  it('medidas imposibles siguen devolviendo 0 (cintura ≤ cuello)', () => {
    expect(calcNavy({ sex: 'hombre', heightCm: 180, neckCm: 40, waistCm: 40 }).bodyFatPct).toBe(0)
  })
})
