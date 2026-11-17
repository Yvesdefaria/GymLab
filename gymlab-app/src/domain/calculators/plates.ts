// Distribución de discos en barra para alcanzar un peso objetivo con los platos disponibles.
export const STANDARD_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]
// Barra por defecto para el desglose inline y la calculadora (F155.4).
export const DEFAULT_BAR_KG = 20

export interface PlateResult {
  barKg: number
  perSide: number[]
  totalLoaded: number
  exact: boolean
}

const roundHalf = (v: number) => Math.round(v * 2) / 2

// Peso máximo en kg que maneja la app: acota inputs de series, calculadoras y la calculadora de discos.
export const MAX_WEIGHT_KG = 1000

// Reparte los discos por lado: elige siempre el plato más grande que aún quepa en el peso restante.
export const platesForWeight = (
  targetKg: number,
  barKg = DEFAULT_BAR_KG,
  available: number[] = STANDARD_PLATES
): PlateResult => {
  const target = Math.min(MAX_WEIGHT_KG, Math.max(0, targetKg))
  const remaining = Math.max(0, (target - barKg) / 2)
  const sorted = [...available].sort((a, b) => b - a)

  let rest = remaining
  const perSide: number[] = []
  while (rest >= 0.0001) {
    const plate = sorted.find((p) => p <= rest + 0.0001)
    if (!plate) break
    perSide.push(plate)
    rest -= plate
  }

  const perSideTotal = perSide.reduce((a, b) => a + b, 0)
  const totalLoaded = barKg + perSideTotal * 2
  const diff = Math.abs(target - totalLoaded)

  return {
    barKg,
    perSide,
    totalLoaded: roundHalf(totalLoaded),
    exact: diff < 0.01,
  }
}
