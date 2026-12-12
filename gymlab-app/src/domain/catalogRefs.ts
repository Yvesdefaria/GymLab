// F148.5 (d): referencias al catálogo sembrado (C2). Los ids del seed son bajos y
// estables en el código, pero no son identidad entre dispositivos: las filas que apuntan
// a una rutina del catálogo guardan además `routineSlug` y `dayIndex`.

// Las rutinas propias empiezan acá; por debajo son del catálogo sembrado.
export const CUSTOM_ID_BASE = 10000

export const isSeededRoutineId = (routineId: number | null | undefined): routineId is number =>
  typeof routineId === 'number' && routineId < CUSTOM_ID_BASE
