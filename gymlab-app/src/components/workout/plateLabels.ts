// Etiquetas compartidas del desglose de discos (F155.6): una sola forma de decir el faltante.
import type { PlateShortfall } from '@/domain/calculators/plates'

// «2×20 kg + 1×5 kg» — pares que faltan por lado.
export const formatShortfall = (missing: readonly PlateShortfall[]): string =>
  missing.map(({ plate, pairs }) => `${pairs}×${plate} kg`).join(' + ')
