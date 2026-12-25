// F161 T8b: comparación y validación de resúmenes de pulso por minutos cubiertos.
// Vive en un módulo mínimo para que la importación de copias no arrastre todo el
// dominio de wearables al bundle de arranque.
const finiteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

// Compara resúmenes por minutos cubiertos (no por muestras). Si a alguno le
// falta el campo (fila legacy), se comparan las muestras como antes.
export const coveredMinutesOf = (value: unknown): number | null =>
  finiteNumber(value) && value >= 0 ? value : null

export const compareHeartRateQuality = (
  a: { coveredMinutes?: unknown; sampleCount?: unknown },
  b: { coveredMinutes?: unknown; sampleCount?: unknown },
): number => {
  const aCovered = coveredMinutesOf(a.coveredMinutes)
  const bCovered = coveredMinutesOf(b.coveredMinutes)
  if (aCovered !== null && bCovered !== null && aCovered !== bCovered) {
    return aCovered > bCovered ? 1 : -1
  }
  const aSamples = finiteNumber(a.sampleCount) ? a.sampleCount : 0
  const bSamples = finiteNumber(b.sampleCount) ? b.sampleCount : 0
  if (aSamples === bSamples) return 0
  return aSamples > bSamples ? 1 : -1
}

// Validación de la copia: un coveredMinutes inválido se descarta (campo opcional)
// en vez de envenenar la fusión.
export const sanitizeWorkoutHeartRateRow = <T extends Record<string, unknown>>(row: T): T => {
  if (!Object.prototype.hasOwnProperty.call(row, 'coveredMinutes')) return row
  if (coveredMinutesOf(row.coveredMinutes) !== null) return row
  const copy = { ...row }
  delete copy.coveredMinutes
  return copy
}
