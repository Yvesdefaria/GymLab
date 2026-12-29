// Distribución de discos en barra para alcanzar un peso objetivo con los platos disponibles.
import { roundToNearestPlate } from './converter'
import { applyUnits, parseWeightToKg, toDisplayWeight, type Units } from '../settings'

export const STANDARD_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]
export const STANDARD_PLATES_LB = [45, 35, 25, 10, 5, 2.5]
// Barra por defecto para el desglose inline y la calculadora (F155.4).
export const DEFAULT_BAR_KG = 20
// Barra olímpica de libras (S1): 45 lb.
export const DEFAULT_BAR_LB = 45
// Incremento total de un par de discos de 2,5 lb (el menor del set lb): 5 lb.
export const LB_PLATE_STEP = 5

// Inventario del usuario: pares por medida en kg (o lb en `plateInventoryLb`). La
// clave ausente o `undefined` significa «no declaró inventario» y el cálculo usa el
// set estándar sin topes.
export type PlateInventory = Partial<Record<string, number>>

export interface PlateShortfall {
  plate: number
  pairs: number
}

export interface PlateResult {
  barKg: number
  perSide: number[]
  totalLoaded: number
  exact: boolean
  // Pares por lado que faltan para alcanzar el objetivo. Vacío si es exacto, si no
  // hay inventario, o si ni el set estándar puede cubrir el resto.
  missing: PlateShortfall[]
}

// Resultado en la unidad activa: perSide/missing son medidas de esa unidad (kg o lb);
// barKg/totalLoadedKg son la misma carga física en kg para guardar y comparar.
export interface PlateUnitsResult {
  barKg: number
  perSide: number[]
  totalLoadedKg: number
  exact: boolean
  missing: PlateShortfall[]
}

const EPSILON = 0.0001

const roundHalf = (v: number) => Math.round(v * 2) / 2

// Peso máximo en kg que maneja la app: acota inputs de series, calculadoras y la calculadora de discos.
export const MAX_WEIGHT_KG = 1000

// Reparte sin topes: elige siempre el plato más grande que aún quepa. Se usa como
// reparto sin inventario y para calcular qué discos faltan.
const greedySide = (target: number, sorted: readonly number[]): number[] => {
  let rest = target
  const perSide: number[] = []
  while (rest >= EPSILON) {
    const plate = sorted.find((p) => p <= rest + EPSILON)
    if (!plate) break
    perSide.push(plate)
    rest -= plate
  }
  return perSide
}

// Mejor combinación que no supere el objetivo con los pares declarados. Con inventario
// finito el greedy puede fallar donde otra combinación sí entra (40/lado con 20+20
// cuando el greedy pide 25+15), así que se buscan las 7 medidas con memo.
const bestSideWithin = (
  target: number,
  sorted: readonly number[],
  pairsOf: (plate: number) => number,
): number[] => {
  const memo = new Map<string, { sum: number; combo: number[] }>()

  const walk = (index: number, rest: number): { sum: number; combo: number[] } => {
    if (index >= sorted.length || rest <= EPSILON) return { sum: 0, combo: [] }
    const key = `${index}:${rest.toFixed(3)}`
    const cached = memo.get(key)
    if (cached) return cached

    const plate = sorted[index]!
    const max = Math.min(pairsOf(plate), Math.floor((rest + EPSILON) / plate))
    let best = walk(index + 1, rest)
    for (let count = 1; count <= max; count++) {
      const tail = walk(index + 1, rest - count * plate)
      const sum = count * plate + tail.sum
      if (sum > best.sum + EPSILON) {
        best = { sum, combo: [...Array(count).fill(plate), ...tail.combo] }
      }
    }
    memo.set(key, best)
    return best
  }

  return walk(0, target).combo
}

// Agrupa discos en pares por medida, de mayor a menor.
const groupShortfall = (plates: readonly number[]): PlateShortfall[] => {
  const counts = new Map<number, number>()
  for (const plate of plates) counts.set(plate, (counts.get(plate) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([plate, pairs]) => ({ plate, pairs }))
}

// Cálculo puro en una sola unidad (target/barKg/available en la misma): la malla de kg
// llama exactamente a esta misma aritmética de siempre (paridad S1).
const computePlates = (
  target: number,
  barKg: number,
  available: readonly number[],
  inventory?: PlateInventory | null,
): PlateResult => {
  const sideTarget = Math.max(0, (target - barKg) / 2)
  const sorted = [...available].sort((a, b) => b - a)

  if (!inventory) {
    const perSide = greedySide(sideTarget, sorted)
    const totalLoaded = barKg + perSide.reduce((sum, plate) => sum + plate, 0) * 2
    return {
      barKg,
      perSide,
      totalLoaded: roundHalf(totalLoaded),
      exact: Math.abs(target - totalLoaded) < 0.01,
      missing: [],
    }
  }

  const pairsOf = (plate: number) => Math.max(0, Math.floor(inventory[String(plate)] ?? 0))
  const perSide = bestSideWithin(sideTarget, sorted, pairsOf)
  const loadedSide = perSide.reduce((sum, plate) => sum + plate, 0)
  const rest = sideTarget - loadedSide
  const totalLoaded = barKg + loadedSide * 2

  if (rest <= EPSILON) {
    return { barKg, perSide, totalLoaded: roundHalf(totalLoaded), exact: true, missing: [] }
  }

  // El faltante solo se informa si el set estándar puede cubrir el resto exacto;
  // si no, la UI vuelve al mensaje en la unidad activa (no se inventan discos).
  const needed = greedySide(rest, sorted)
  const neededSum = needed.reduce((sum, plate) => sum + plate, 0)
  const coverable = Math.abs(neededSum - rest) < EPSILON

  return {
    barKg,
    perSide,
    totalLoaded: roundHalf(totalLoaded),
    exact: false,
    missing: coverable ? groupShortfall(needed) : [],
  }
}

export const platesForWeight = (
  targetKg: number,
  barKg = DEFAULT_BAR_KG,
  available: number[] = STANDARD_PLATES,
  inventory?: PlateInventory | null,
): PlateResult => {
  const target = Math.min(MAX_WEIGHT_KG, Math.max(0, targetKg))
  return computePlates(target, barKg, available, inventory)
}

// Barra física (kg) que corresponde a la unidad activa para un ejercicio con barra.
export const defaultBarKgForUnits = (units: Units): number =>
  units === 'lb' ? parseWeightToKg(DEFAULT_BAR_LB, 'lb') : DEFAULT_BAR_KG

// Calculadora de discos en la unidad activa: en kg llama a la ruta de siempre sin
// tocar un solo cálculo; en lb trabaja con barra de 45 lb y discos de libras.
export const platesForWeightInUnits = (
  targetKg: number,
  units: Units,
  inventory?: PlateInventory | null,
  barKg?: number | null,
): PlateUnitsResult => {
  if (units === 'kg') {
    const result = platesForWeight(targetKg, barKg ?? DEFAULT_BAR_KG, STANDARD_PLATES, inventory)
    return {
      barKg: result.barKg,
      perSide: result.perSide,
      totalLoadedKg: result.totalLoaded,
      exact: result.exact,
      missing: result.missing,
    }
  }
  const clampedKg = Math.min(MAX_WEIGHT_KG, Math.max(0, targetKg))
  const targetLb = toDisplayWeight(clampedKg, 'lb')
  const barLb = barKg == null ? DEFAULT_BAR_LB : toDisplayWeight(barKg, 'lb')
  const result = computePlates(targetLb, barLb, STANDARD_PLATES_LB, inventory)
  return {
    barKg: parseWeightToKg(result.barKg, 'lb'),
    perSide: result.perSide,
    totalLoadedKg: parseWeightToKg(result.totalLoaded, 'lb'),
    exact: result.exact,
    missing: result.missing,
  }
}

// Paso total (kg) de la unidad activa: 2,5 kg en kg (paridad de siempre) y 5 lb en lb.
export const plateStepKgForUnits = (units: Units, plateKg = 2.5): number =>
  units === 'lb' ? parseWeightToKg(LB_PLATE_STEP, 'lb') : plateKg

// Media libra: el equivalente en lb del redondeo fino de siempre en kg (0,25–0,5 kg).
export const roundToHalfPound = (kg: number): number =>
  kg > 0 ? parseWeightToKg(Math.round(applyUnits(kg, 'lb') * 2) / 2, 'lb') : 0

// Redondea una carga (kg interno) al salto de discos de la unidad activa: en kg la
// fórmula de siempre; en lb a múltiplos de 5 lb. No impone la barra como mínimo: no se
// sabe el equipo y subiría a 45 lb una mancuerna de 15.
export const roundToLoadableWeight = (
  kg: number,
  units: Units,
  plateKg = 2.5,
): number => {
  if (units === 'kg') return roundToNearestPlate(kg, plateKg)
  if (!(kg > 0)) return 0
  const roundedLb = Math.round(applyUnits(kg, 'lb') / LB_PLATE_STEP) * LB_PLATE_STEP
  // Un peso menor que medio salto no se pierde: se afina a media libra.
  return roundedLb > 0 ? parseWeightToKg(roundedLb, 'lb') : roundToHalfPound(kg)
}
