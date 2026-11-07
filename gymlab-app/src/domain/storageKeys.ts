// Claves de persistencia compartidas por stores y el reset de fábrica (F144.4).
// Viven en domain para que data no importe stores solo para conocer las claves.
export const PLANNER_STORAGE_KEY = 'gymLab-plannerConfig'
export const ROUTINE_DRAFT_STORAGE_KEY = 'gymLab-routineDraft'
