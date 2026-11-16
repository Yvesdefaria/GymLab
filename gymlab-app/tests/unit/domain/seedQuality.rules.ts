// Reglas de calidad del seed de rutinas (F114). Vive fuera del test para poder
// generar el baseline con el mismo código que lo verifica.
import { seedRoutines } from '@/data/seed/routines/routines'
import { seedRoutineDays } from '@/data/seed/routines/days'
import { seedRoutineItems } from '@/data/seed/routines/items'
import { seedExercises } from '@/data/seed/exercises'
import { seedExercisesExtra } from '@/data/seed/exercisesExtra'

const byId = new Map([...seedExercises, ...seedExercisesExtra].map((e) => [e.id, e]))

const daysByRoutine = new Map<number, typeof seedRoutineDays>()
for (const d of seedRoutineDays) {
  daysByRoutine.set(d.routineId, [...(daysByRoutine.get(d.routineId) ?? []), d])
}
const itemsByDay = new Map<number, typeof seedRoutineItems>()
for (const it of seedRoutineItems) {
  itemsByDay.set(it.routineDayId, [...(itemsByDay.get(it.routineDayId) ?? []), it])
}

// Rutinas de casa: no pueden exigir equipo de gimnasio (F114/S4-S5).
export const HOME_ROUTINE_IDS = new Set([10, 19, 23, 25, 28, 40, 41])
// Programas con series/reps fuera del rango general por diseño.
const NUMBER_EXEMPT = new Set([4, 7, 17, 30, 33, 34, 35, 38, 39, 45, 48, 49, 50, 51, 52, 53, 55])
// La fuente de r47 cuenta la superserie como un ejercicio; el modelo la separa en dos.
// r48 usa biseries/triseries de 4 a 8 series y un día de 9 movimientos por diseño.
// r56 es una sesión full-body de 11 ejercicios que la fuente repite 3 días por semana.
const SIZE_EXEMPT = new Set([47, 48, 56, 59])
const CARDIO = /cardio|hiit|liss|tabata|air bike|intervalo|intensidad|grasa|couch|correr|carrera|bicicleta/i
const FULL = /full ?body|cuerpo completo/i

// Grupos que promete un nombre de día. Las palabras «torso/upper/superior» solas
// son sombrilla y no exigen todos los grupos; con un grupo explícito, sí.
const GROUP_WORDS: Record<string, string[]> = {
  pecho: ['pecho'],
  espalda: ['espalda'],
  dorsal: ['espalda'],
  hombro: ['hombro'],
  'bíceps': ['biceps'],
  biceps: ['biceps'],
  'tríceps': ['triceps'],
  triceps: ['triceps'],
  pierna: ['pierna'],
  piernas: ['pierna'],
  'cuádriceps': ['pierna'],
  cuadriceps: ['pierna'],
  femoral: ['pierna'],
  gemelo: ['pierna'],
  'glúteo': ['gluteo'],
  gluteo: ['gluteo'],
  'glúteos': ['gluteo'],
  gluteos: ['gluteo'],
  abdomen: ['abdomen'],
  abdominal: ['abdomen'],
  abs: ['abdomen'],
  core: ['abdomen'],
  lumbar: ['espalda'],
  brazos: ['biceps', 'triceps'],
  brazo: ['biceps', 'triceps'],
  push: ['pecho', 'hombro', 'triceps'],
  empuje: ['pecho', 'hombro', 'triceps'],
  'empujón': ['pecho', 'hombro', 'triceps'],
  pull: ['espalda', 'biceps'],
  'tirón': ['espalda', 'biceps'],
  tiron: ['espalda', 'biceps'],
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

const promisedGroups = (dayName: string): string[] | 'full' | null => {
  if (FULL.test(dayName)) return 'full'
  const n = normalize(dayName)
  const groups = new Set<string>()
  for (const [word, list] of Object.entries(GROUP_WORDS)) {
    const re = new RegExp(`(^|[^a-z])${normalize(word)}([^a-z]|$)`)
    if (re.test(n)) list.forEach((g) => groups.add(g))
  }
  return groups.size ? [...groups] : null
}

const missingGroups = (dayName: string, groups: Set<string>): string[] => {
  const promise = promisedGroups(dayName)
  if (promise === null) return []
  if (promise === 'full') {
    const push = groups.has('pecho') || groups.has('hombro') || groups.has('triceps')
    const pull = groups.has('espalda') || groups.has('biceps')
    const legs = groups.has('pierna') || groups.has('gluteo')
    const missing: string[] = []
    if (!push) missing.push('push')
    if (!pull) missing.push('pull')
    if (!legs) missing.push('legs')
    return missing.length ? [`full(${missing.join('+')})`] : []
  }
  return promise.filter((g) => !groups.has(g))
}

export const collectSeedQualityDefects = (): string[] => {
  const defects: string[] = []
  const routineIds = new Set(seedRoutines.map((r) => r.id))
  const dayIds = new Set(seedRoutineDays.map((d) => d.id))

  // 9. Referencias e ids únicos.
  if (routineIds.size !== seedRoutines.length) defects.push('ids:rutinas-duplicadas')
  if (dayIds.size !== seedRoutineDays.length) defects.push('ids:dias-duplicados')
  if (new Set(seedRoutineItems.map((i) => i.id)).size !== seedRoutineItems.length) defects.push('ids:items-duplicados')
  for (const d of seedRoutineDays) if (!routineIds.has(d.routineId)) defects.push(`ref:dia:${d.id}:rutina-${d.routineId}`)
  for (const it of seedRoutineItems) if (!dayIds.has(it.routineDayId)) defects.push(`ref:item:${it.id}:dia-${it.routineDayId}`)

  for (const r of seedRoutines) {
    const days = (daysByRoutine.get(r.id) ?? []).sort((a, b) => a.dayIndex - b.dayIndex)

    // 1. Metadata veraz.
    if (days.length !== r.daysCount) defects.push(`meta:r${r.id}:daysCount-${r.daysCount}-vs-${days.length}`)
    const descDays = /(\d+)\s*d[ií]as/i.exec(r.description)
    if (descDays && Number(descDays[1]) !== r.daysCount) defects.push(`meta:r${r.id}:desc-${descDays[1]}-vs-${r.daysCount}`)
    if (new Set(days.map((d) => d.dayIndex)).size !== days.length) defects.push(`meta:r${r.id}:dayIndex-duplicado`)

    for (const d of days) {
      const items = itemsByDay.get(d.id) ?? []

      // 3. Sin duplicados del mismo ejercicio en el día.
      const counts = new Map<number, number>()
      for (const it of items) counts.set(it.exerciseId, (counts.get(it.exerciseId) ?? 0) + 1)
      if ([...counts.values()].some((n) => n > 1)) defects.push(`dup:r${r.id}:d${d.dayIndex}`)

      // 2. Días de fuerza de 4 a 8 ítems (los programas de fuerza clásicos usan 3;
      // cardio/intervalos exentos por el nombre del día).
      const isCardio = CARDIO.test(d.name)
      const minItems = r.objective === 'fuerza' ? 3 : 4
      if (!isCardio && !SIZE_EXEMPT.has(r.id) && (items.length < minItems || items.length > 8)) defects.push(`size:r${r.id}:d${d.dayIndex}:${items.length}`)

      // 2. El nombre del día cubre los grupos que promete.
      const groups = new Set(items.map((it) => byId.get(it.exerciseId)?.muscleGroup).filter(Boolean) as string[])
      const missing = missingGroups(d.name, groups)
      if (missing.length) defects.push(`name:r${r.id}:d${d.dayIndex}:${missing.join('+')}`)

      // 5. Números sanos (series 2-5, reps 1-30) salvo programas declarados o días de cardio.
      if (!NUMBER_EXEMPT.has(r.id) && !isCardio) {
        for (const it of items) {
          if (it.targetSets < 2 || it.targetSets > 5 || it.targetReps < 1 || it.targetReps > 30) {
            defects.push(`numbers:r${r.id}:d${d.dayIndex}:e${it.exerciseId}`)
          }
        }
      }
    }

    // 4. Las rutinas de casa no exigen equipo de gimnasio.
    if (HOME_ROUTINE_IDS.has(r.id)) {
      const gym = new Set<string>()
      for (const d of days) {
        for (const it of itemsByDay.get(d.id) ?? []) {
          for (const q of byId.get(it.exerciseId)?.equipment ?? []) {
            if (q === 'barra' || q === 'polea' || q === 'maquina') gym.add(q)
          }
        }
      }
      if (gym.size) defects.push(`equip:r${r.id}:${[...gym].sort().join('+')}`)
    }
  }

  // 7. Dos rutinas del mismo combo no pueden compartir título ni descripción.
  const combos = new Map<string, typeof seedRoutines>()
  for (const r of seedRoutines) {
    const key = `${r.objective}|${r.level}|${r.daysCount}`
    combos.set(key, [...(combos.get(key) ?? []), r])
  }
  for (const [key, list] of combos) {
    if (list.length < 2) continue
    const titles = new Map<string, number[]>()
    const descriptions = new Map<string, number[]>()
    for (const r of list) {
      const t = normalize(r.title)
      const d = normalize(r.description)
      titles.set(t, [...(titles.get(t) ?? []), r.id])
      descriptions.set(d, [...(descriptions.get(d) ?? []), r.id])
    }
    for (const ids of titles.values()) if (ids.length > 1) defects.push(`combo:${key}:titulo:${ids.join(',')}`)
    for (const ids of descriptions.values()) if (ids.length > 1) defects.push(`combo:${key}:descripcion:${ids.join(',')}`)
  }

  return defects.sort()
}
