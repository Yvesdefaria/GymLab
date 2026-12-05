// Nombres por defecto de los suplementos (seed en español) → clave i18n.
// Los suplementos propios del usuario conservan su texto tal cual.
import type { I18nKey } from '@/i18n'

export const SUPPLEMENT_NAME_KEYS: Record<string, I18nKey> = {
  'Creatina monohidratada': 'supplement.names.creatine',
  'Proteína whey': 'supplement.names.whey',
  Cafeína: 'supplement.names.caffeine',
  'Vitamina D3': 'supplement.names.vitaminD3',
  'Omega-3': 'supplement.names.omega3',
  Multivitamínico: 'supplement.names.multivitamin',
  BCAA: 'supplement.names.bcaa',
  'Citrulina malato': 'supplement.names.citrulline',
}
