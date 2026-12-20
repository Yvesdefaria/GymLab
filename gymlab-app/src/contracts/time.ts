// Modo de salida de `formatDuration` para todos los timers (F96, D1):
// - 'clock'   → "m:ss" / "h:mm:ss" (histórico; sin rellenar el campo de minutos)
// - 'mm:ss'   → "mm:ss", acumulando las horas en minutos ("60:00")
// - 'seconds' → total de segundos como número plano ("65")
// Vocabulario neutro compartido por settings (domain), duration (lib) y UI
// (Fase 160 T8, 07c §7).
export type TimeFormat = 'clock' | 'mm:ss' | 'seconds'
