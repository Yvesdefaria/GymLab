// Etiquetas compartidas del desglose de discos (F155.6/F160 S1): una sola forma de decir el faltante en la unidad activa.
import type { PlateShortfall } from '@/domain/calculators/plates'
import { formatUnits, type Units } from '@/domain/settings'

// «2×20 kg + 1×5 kg» (o lb) — pares que faltan por lado.
export const formatShortfall = (
  missing: readonly PlateShortfall[],
  units: Units = 'kg',
): string =>
  missing.map(({ plate, pairs }) => `${pairs}×${plate} ${formatUnits(units)}`).join(' + ')
