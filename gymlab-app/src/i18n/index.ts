// Configuración de i18next (react-i18next): sin detección automática. El idioma
// efectivo lo aplica el arranque (settings.language o el default del producto,
// inglés) antes del primer paint; 'es' acá es solo el valor interno de partida.
// Ambos locales se cargan lazy en applyLanguage antes de cambiar de idioma: el
// arranque solo lleva la copia mínima ES que puede verse si falla la copia previa.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import type { AppLanguage } from '@/contracts/language'
import type { EsSchema } from './locales/es'
import { bootEs } from './locales/es/boot'

export const APP_LOCALES: AppLanguage[] = ['es', 'en']

// Clave i18n válida (dot-path) para tipar arrays/records de claves dinámicas que
// luego se pasan a t(): obliga a que sean literales del esquema, no `string`.
export type { I18nKey } from '@/contracts/i18nKey'

// Las claves fuertes vienen de `es` (fuente única); `t()` queda tipado contra ella.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: EsSchema }
  }
}

// Carga lazy de cada locale: solo se importa el idioma que se aplica.
const localeLoaders: Record<AppLanguage, () => Promise<EsSchema>> = {
  es: () => import('./locales/es').then((m) => m.es as unknown as EsSchema),
  en: () => import('./locales/en').then((m) => m.en),
}

i18n.use(initReactI18next).init({
  resources: {
    es: { translation: bootEs },
  },
  lng: 'es',
  fallbackLng: 'es',
  interpolation: { escapeValue: false },
  initAsync: false,
  react: { useSuspense: false },
})

// Bundles completos ya registrados (el boot parcial no cuenta como completo).
const loadedLocales = new Set<AppLanguage>()
const pendingLocales = new Map<AppLanguage, Promise<EsSchema>>()

const loadLocale = async (lang: AppLanguage): Promise<void> => {
  if (loadedLocales.has(lang)) return
  const pending = pendingLocales.get(lang) ?? localeLoaders[lang]()
  pendingLocales.set(lang, pending)
  const bundle = await pending
  i18n.addResourceBundle(lang, 'translation', bundle, true, true)
  loadedLocales.add(lang)
  pendingLocales.delete(lang)
}

// Aplica un idioma de verdad: carga el locale si hace falta, cambia la instancia
// i18n, <html lang> y título base por idioma. El bundle queda listo ANTES de
// cambiar de idioma, así el primer render no tiene claves faltantes.
export const applyLanguage = async (lang: AppLanguage): Promise<void> => {
  await loadLocale(lang)
  document.documentElement.lang = lang
  await i18n.changeLanguage(lang)
  document.title = i18n.t('seo.titleDefault')
}

export { i18n }
