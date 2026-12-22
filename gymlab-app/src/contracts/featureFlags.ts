// F148.7 (S1–S3): interruptor único de la UI de cuentas / ventana legacy. Apagado hasta
// que exista el login (148.4). Ninguna variable de entorno puede encenderlo en producción:
// solo un test puede activarlo en memoria con `setAccountsUiEnabledForTests`, o el
// override local de desarrollo guardado por `import.meta.env.DEV`.
import { STORAGE_KEYS } from './storage'

export const ACCOUNTS_UI_ENABLED = false

let testOverride = false

export const setAccountsUiEnabledForTests = (enabled: boolean): void => {
  if (import.meta.env.MODE !== 'test') {
    throw new Error('ACCOUNTS_UI_ENABLED solo se puede cambiar en tests')
  }
  testOverride = enabled
}

// F148.4 (T2): forma local de encender el interruptor en `npm run dev` sin tocar código.
// Vite reemplaza `import.meta.env.DEV` por `false` en el build publicado y elimina esta
// rama: la clave `gymlab.dev.accountsUi` no puede encender nada en producción.
const devOverrideEnabled = (): boolean => {
  if (!import.meta.env.DEV) return false
  try {
    return localStorage.getItem(STORAGE_KEYS.devAccountsUi) === '1'
  } catch {
    return false
  }
}

export const accountsUiEnabled = (): boolean =>
  ACCOUNTS_UI_ENABLED ||
  (import.meta.env.MODE === 'test' && testOverride) ||
  devOverrideEnabled()
