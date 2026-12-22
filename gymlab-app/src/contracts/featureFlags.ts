// F148.7 (S1–S3): interruptor único de la UI de cuentas / ventana legacy. Apagado hasta
// que exista el login (148.4). Ninguna variable de entorno puede encenderlo en producción:
// solo un test puede activarlo en memoria con `setAccountsUiEnabledForTests`.
export const ACCOUNTS_UI_ENABLED = false

let testOverride = false

export const setAccountsUiEnabledForTests = (enabled: boolean): void => {
  if (import.meta.env.MODE !== 'test') {
    throw new Error('ACCOUNTS_UI_ENABLED solo se puede cambiar en tests')
  }
  testOverride = enabled
}

export const accountsUiEnabled = (): boolean =>
  ACCOUNTS_UI_ENABLED || (import.meta.env.MODE === 'test' && testOverride)
