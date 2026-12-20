// Módulo del catálogo EN (overlay en render). El seed y Dexie guardan los datos
// en español; estos helpers devuelven la versión EN cuando el idioma es 'en'.
// Los datos no se modifican: se copia con los campos traducidos.
import type { Exercise, Guide, Paper, Routine, RoutineDay } from '@/domain/types'
import type { AppLanguage } from '@/contracts/language'
import { EXERCISE_NAMES_EN } from './exerciseNamesEn'
import { INSTRUCTION_TEMPLATES_EN } from './instructionTemplatesEn'
import { CURATED_EXERCISES_EN } from './curatedExercisesEn'
import { STEPS_BY_INSTRUCTION } from './exerciseSteps'
import { STEPS_BY_INSTRUCTION_EN } from './exerciseStepsEn'
import { ROUTINES_EN, ROUTINE_DAYS_EN, SEED_ROUTINE_BY_ID, SEED_DAY_BY_ID } from './routinesEn'
import { GUIDES_EN } from './guidesEn'
import { PAPERS_EN } from './papersEn'
import type { Equipment, ExerciseCategory, GuideCategory, Level, MuscleGroup, MuscleZone, Objective } from '@/domain/types'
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

export function localizeExercise(exercise: Exercise, lang: AppLanguage): Exercise {
  if (lang === 'es') return exercise
  const curated = CURATED_EXERCISES_EN[exercise.slug]
  const name = curated?.name ?? EXERCISE_NAMES_EN[exercise.externalId ?? ''] ?? exercise.name
  const instructions = curated?.instructions ?? INSTRUCTION_TEMPLATES_EN[exercise.instructions] ?? exercise.instructions
  if (name === exercise.name && instructions === exercise.instructions) return exercise
  return { ...exercise, name, instructions }
}

export function localizeExerciseDetail(exercise: Exercise, lang: AppLanguage): Exercise {
  const curated = CURATED_EXERCISES_EN[exercise.slug]
  if (lang === 'es') {
    // El catálogo ampliado no guarda detailedSteps; se derivan en render desde la
    // plantilla de instrucciones (o la instrucción única de los curados).
    const detailedSteps = exercise.detailedSteps ?? STEPS_BY_INSTRUCTION[exercise.instructions]
    return detailedSteps === exercise.detailedSteps ? exercise : { ...exercise, detailedSteps }
  }
  const localized = localizeExercise(exercise, lang)
  const detailedSteps = curated?.detailedSteps ?? STEPS_BY_INSTRUCTION_EN[exercise.instructions] ?? exercise.detailedSteps
  if (detailedSteps === exercise.detailedSteps) return localized
  return { ...localized, detailedSteps }
}

const planTitleFor = (objective: Routine['objective'], days: number, lang: AppLanguage): string =>
  lang === 'en'
    ? `Plan ${OBJECTIVE_LABELS_EN[objective]} · ${days} days`
    : `Plan ${OBJECTIVE_LABELS_ES[objective]} · ${days} días`

// Texto de la rutina seed de origen en el idioma pedido.
const seedRoutineText = (
  source: Routine | undefined,
  lang: AppLanguage
): { title: string; description: string } | undefined => {
  if (!source) return undefined
  if (lang === 'es') return { title: source.title, description: source.description }
  const en = ROUTINES_EN[source.slug]
  return en ? { title: en.title, description: en.description } : undefined
}

// Título de plan automático: "Plan <objetivo> · N días/days".
const isCanonicalPlanTitle = (routine: Routine): boolean =>
  routine.title === planTitleFor(routine.objective, routine.daysCount, 'es') ||
  routine.title === planTitleFor(routine.objective, routine.daysCount, 'en')

// Localiza el título (y la descripción si no fue editada) desde la rutina seed de origen.
const localizeSourceText = (
  routine: Routine,
  source: Routine | undefined,
  lang: AppLanguage
): Routine | undefined => {
  if (!source) return undefined
  const es = seedRoutineText(source, 'es')
  const en = seedRoutineText(source, 'en')
  const titleMatches = routine.title === es?.title || routine.title === en?.title
  if (!titleMatches) return undefined
  const text = seedRoutineText(source, lang)
  if (!text) return undefined
  // La descripción solo se pisa si está vacía o sigue siendo la del origen.
  const descMatches =
    !routine.description ||
    routine.description === es?.description ||
    routine.description === en?.description
  return { ...routine, title: text.title, ...(descMatches ? { description: text.description } : {}) }
}

export function localizeRoutine(routine: Routine, lang: AppLanguage): Routine {
  // Título generado por el planificador: se reconstruye en el idioma activo.
  if (routine.titleAuto === 'plan' && isCanonicalPlanTitle(routine)) {
    return { ...routine, title: planTitleFor(routine.objective, routine.daysCount, lang) }
  }
  const source = routine.basedOnId != null ? SEED_ROUTINE_BY_ID.get(routine.basedOnId) : undefined
  // Título de origen (clon/predefinida) mientras el usuario no lo edite.
  if (routine.titleAuto === 'source' || (!routine.titleAuto && source)) {
    const localized = localizeSourceText(routine, source, lang)
    if (localized) return localized
    return routine
  }
  // Legado: plan generado sin flag, solo si el título es exactamente el canónico.
  if (routine.isCustom && isCanonicalPlanTitle(routine)) {
    return { ...routine, title: planTitleFor(routine.objective, routine.daysCount, lang) }
  }
  if (lang === 'es') return routine
  const direct = ROUTINES_EN[routine.slug]
  if (direct) return { ...routine, title: direct.title, description: direct.description }
  return routine
}

// Nombre del día seed de origen en el idioma pedido.
const seedDayName = (source: RoutineDay | undefined, lang: AppLanguage): string | undefined => {
  if (!source) return undefined
  if (lang === 'es') return source.name
  return ROUTINE_DAYS_EN[source.id] ?? source.name
}

export function localizeRoutineDay(day: RoutineDay, lang: AppLanguage): RoutineDay {
  const dayNumber = day.dayIndex + 1
  // Nombre automático "Día N": se reconstruye en el idioma activo.
  if (day.nameAuto === 'day' && (day.name === `Día ${dayNumber}` || day.name === `Day ${dayNumber}`)) {
    return { ...day, name: lang === 'en' ? `Day ${dayNumber}` : `Día ${dayNumber}` }
  }
  if (day.nameAuto === 'source' && day.basedOnDayId != null) {
    const source = SEED_DAY_BY_ID.get(day.basedOnDayId)
    const esName = seedDayName(source, 'es')
    const enName = seedDayName(source, 'en')
    if (day.name === esName || day.name === enName) {
      const name = seedDayName(source, lang)
      if (name && name !== day.name) return { ...day, name }
    }
  }
  // Un nombre con flag automático que ya no coincide fue editado: se conserva.
  if (day.nameAuto) return day
  // Legado: día clonado por basedOnDayId; se traduce si sigue siendo el del origen.
  if (day.basedOnDayId != null) {
    const source = SEED_DAY_BY_ID.get(day.basedOnDayId)
    if (source) {
      const esName = seedDayName(source, 'es')
      const enName = seedDayName(source, 'en')
      if (day.name === esName || day.name === enName) {
        const name = seedDayName(source, lang)
        if (name && name !== day.name) return { ...day, name }
      }
    }
    return day
  }
  // Legado: nombre automático sin flag, solo si coincide con el número de su índice.
  if (day.name === `Día ${dayNumber}` || day.name === `Day ${dayNumber}`) {
    return { ...day, name: lang === 'en' ? `Day ${dayNumber}` : `Día ${dayNumber}` }
  }
  if (lang === 'es') return day
  const direct = ROUTINE_DAYS_EN[day.id]
  return direct && direct !== day.name ? { ...day, name: direct } : day
}

export function localizeGuide(guide: Guide, lang: AppLanguage): Guide {
  if (lang === 'es') return guide
  const en = GUIDES_EN[guide.slug]
  if (!en) return guide
  return {
    ...guide,
    title: en.title,
    summary: en.summary,
    keyPoints: en.keyPoints,
    sections: guide.sections?.map((section, i) => ({
      ...section,
      title: en.sections[i]?.title ?? section.title,
      content: en.sections[i]?.content ?? section.content,
      bullets: en.sections[i]?.bullets ?? section.bullets,
    })),
  }
}

export function localizePaper(paper: Paper, lang: AppLanguage): Paper {
  if (lang === 'es') return paper
  const en = PAPERS_EN[paper.slug]
  if (!en) return paper
  return { ...paper, summary: en.summary, keyPoints: en.keyPoints }
}
