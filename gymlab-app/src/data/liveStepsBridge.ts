// Puente del widget en vivo (F135.5): estado y acciones del plugin Android
// GymLabLiveSteps (getStatus/requestPermission/enable/disable/clearData). En web/iOS la feature
// no existe: el puente responde «no disponible» sin tocar el plugin.
import { Capacitor, registerPlugin } from '@capacitor/core'

export interface LiveStepsStatus {
  /** Android con el plugin nativo presente; fuera de Android siempre false. */
  available: boolean
  enabled: boolean
  permission: boolean
  sensor: boolean
  running: boolean
  /** `transitions`: error legado tolerado; el nativo ya no lo produce. */
  error: 'transitions' | null
}

// F135.10 (S11): estado real del permiso de actividad según Capacitor. `unavailable`
// cubre web/iOS y los fallos del plugin; nunca se usa para decidir abrir ajustes.
export type LiveStepsPermissionState =
  | 'granted'
  | 'prompt'
  | 'prompt-with-rationale'
  | 'denied'
  | 'unavailable'

// Respuesta nativa: los cuatro booleanos siempre; `error` solo puede llegar de enable().
interface LiveStepsNativeResult {
  enabled?: boolean
  permission?: boolean
  sensor?: boolean
  running?: boolean
  error?: string
}

interface LiveStepsPermissionNativeResult {
  state?: string
}

export interface GymLabLiveStepsPlugin {
  getStatus(): Promise<LiveStepsNativeResult>
  getPermissionState(): Promise<LiveStepsPermissionNativeResult>
  requestPermission(): Promise<LiveStepsNativeResult>
  enable(): Promise<LiveStepsNativeResult>
  disable(): Promise<LiveStepsNativeResult>
  clearData(): Promise<LiveStepsNativeResult>
  setLanguage(options: { lang: string }): Promise<void>
}

export const LIVE_STEPS_UNAVAILABLE: LiveStepsStatus = {
  available: false,
  enabled: false,
  permission: false,
  sensor: false,
  running: false,
  error: null,
}

// Lazy (patrón healthBackgroundBridge): el registro del plugin no debe romper el import
// en tests que mockean `@capacitor/core` sin `registerPlugin`.
let plugin: GymLabLiveStepsPlugin | undefined
const getPlugin = (): GymLabLiveStepsPlugin => {
  plugin ??= registerPlugin<GymLabLiveStepsPlugin>('GymLabLiveSteps')
  return plugin
}

// Cualquier valor raro del nativo se normaliza a booleano; 'transitions' se sigue
// aceptando como error legado (el nativo ya no lo produce) y los demás se descartan
// porque no tienen estado de UI: no se inventa copia.
const toStatus = (raw: LiveStepsNativeResult | undefined | null): LiveStepsStatus => ({
  available: true,
  enabled: Boolean(raw?.enabled),
  permission: Boolean(raw?.permission),
  sensor: Boolean(raw?.sensor),
  running: Boolean(raw?.running),
  error: raw?.error === 'transitions' ? 'transitions' : null,
})

const call = async (
  method: 'getStatus' | 'requestPermission' | 'enable' | 'disable' | 'clearData',
): Promise<LiveStepsStatus> => {
  if (Capacitor.getPlatform() !== 'android') return LIVE_STEPS_UNAVAILABLE
  try {
    return toStatus(await getPlugin()[method]())
  } catch {
    // Sin plugin no hay estado que mostrar: la fila de Ajustes se oculta.
    return LIVE_STEPS_UNAVAILABLE
  }
}

// Estado sin diálogo: la UI lo consulta al abrir Ajustes y al volver de la app.
export const getLiveStepsStatus = (): Promise<LiveStepsStatus> => call('getStatus')

// F135.10 (S11): estado del permiso de actividad sin abrir diálogo. En web/iOS no
// existe la fila: responde `unavailable` (el hook lo trata como pedir permiso).
const toPermissionState = (raw: string | undefined): LiveStepsPermissionState => {
  switch (raw) {
    case 'granted':
    case 'prompt':
    case 'prompt-with-rationale':
    case 'denied':
      return raw
    default:
      return 'unavailable'
  }
}

export const getLiveStepsPermissionState = async (): Promise<LiveStepsPermissionState> => {
  if (Capacitor.getPlatform() !== 'android') return 'unavailable'
  try {
    const raw = await getPlugin().getPermissionState()
    return toPermissionState(raw?.state)
  } catch {
    return 'unavailable'
  }
}

// Pedido explícito del permiso de actividad física (solo si falta; ver useLiveSteps).
export const requestLiveStepsPermission = (): Promise<LiveStepsStatus> => call('requestPermission')

// Encender/apagar: el nativo no hace nada sin permiso ni sensor y devuelve la verdad.
export const enableLiveSteps = (): Promise<LiveStepsStatus> => call('enable')

export const disableLiveSteps = (): Promise<LiveStepsStatus> => call('disable')

// Reset de fábrica (S7): apaga el servicio, borra las lecturas del sensor y el total
// en vivo del widget; el nativo devuelve el estado apagado como getStatus.
export const clearLiveStepsData = (): Promise<LiveStepsStatus> => call('clearData')

// F135.4 (S5): la notificación y el canal siguen el idioma elegido en la app. El
// nativo guarda es|en (cualquier otro valor queda en español) y refresca la
// notificación en curso; fire-and-forget, si no hay plugin la app sigue igual.
export const setLiveStepsLanguage = async (lang: string): Promise<void> => {
  if (Capacitor.getPlatform() !== 'android') return
  try {
    await getPlugin().setLanguage({ lang })
  } catch {
    // Sin plugin o fallo nativo: la notificación conserva el idioma que tenía.
  }
}
