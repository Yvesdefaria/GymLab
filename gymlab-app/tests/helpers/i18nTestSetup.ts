// Setup de Vitest: los tests de UI renderizan en español sin llamar a applyLanguage.
// En producción el locale ES se carga lazy en applyLanguage; acá se registra completo
// antes de cada archivo para conservar el mismo entorno que el init anterior.
import { i18n } from '@/i18n'
import { es } from '@/i18n/locales/es'

i18n.addResourceBundle('es', 'translation', es, true, true)
