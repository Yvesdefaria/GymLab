// Etiquetas y localizadores de vocabulario del catálogo (sin datos masivos EN).
// Vive aparte de los overlays de ejercicios/rutinas/guías para que el arranque no
// cargue los catálogos EN completos solo por traducir una etiqueta (07c H11).
import type { AppLanguage } from '@/contracts/language'
import type {
  Equipment,
  ExerciseCategory,
  GuideCategory,
  Level,
  MuscleGroup,
  MuscleZone,
  Objective,
} from '@/domain/types'
import {
  CATEGORY_LABELS_EN,
  CATEGORY_LABELS_ES,
  EQUIPMENT_LABELS_EN,
  EQUIPMENT_LABELS_ES,
  LEVEL_LABELS_EN,
  LEVEL_LABELS_ES,
  MUSCLE_GROUP_LABELS_EN,
  MUSCLE_GROUP_LABELS_ES,
  MUSCLE_ZONE_LABELS_EN,
  MUSCLE_ZONE_LABELS_ES,
  OBJECTIVE_LABELS_EN,
  OBJECTIVE_LABELS_ES,
} from '@/domain/catalog'

// Etiquetas ES de las categorías de guía y temas de paper (hardcoded hoy en las páginas).
const GUIDE_CATEGORY_LABELS_ES: Record<GuideCategory, string> = {
  entrenamiento: 'Entrenamiento',
  nutricion: 'Nutrición',
  dietas: 'Dietas',
  suplementos: 'Suplementos',
  mujer: 'Mujer',
  recuperacion: 'Recuperación',
  leyenda: 'Leyenda',
}

const PAPER_TOPIC_LABELS_ES: Record<string, string> = {
  hipertrofia: 'Hipertrofia',
  nutricion: 'Nutrición',
  entrenamiento: 'Entrenamiento',
  recuperacion: 'Recuperación',
}

// Etiquetas EN de las categorías de guía y de los temas de paper (hardcoded ES en las páginas).
export const GUIDE_CATEGORY_LABELS_EN: Record<GuideCategory, string> = {
  entrenamiento: 'Training',
  nutricion: 'Nutrition',
  dietas: 'Diets',
  suplementos: 'Supplements',
  mujer: 'Women',
  recuperacion: 'Recovery',
  leyenda: 'Legends',
}

export const PAPER_TOPIC_LABELS_EN: Record<string, string> = {
  hipertrofia: 'Hypertrophy',
  nutricion: 'Nutrition',
  entrenamiento: 'Training',
  recuperacion: 'Recovery',
}

export function localizeMuscleGroup(value: string, lang: AppLanguage): string {
  const labels = lang === 'en' ? MUSCLE_GROUP_LABELS_EN : MUSCLE_GROUP_LABELS_ES
  return labels[value as MuscleGroup] ?? value
}

export function localizeMuscleZone(value: string, lang: AppLanguage): string {
  const labels = lang === 'en' ? MUSCLE_ZONE_LABELS_EN : MUSCLE_ZONE_LABELS_ES
  return labels[value as MuscleZone] ?? value
}

export function localizeEquipment(value: string, lang: AppLanguage): string {
  return (lang === 'en' ? EQUIPMENT_LABELS_EN : EQUIPMENT_LABELS_ES)[value as Equipment] ?? value
}

export function localizeCategory(value: string, lang: AppLanguage): string {
  const labels = lang === 'en' ? CATEGORY_LABELS_EN : CATEGORY_LABELS_ES
  return labels[value as ExerciseCategory] ?? value
}

export function localizeObjective(value: Objective, lang: AppLanguage): string {
  const labels = lang === 'en' ? OBJECTIVE_LABELS_EN : OBJECTIVE_LABELS_ES
  return labels[value] ?? value
}

export function localizeLevel(value: Level, lang: AppLanguage): string {
  const labels = lang === 'en' ? LEVEL_LABELS_EN : LEVEL_LABELS_ES
  return labels[value] ?? value
}

export function localizeGuideCategory(value: GuideCategory, lang: AppLanguage): string {
  return (lang === 'en' ? GUIDE_CATEGORY_LABELS_EN[value] : undefined) ?? GUIDE_CATEGORY_LABELS_ES[value]
}

export function localizePaperTopic(value: string, lang: AppLanguage): string {
  return (lang === 'en' ? PAPER_TOPIC_LABELS_EN[value] : undefined) ?? PAPER_TOPIC_LABELS_ES[value] ?? value
}

// Une las etiquetas del equipamiento de un ejercicio («Barra, Banco»).
export const localizeEquipmentList = (equipment: readonly Equipment[], lang: AppLanguage): string =>
  equipment.map((e) => localizeEquipment(e, lang)).join(', ')
