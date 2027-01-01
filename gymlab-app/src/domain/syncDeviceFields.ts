// F150 U7 T4b (L9): campos de dispositivo/caché por tabla (§2.3). No viajan, no son
// ediciones del usuario y escribirlos no mueve `updatedAt` ni encola en la outbox.
// Módulo liviano: lo importan los hooks y la captura sin arrastrar domain/sync.
export const DEVICE_ONLY_FIELDS: Readonly<Record<string, readonly string[]>> = {
  profile: ['userId', 'uid'],
  workouts: ['totalVolume'],
  dailySteps: ['syncedAt'],
  periodizationPlans: ['isActive'],
}

export const isDeviceOnlyField = (table: string, field: string): boolean =>
  DEVICE_ONLY_FIELDS[table]?.includes(field) ?? false
