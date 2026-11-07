// Constantes de labels/opciones de los pasos de onboarding (F144.8).
import type { MaterialBucket } from '@/domain/onboarding'
import type { GuideCategory, Level, Objective } from '@/domain/types'
import type { I18nKey } from '@/i18n'

export const DURATION_OPTS = [30, 45, 60, 90]
export const CARDIO_OPTS = [0, 1, 2, 3]

export const OBJECTIVE_LABEL_KEYS: Record<Objective, I18nKey> = {
  fuerza: 'onboarding.objFuerza',
  volumen: 'onboarding.objVolumen',
  definicion: 'onboarding.objDefinicion',
  resistencia: 'onboarding.objResistencia',
  general: 'onboarding.objGeneral',
}

export const LEVEL_LABEL_KEYS: Record<Level, I18nKey> = {
  principiante: 'onboarding.nivelPrincipiante',
  intermedio: 'onboarding.nivelIntermedio',
  avanzado: 'onboarding.nivelAvanzado',
}

export const BUCKET_LABEL_KEYS: Record<MaterialBucket, I18nKey> = {
  Gimnasio: 'onboarding.materialPresetGimnasio',
  'Mancuernas en casa': 'onboarding.materialPresetMancuernas',
  'Solo peso corporal': 'onboarding.materialPresetPesoCorporal',
  'Lo que sea': 'onboarding.materialPresetLoQueSea',
}

export const BUCKET_DESC_KEYS: Record<MaterialBucket, I18nKey> = {
  Gimnasio: 'onboarding.materialGimnasioDesc',
  'Mancuernas en casa': 'onboarding.materialMancuernasDesc',
  'Solo peso corporal': 'onboarding.materialPesoCorporalDesc',
  'Lo que sea': 'onboarding.materialLoQueSeaDesc',
}

export const GUIDE_OPTIONS: { value: GuideCategory; labelKey: I18nKey }[] = [
  { value: 'entrenamiento', labelKey: 'onboarding.interesEntrenamiento' },
  { value: 'nutricion', labelKey: 'onboarding.interesNutricion' },
  { value: 'dietas', labelKey: 'onboarding.interesDietas' },
  { value: 'suplementos', labelKey: 'onboarding.interesSuplementos' },
  { value: 'mujer', labelKey: 'onboarding.interesMujer' },
  { value: 'recuperacion', labelKey: 'onboarding.interesRecuperacion' },
  { value: 'leyenda', labelKey: 'onboarding.interesLeyenda' },
]
