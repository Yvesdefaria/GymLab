// F148.7: contrato de la ventana legacy para componentes UI. El provider lo calcula y
// los componentes lo consumen sin importar datos ni Dexie.
import { createContext, useContext } from 'react'
import type { LegacyWindowState } from '@/domain/legacyWindow'
import type { LegacyPopupId } from '@/domain/legacyWindowNotices'

export interface LegacyWindowValue {
  loaded: boolean
  window: LegacyWindowState
  isReadOnly: boolean
  graceDaysLeft: number | null
  popup: LegacyPopupId | null
  dismissPopup: () => void
  // true si el servidor de cuentas volvió a responder.
  retryGrace: () => Promise<boolean>
  // El inicio de sesión falló por red: en solo lectura activa la gracia (una sola vez).
  reportServerFailure: () => void
}

export const LegacyWindowContext = createContext<LegacyWindowValue | null>(null)

export const useLegacyWindow = (): LegacyWindowValue | null =>
  useContext(LegacyWindowContext)
