// Puente a los ajustes del sistema: con el permiso de notificaciones denegado la app
// ya no puede volver a pedirlo, así que el usuario tiene que rehabilitarlo en Ajustes.
// Nativo-only: en web/PWA no hay ajustes del sistema que abrir.
import { registerPlugin } from '@capacitor/core'
import { capabilities } from '@/platform'
import { logger } from '@/lib/logger'

export interface GymLabSettingsPlugin {
  openNotificationSettings(): Promise<void>
  // F128: persiste el gate de telemetría para el SDK nativo (SharedPreferences).
  setTelemetryConsent(options: { enabled: boolean }): Promise<void>
  // F135.5: fabricante del teléfono y página de detalles de la app (ajustes de batería).
  getManufacturer(): Promise<{ manufacturer?: string }>
  openBatterySettings(): Promise<{ opened?: boolean }>
  // Cierre pre-push T9 (S9): exención de la optimización de batería (solo consulta).
  isIgnoringBatteryOptimizations(): Promise<{ ignoring?: boolean }>
}

// Plugin local de Android; el nombre debe coincidir con @CapacitorPlugin(name = "GymLabSettings").
const GymLabSettings = registerPlugin<GymLabSettingsPlugin>('GymLabSettings')

// Solo Android por ahora: iOS requiere su proyecto Xcode y build en Mac (follow-up en PLAN).
export const canOpenSystemSettings = (): boolean => capabilities().systemSettings

export const openNotificationSettings = async (): Promise<boolean> => {
  if (!canOpenSystemSettings()) return false
  try {
    await GymLabSettings.openNotificationSettings()
    return true
  } catch (error) {
    logger.warn('settings', 'no se pudieron abrir los ajustes del sistema', { error })
    return false
  }
}

// F128: el contenedor nativo no ve Dexie/IndexedDB; el JS deja el gate ya
// resuelto en SharedPreferences. Sin consentimiento el SDK nativo no inicializa.
export const syncNativeTelemetryConsent = async (enabled: boolean): Promise<void> => {
  if (!canOpenSystemSettings()) return
  try {
    await GymLabSettings.setTelemetryConsent({ enabled })
  } catch (error) {
    logger.warn('settings', 'no se pudo sincronizar el consentimiento nativo', { error })
  }
}

// F135.5: fabricantes que matan servicios en segundo plano (dontkillmyapp.com/realme).
// Build.MANUFACTURER no está normalizado ('OPPO', 'Xiaomi', 'realme'), así que la
// comparación es en minúsculas y sin espacios.
export const BATTERY_HELP_MANUFACTURERS = ['realme', 'oppo', 'xiaomi'] as const

export const needsBatteryHelp = (manufacturer: string): boolean =>
  (BATTERY_HELP_MANUFACTURERS as readonly string[]).includes(
    manufacturer.trim().toLowerCase(),
  )

// Cadena vacía = no se pudo leer (web, plugin ausente): no se muestra el aviso.
export const getDeviceManufacturer = async (): Promise<string> => {
  if (!canOpenSystemSettings()) return ''
  try {
    const result = await GymLabSettings.getManufacturer()
    return typeof result?.manufacturer === 'string' ? result.manufacturer : ''
  } catch (error) {
    logger.warn('settings', 'no se pudo leer el fabricante', { error })
    return ''
  }
}

// Cierre pre-push T9 (S9): true = la app ya está exenta de la optimización de batería;
// null = no se pudo leer (web, plugin ausente o error).
export const getBatteryExemption = async (): Promise<boolean | null> => {
  if (!canOpenSystemSettings()) return null
  try {
    const result = await GymLabSettings.isIgnoringBatteryOptimizations()
    return typeof result?.ignoring === 'boolean' ? result.ignoring : null
  } catch (error) {
    logger.warn('settings', 'no se pudo leer la exención de batería', { error })
    return null
  }
}

// Las opciones de batería de Realme/OPPO/Xiaomi viven en la página de detalles de la
// app; el nativo cae a los ajustes del sistema si ese intent no existe.
// Abre la ficha de la app en los ajustes del sistema (Android: ACTION_APPLICATION_DETAILS_SETTINGS):
// desde ahí se gestionan sus permisos y el uso de batería. El método nativo conserva su nombre.
export const openAppDetailsSettings = async (): Promise<boolean> => {
  if (!canOpenSystemSettings()) return false
  try {
    const result = await GymLabSettings.openBatterySettings()
    return result?.opened === true
  } catch (error) {
    logger.warn('settings', 'no se pudieron abrir los ajustes de batería', { error })
    return false
  }
}
