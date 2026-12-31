// F150 U7: carga diferida del copy EN del vínculo (fuera del locale EN presupuestado).
// `es` viaja en el esquema fuente; el bundle EN del vínculo se registra al montar la UI
// de cuentas y no se descarga con las cuentas apagadas.
import { i18n } from './index'

let enLoaded = false
let loading: Promise<void> | null = null

export const isEnLinkCopyLoaded = (): boolean => enLoaded

export const ensureEnLinkCopy = async (): Promise<void> => {
  if (enLoaded) return
  loading ??= (async () => {
    const { link } = await import('./locales/en/link')
    i18n.addResourceBundle('en', 'translation', { vinculo: link }, true, true)
    enLoaded = true
  })()
  try {
    await loading
  } finally {
    loading = null
  }
}
