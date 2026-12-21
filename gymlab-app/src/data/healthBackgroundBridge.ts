// Puente al permiso de lectura de salud en background (F84d-followup): Health Connect
// lo exige para que el worker nativo pueda leer pasos con la app cerrada. Solo Android.
import { registerPlugin } from '@capacitor/core'
import { capabilities } from '@/platform'

export interface HealthBackgroundResult {
  granted: boolean
  available: boolean
}

interface GymLabHealthPlugin {
  requestBackgroundRead(): Promise<HealthBackgroundResult>
  getBackgroundReadStatus(): Promise<HealthBackgroundResult>
}

// Lazy: el registro del plugin no debe romper el import en tests que mockean
// `@capacitor/core` sin `registerPlugin`.
let plugin: GymLabHealthPlugin | undefined
const getPlugin = (): GymLabHealthPlugin => {
  plugin ??= registerPlugin<GymLabHealthPlugin>('GymLabHealth')
  return plugin
}

const UNAVAILABLE: HealthBackgroundResult = { granted: false, available: false }

// Estado sin diálogo: la UI lo consulta al abrir Ajustes y al volver del sistema.
export const getHealthBackgroundStatus = async (): Promise<HealthBackgroundResult> => {
  if (!capabilities().healthBackground) return UNAVAILABLE
  try {
    const result = await getPlugin().getBackgroundReadStatus()
    return { granted: Boolean(result?.granted), available: Boolean(result?.available) }
  } catch {
    return UNAVAILABLE
  }
}

// Pedido explícito (siempre puede repetirse; un "cancelar" ya no es permanente).
export const requestHealthBackgroundRead = async (): Promise<HealthBackgroundResult> => {
  if (!capabilities().healthBackground) return UNAVAILABLE
  try {
    const result = await getPlugin().requestBackgroundRead()
    return { granted: Boolean(result?.granted), available: Boolean(result?.available) }
  } catch {
    // Fire-and-forget: sin este permiso el widget sigue funcionando con la app abierta.
    return UNAVAILABLE
  }
}
