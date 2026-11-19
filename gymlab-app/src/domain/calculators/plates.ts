// Distribución de discos en barra para alcanzar un peso objetivo con los platos disponibles.
export const STANDARD_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]
// Barra por defecto para el desglose inline y la calculadora (F155.4).
export const DEFAULT_BAR_KG = 20

// Inventario del usuario: pares por medida en kg. La clave ausente o `undefined`
// significa «no declaró inventario» y el cálculo usa el set estándar sin topes.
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

export const platesForWeight = (
  targetKg: number,
  barKg = DEFAULT_BAR_KG,
  available: number[] = STANDARD_PLATES,
  inventory?: PlateInventory | null,
): PlateResult => {
  const target = Math.min(MAX_WEIGHT_KG, Math.max(0, targetKg))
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
  // si no, la UI vuelve al mensaje en kg (no se inventan discos).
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
