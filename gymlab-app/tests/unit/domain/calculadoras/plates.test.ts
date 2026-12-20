// Propósito: Distribución de discos por lado (F155.4/F155.6): set estándar sin inventario y con pares declarados por medida.
// Cubre: F155.4/F155.6
// Distribución de discos por lado (F155.4/F155.6): set estándar sin inventario y con
// pares declarados por medida. El faltante se informa por lado.
import { describe, expect, it } from 'vitest'
import { platesForWeight, STANDARD_PLATES } from '@/domain/calculators/plates'

describe('platesForWeight sin inventario (comportamiento F155.4)', () => {
  it('reparte con el set estándar y marca exacto', () => {
    const result = platesForWeight(60)
    expect(result.perSide).toEqual([20])
    expect(result.totalLoaded).toBe(60)
    expect(result.exact).toBe(true)
    expect(result.missing).toEqual([])
  })

  it('sin combinación exacta deja exact=false y sin discos faltantes', () => {
    const result = platesForWeight(61)
    expect(result.perSide).toEqual([20])
    expect(result.totalLoaded).toBe(60)
    expect(result.exact).toBe(false)
    expect(result.missing).toEqual([])
  })

  it('bajo el peso de la barra no carga discos', () => {
    const result = platesForWeight(10)
    expect(result.perSide).toEqual([])
    expect(result.totalLoaded).toBe(20)
    expect(result.exact).toBe(false)
  })
})

describe('platesForWeight con inventario (F155.6)', () => {
  it('con pares suficientes da exacto y sin faltante', () => {
    const result = platesForWeight(100, 20, STANDARD_PLATES, { '20': 2 })
    expect(result.perSide).toEqual([20, 20])
    expect(result.totalLoaded).toBe(100)
    expect(result.exact).toBe(true)
    expect(result.missing).toEqual([])
  })

  it('busca una combinación alternativa cuando el greedy no entra en el inventario', () => {
    // 40 kg por lado: el greedy pediría 25+15, pero solo hay dos pares de 20.
    const result = platesForWeight(100, 20, STANDARD_PLATES, { '20': 2 })
    expect(result.perSide).toEqual([20, 20])
  })

  it('informa los pares que faltan por lado', () => {
    // 40 kg por lado con un solo par de 20: carga 20 y faltan 20.
    const result = platesForWeight(100, 20, STANDARD_PLATES, { '20': 1 })
    expect(result.perSide).toEqual([20])
    expect(result.totalLoaded).toBe(60)
    expect(result.exact).toBe(false)
    expect(result.missing).toEqual([{ plate: 20, pairs: 1 }])
  })

  it('respeta los topes de cada medida', () => {
    // 60 kg por lado con 2 pares de 25: 50 cargados y falta un par de 10.
    const result = platesForWeight(140, 20, STANDARD_PLATES, { '25': 2 })
    expect(result.perSide).toEqual([25, 25])
    expect(result.totalLoaded).toBe(120)
    expect(result.missing).toEqual([{ plate: 10, pairs: 1 }])
  })

  it('con inventario vacío faltan todos los discos del objetivo', () => {
    const result = platesForWeight(60, 20, STANDARD_PLATES, {})
    expect(result.perSide).toEqual([])
    expect(result.totalLoaded).toBe(20)
    expect(result.missing).toEqual([{ plate: 20, pairs: 1 }])
  })

  it('si el resto no es representable, no inventa discos faltantes', () => {
    // 41 kg por lado con un par de 20: quedan 21 kg que el set estándar no arma.
    const result = platesForWeight(102, 20, STANDARD_PLATES, { '20': 1 })
    expect(result.perSide).toEqual([20])
    expect(result.exact).toBe(false)
    expect(result.missing).toEqual([])
  })

  it('nunca supera el objetivo por lado', () => {
    const result = platesForWeight(97, 20, STANDARD_PLATES, { '25': 1, '20': 1, '10': 1 })
    const side = result.perSide.reduce((sum, plate) => sum + plate, 0)
    expect(side).toBeLessThanOrEqual((97 - 20) / 2 + 0.0001)
  })
})
