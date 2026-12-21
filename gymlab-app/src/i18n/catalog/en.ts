// Fachada compatible del catálogo EN: re-exporta los módulos por dominio.
// El código de la app importa el módulo específico (labels/exercises/routines/…)
// para no arrastrar guías, papers ni pasos detallados al arranque (07c H11).
export {
  GUIDE_CATEGORY_LABELS_EN,
  PAPER_TOPIC_LABELS_EN,
  localizeMuscleGroup,
  localizeMuscleZone,
  localizeEquipment,
  localizeEquipmentList,
  localizeCategory,
  localizeObjective,
  localizeLevel,
  localizeGuideCategory,
  localizePaperTopic,
} from './labels'
export { localizeExercise } from './exercises'
export { localizeExerciseDetail } from './exerciseDetail'
export { localizeRoutine, localizeRoutineDay } from './routines'
export { localizeGuide } from './guides'
export { localizePaper } from './papers'
